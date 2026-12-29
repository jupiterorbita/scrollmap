/**
 * PAGE READER: turns page content into simple shapes, filed by band (see drawing.js).
 *
 * It only reads the page and never changes it. Work is done in short slices, so the page stays
 * responsive however large it is. It can read just some bands, and then skips every element
 * that lies elsewhere together with all its content, which makes small updates cheap.
 *
 * To support a new kind of content, add a Shape in drawing.js and a painter for it in painter.js.
 */

const PageReader = (() => {
  const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'LINK', 'META', 'BR', 'OPTION', 'SOURCE', 'TRACK', 'AREA', 'MAP']);
  const PICTURE_TAGS = new Set(['IMG', 'VIDEO', 'CANVAS']);
  const FRAME_TAGS = new Set(['IFRAME', 'EMBED', 'OBJECT']);
  const HEADING = /^H[1-6]$/;
  const SVG_SHAPES = 'rect,circle,ellipse,path,polygon,text,image';
  const { isClear, listIn } = Colors;

  /** The part of a rectangle inside a clip. w or h is 0 or less if nothing is left. */
  function cut(x, y, w, h, /** @type {Clip} */ clip) {
    const left = Math.max(x, clip.left), top = Math.max(y, clip.top);
    return { x: left, y: top, w: Math.min(x + w, clip.right) - left, h: Math.min(y + h, clip.bottom) - top };
  }

  const overlaps = (x, y, w, h, /** @type {Clip} */ clip) =>
    w > 0 && h > 0 && x < clip.right && x + w > clip.left && y < clip.bottom && y + h > clip.top;

  /** One pass over one scroller. A new Pass is made for every read. */
  class Pass {
    /** @param {Element} scroller @param {Drawing} drawing  Only used for its measures. @param {BandRange} range */
    constructor(scroller, drawing, range) {
      this.scroller = scroller;
      this.drawing = drawing;
      this.scale = drawing.scale;
      this.range = range;
      // The same limits in page pixels.
      const bandHeight = CONFIG.BAND_HEIGHT / drawing.scale;
      this.top = range.from * bandHeight;
      this.bottom = (range.to + 1) * bandHeight;
      /** @type {Band[]} The result. */
      this.bands = [];
      this.count = 0;
      this.start = Scrollers.isPage(scroller) ? document.body : scroller;
      this.textRange = document.createRange();
      // Elements still to visit, each with what its ancestors determined:
      // shiftY undoes "stuck" sticky positions; clip is the area that overflow: hidden leaves.
      /** @type {{el: Element, shiftY: number, clip: Clip}[]} */
      this.stack = [{
        el: this.start,
        shiftY: 0,
        clip: { left: 0, top: 0, right: scroller.clientWidth, bottom: scroller.scrollHeight },
      }];
      this.updateOrigin();
    }

    /** @param {Shape} shape */
    add(shape) {
      const { from, to } = this.drawing.rangeOf(shape.y, shape.y + shape.h);
      const isContent = shape.kind === 'line' || shape.kind === 'word' || shape.kind === 'picture' || shape.color === CONFIG.PLACEHOLDER;
      for (let i = Math.max(from, this.range.from); i <= Math.min(to, this.range.to); i++) {
        const band = (this.bands[i] ||= new Band());
        band.shapes.push(shape);
        if (isContent) band.hasContent = true;
      }
      this.count++;
    }

    /** Viewport to content offset. Must be refreshed after every pause: the user may have scrolled. */
    updateOrigin() {
      const { x, y } = Scrollers.contentOrigin(this.scroller);
      this.originX = x;
      this.originY = y;
    }

    /** Visit elements until the time slice is used up. @returns {boolean} whether any are left */
    runSlice() {
      const deadline = performance.now() + CONFIG.SLICE;
      while (this.stack.length && this.count < CONFIG.MAX_SHAPES) {
        const { el, shiftY, clip } = this.stack.pop();
        try {
          this.visit(el, shiftY, clip);
        } catch {
          // One odd element must not cost the user the whole map.
        }
        if (performance.now() > deadline) return this.stack.length > 0;
      }
      return false;
    }

    /** @param {Element} el @param {number} shiftY @param {Clip} clip */
    visit(el, shiftY, clip) {
      if (SKIPPED_TAGS.has(el.tagName)) return;
      const style = getComputedStyle(el);
      if (style.display === 'none') return;

      const isStart = el === this.start;
      if (!isStart) {
        if (style.position === 'fixed') return;                              // floats over the content
        if (style.opacity === '0' && style.position === 'absolute') return;  // closed menus and the like
      }

      const rect = el.getBoundingClientRect();
      if (style.position === 'sticky' && !isStart) shiftY += this.unstick(el, rect, style);
      const x = rect.left + this.originX, y = rect.top + this.originY + shiftY;
      const { width: w, height: h } = rect;

      // Skip what lies outside the bands to read. scrollHeight covers content that sticks out
      // below; elements without a height may have content anywhere, so they are never skipped.
      if (!isStart && h > 0 && (y > this.bottom || y + Math.max(h, el.scrollHeight) < this.top)) return;
      const isVisible = style.visibility === 'visible';

      if (!isStart && isVisible && overlaps(x, y, w, h, clip)) {
        const area = cut(x, y, w, h, clip);
        this.addBackground(area, style);
        this.addBorders(area, style);
        if (PICTURE_TAGS.has(el.tagName)) {
          this.add({ kind: 'picture', x, y, w, h, clip, el, fit: style.objectFit, radius: parseFloat(style.borderTopLeftRadius) || 0 });
          return;
        }
        if (FRAME_TAGS.has(el.tagName)) {
          this.add({ kind: 'box', ...area, color: CONFIG.PLACEHOLDER });
          return;
        }
        if (el.tagName === 'svg') {
          this.addSvg(el, area, style, shiftY, clip);
          return;
        }
      } else if (el.tagName === 'svg') return;

      // Whatever this element cuts off is not visible on the page either.
      const clips = style.overflowX !== 'visible' && style.display !== 'inline' && style.display !== 'contents';
      if (clips && !isStart && el !== document.body) {
        const area = cut(x, y, w, h, clip);
        if (area.w <= 0 || area.h <= 0) return;
        clip = { left: area.x, top: area.y, right: area.x + area.w, bottom: area.y + area.h };
      }

      if (HEADING.test(el.tagName) && isVisible && h > 8 && y >= this.top && y < this.bottom) this.addHeading(el, y);

      const children = this.childrenOf(el);
      // Pushed in reverse, so that they are visited, and later painted, in page order.
      for (let i = children.length - 1; i >= 0; i--) {
        if (children[i].nodeType === Node.ELEMENT_NODE) this.stack.push({ el: /** @type {Element} */ (children[i]), shiftY, clip });
      }
      if (!isVisible) return;
      for (const node of children) {
        if (node.nodeType === Node.TEXT_NODE) this.addText(/** @type {Text} */ (node), style, shiftY, clip);
      }
    }

    /** Names a section of the map. @param {Element} el @param {number} y */
    addHeading(el, y) {
      const text = el.textContent.replace(/\s+/g, ' ').trim().slice(0, 120);
      if (text) (this.bands[this.drawing.bandAt(y)] ||= new Band()).headings.push({ y, text });
    }

    /** Children as displayed, so web components are read the way the user sees them. */
    childrenOf(/** @type {Element} */ el) {
      const shadow = el instanceof HTMLElement ? chrome.dom.openOrClosedShadowRoot(el) : null;
      if (shadow) return shadow.childNodes;
      if (el instanceof HTMLSlotElement) {
        const assigned = el.assignedNodes();
        if (assigned.length) return assigned;
      }
      return el.childNodes;
    }

    /** How far to move a stuck header, so it is drawn at its home instead of where the reader is. */
    unstick(/** @type {Element} */ el, /** @type {DOMRect} */ rect, /** @type {CSSStyleDeclaration} */ style) {
      const parent = Scrollers.parentOf(el)?.getBoundingClientRect();
      if (!parent || style.top === 'auto') return 0;
      let home = parent.top;
      const before = el.previousElementSibling?.getBoundingClientRect();
      const isAbove = before && before.height && before.right > rect.left + 1 && before.left < rect.right - 1;
      if (isAbove) home = before.bottom;
      home += parseFloat(style.marginTop) || 0;
      return home < rect.top - 1 ? home - rect.top : 0;
    }

    addBackground(area, /** @type {CSSStyleDeclaration} */ style) {
      if (style.backgroundClip === 'text') return;     // colours the letters, not the box
      const radius = parseFloat(style.borderTopLeftRadius) || 0;
      if (!isClear(style.backgroundColor)) this.add({ kind: 'box', ...area, color: style.backgroundColor, radius });
      const image = style.backgroundImage;
      if (image === 'none') return;
      const stops = image.includes('gradient(') ? listIn(image) : [];
      if (stops.length) this.add({ kind: 'box', ...area, color: stops[0], color2: stops.at(-1), radius });
      else if (area.w > 40 && area.h > 40) this.add({ kind: 'box', ...area, color: CONFIG.PLACEHOLDER, radius });
    }

    addBorders(area, /** @type {CSSStyleDeclaration} */ style) {
      const has = (side) => parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== 'none' && !isClear(style[`border${side}Color`]);
      const top = has('Top'), bottom = has('Bottom');
      if (top && bottom && has('Left')) {
        this.add({ kind: 'outline', ...area, color: style.borderTopColor, radius: parseFloat(style.borderTopLeftRadius) || 0 });
      } else if (bottom) {
        this.add({ kind: 'rule', x: area.x, y: area.y + area.h - 1, w: area.w, h: 1, color: style.borderBottomColor });
      } else if (top) {
        this.add({ kind: 'rule', x: area.x, y: area.y, w: area.w, h: 1, color: style.borderTopColor });
      }
    }

    /** Icons become a soft blob; larger graphics are drawn piece by piece. */
    addSvg(/** @type {Element} */ svg, area, /** @type {CSSStyleDeclaration} */ style, shiftY, /** @type {Clip} */ clip) {
      if (area.w <= 64 || area.h <= 64) {
        this.add({ kind: 'box', ...area, color: style.color, alpha: 0.45, radius: Math.min(area.w, area.h) / 3 });
        return;
      }
      for (const part of [...svg.querySelectorAll(SVG_SHAPES)].slice(0, 400)) {
        const rect = part.getBoundingClientRect(), { fill } = getComputedStyle(part);
        if (fill === 'none' || fill.startsWith('url') || isClear(fill)) continue;
        const x = rect.left + this.originX, y = rect.top + this.originY + shiftY;
        if (!overlaps(x, y, rect.width, rect.height, clip)) continue;
        const piece = cut(x, y, rect.width, rect.height, clip);
        const isRound = part.tagName === 'circle' || part.tagName === 'ellipse';
        const isIrregular = part.tagName === 'path' || part.tagName === 'polygon';   // only its bounds are known
        this.add({ kind: 'box', ...piece, color: fill, alpha: isIrregular ? 0.35 : 1, radius: isRound ? piece.w / 2 : 0 });
      }
    }

    /** @param {Text} node @param {CSSStyleDeclaration} style  Style of its parent. @param {number} shiftY @param {Clip} clip */
    addText(node, style, shiftY, clip) {
      const raw = node.data;
      if (!/\S/.test(raw)) return;
      let color = style.webkitTextFillColor;
      if (style.backgroundClip === 'text' || isClear(color)) color = listIn(style.backgroundImage)[0] || style.color;
      if (isClear(color)) return;

      const size = parseFloat(style.fontSize), bold = Number(style.fontWeight) >= 600;
      const { textRange: range, originX, originY } = this;

      // Big headings stay readable on the map, so every word is placed exactly.
      if (size * this.scale >= CONFIG.HEADING_SIZE && raw.length < 240) {
        for (const match of raw.matchAll(/\S+/g)) {
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          const { left, top, width: w, height: h } = range.getBoundingClientRect();
          const x = left + originX, y = top + originY + shiftY;
          if (overlaps(x, y, w, h, clip)) this.add({ kind: 'word', x, y, w, h, text: match[0], size, bold, color, font: style.fontFamily });
        }
        return;
      }

      // Other text: one rectangle per line, from a single measurement.
      range.selectNodeContents(node);
      const lines = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
      const addLine = (/** @type {DOMRect} */ r, /** @type {string} */ text) => {
        const x = r.left + originX, y = r.top + originY + shiftY;
        if (!overlaps(x, y, r.width, r.height, clip)) return;
        this.add({ kind: 'line', x, y, w: Math.min(r.width, clip.right - x), h: r.height, textWidth: r.width, text, size, bold, color });
      };

      // Code keeps its indentation when the lines of text and the rectangles pair up.
      if (style.whiteSpace.startsWith('pre')) {
        const source = raw.replace(/\t/g, '    ').split('\n').filter((l) => l.length);
        if (source.length === lines.length) {
          lines.forEach((r, i) => addLine(r, source[i]));
          return;
        }
      }

      // Otherwise the text is shared out by line width. Asking the browser for the true line
      // breaks is slow, and at map size the gaps land close enough.
      const text = raw.replace(/\s+/g, ' ').trim();
      const total = lines.reduce((sum, r) => sum + r.width, 0);
      let from = 0;
      for (const r of lines) {
        const to = from + (text.length * r.width) / total;
        addLine(r, text.slice(Math.round(from), Math.round(to)));
        from = to;
      }
    }
  }

  const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });

  /**
   * Read some bands of a scroller's content.
   *
   * @param {Element} scroller
   * @param {Drawing} drawing        Only used for its measures; the caller merges the result.
   * @param {BandRange} range
   * @param {object} options
   * @param {TaskSignal} options.signal  Sets the priority, and stops the read when aborted
   *                                     (the returned promise then rejects with an AbortError).
   * @returns {Promise<Band[]>}
   */
  function read(scroller, drawing, range, { signal }) {
    return scheduler.postTask(async () => {
      const pass = new Pass(scroller, drawing, range);
      while (pass.runSlice()) {
        // Slices straight after each other crowd out the page's own frames, so wait for one.
        // At background priority the browser already sees to that.
        if (signal.priority !== 'background') await nextFrame();
        await scheduler.yield();     // keeps the priority and signal of this task
        pass.updateOrigin();
      }
      return pass.bands;
    }, { signal });
  }

  return { read, cut };
})();
