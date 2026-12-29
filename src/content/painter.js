/**
 * PAINTER: paints one map tile, which is a few bands of a Drawing, onto a canvas.
 * PAINTERS has one function per Shape kind (see drawing.js for the kinds).
 */

/**
 * @typedef {object} TileJob
 * @property {HTMLCanvasElement} canvas
 * @property {number} index          Which tile, counted from the top.
 * @property {number} width          Map width, in CSS pixels.
 * @property {number} pixelRatio
 * @property {string} background
 * @property {boolean} isGlass        Leave the background to CSS, so that the page shines through.
 * @property {boolean} frozen        Static map: keep the first version of every picture.
 * @property {(index: number) => void} onPictureReady  Asks for this tile to be painted again.
 */

const Painter = (() => {
  const { PLACEHOLDER, BAND_HEIGHT, BANDS_PER_TILE } = CONFIG;
  const TILE_HEIGHT = BAND_HEIGHT * BANDS_PER_TILE;

  /**
   * Images that had not loaded when they were painted, with the tiles they are on.
   * @type {WeakMap<Element, Set<number>>}
   */
  const missing = new WeakMap();

  /** @param {Drawing} drawing @param {TileJob} job */
  function paint(drawing, job) {
    const { canvas, index, width, pixelRatio } = job;
    canvas.width = Math.round(width * pixelRatio);        // setting the size also clears it
    canvas.height = TILE_HEIGHT * pixelRatio;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${TILE_HEIGHT}px`;
    canvas.style.top = `${index * TILE_HEIGHT}px`;

    const ctx = canvas.getContext('2d');
    if (!job.isGlass) {
      ctx.fillStyle = job.background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.translate(0, -index * TILE_HEIGHT * pixelRatio);  // painters below work in whole-map pixels

    const s = drawing.scale * pixelRatio;                 // page pixels to canvas pixels
    const first = index * BANDS_PER_TILE;
    for (let i = first; i < Math.min(drawing.bandCount, first + BANDS_PER_TILE); i++) {
      const band = drawing.bands[i];
      const isUnknown = band ? band.isUnknown : drawing.isComplete;    // no band: added since the last read
      if (!band && !isUnknown) continue;
      // A shape can be in several bands, so each band only paints its own strip.
      const top = Math.round(i * BAND_HEIGHT * pixelRatio), bottom = Math.round((i + 1) * BAND_HEIGHT * pixelRatio);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, canvas.width, bottom - top);
      ctx.clip();
      for (const shape of band?.shapes || []) {
        // Wrappers in the page's own colour would hide the glass.
        if (job.isGlass && shape.kind === 'box' && shape.color === job.background && !shape.color2) continue;
        ctx.globalAlpha = shape.alpha ?? 1;
        PAINTERS[shape.kind](ctx, shape, s, job);
      }
      if (isUnknown) hatch(ctx, canvas.width, top, bottom, pixelRatio);
      ctx.restore();
    }
  }

  /** Faint diagonal lines: "there is something here, but the page has not loaded it yet". */
  function hatch(ctx, width, top, bottom, pixelRatio) {
    const gap = 7 * pixelRatio;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(128,128,128,.2)';
    ctx.lineWidth = pixelRatio;
    ctx.beginPath();
    // Lines follow x + y = k * gap, so that they run on from one band to the next.
    for (let k = Math.ceil(top / gap); k * gap < bottom + width; k++) {
      ctx.moveTo(k * gap - top, top);
      ctx.lineTo(k * gap - bottom, bottom);
    }
    ctx.stroke();
  }

  /** Add a rectangle to the path, rounded if that would be visible. */
  function trace(ctx, x, y, w, h, radius) {
    ctx.beginPath();
    if (radius > 0.8) ctx.roundRect(x, y, w, h, Math.min(radius, w / 2, h / 2));
    else ctx.rect(x, y, w, h);
  }

  /** @type {Record<Shape['kind'], (ctx: CanvasRenderingContext2D, shape: Shape, s: number, job: TileJob) => void>} */
  const PAINTERS = {
    box(ctx, shape, s) {
      const x = shape.x * s, y = shape.y * s, w = shape.w * s, h = shape.h * s;
      if (shape.color2 && shape.color2 !== shape.color) {
        const gradient = ctx.createLinearGradient(x, y, x + w, y + h);
        gradient.addColorStop(0, shape.color);
        gradient.addColorStop(1, shape.color2);
        ctx.fillStyle = gradient;
      } else {
        ctx.fillStyle = shape.color;
      }
      trace(ctx, x, y, w, h, (shape.radius || 0) * s);
      ctx.fill();
    },

    outline(ctx, shape, s) {
      const w = shape.w * s, h = shape.h * s;
      if (w < 3 || h < 3) return;
      ctx.strokeStyle = shape.color;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1;
      trace(ctx, shape.x * s + 0.5, shape.y * s + 0.5, w - 1, h - 1, shape.radius * s);
      ctx.stroke();
    },

    rule(ctx, shape, s) {
      ctx.fillStyle = shape.color;
      ctx.globalAlpha = 0.6;
      ctx.fillRect(shape.x * s, shape.y * s, shape.w * s, 1);
    },

    /** One line of text: a bar per word, about as tall as its lowercase letters. */
    line(ctx, shape, s) {
      const { text } = shape;
      const left = shape.x * s, right = left + shape.w * s;
      const letter = (shape.textWidth * s) / text.length;
      const height = Math.max(1, shape.size * s * 0.56);
      const top = (shape.y + shape.h / 2) * s - height / 2;
      ctx.fillStyle = shape.color;
      ctx.globalAlpha = shape.bold ? 0.9 : 0.62;
      let wordStart = -1;
      for (let i = 0; i <= text.length; i++) {
        const isGap = i === text.length || text[i] === ' ';
        if (!isGap && wordStart < 0) wordStart = i;
        if (isGap && wordStart >= 0) {
          const from = left + wordStart * letter, to = Math.min(right, left + i * letter);
          if (to > from) ctx.fillRect(from, top, to - from, height);
          wordStart = -1;
        }
      }
    },

    word(ctx, shape, s) {
      ctx.fillStyle = shape.color;
      ctx.font = `${shape.bold ? 700 : 400} ${shape.size * s}px ${shape.font}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(shape.text, shape.x * s, (shape.y + shape.h / 2) * s, shape.w * s);
    },

    picture(ctx, shape, s, job) {
      const area = PageReader.cut(shape.x, shape.y, shape.w, shape.h, shape.clip);
      if (area.w <= 0 || area.h <= 0) return;
      const { el } = shape;
      const ownWidth = el.naturalWidth || el.videoWidth || el.width;
      const ownHeight = el.naturalHeight || el.videoHeight || el.height;

      // Size to draw at, following object-fit. Centred, which is also the CSS default.
      let { w, h } = shape;
      if (['cover', 'contain', 'scale-down'].includes(shape.fit)) {
        const pick = shape.fit === 'cover' ? Math.max : Math.min;
        const zoom = pick(w / ownWidth, h / ownHeight);
        w = ownWidth * zoom;
        h = ownHeight * zoom;
      }

      let source = null;
      if (el.tagName === 'IMG') {
        if (el.complete && ownWidth && ownHeight) {
          source = Thumbnails.get(el, w * s, h * s, job.frozen, () => job.onPictureReady(job.index));
        } else {
          if (!missing.has(el)) missing.set(el, new Set());
          missing.get(el).add(job.index);
        }
      } else if (el.tagName === 'VIDEO' ? el.readyState >= 2 : ownWidth && ownHeight) {
        source = el;
      }

      ctx.save();
      trace(ctx, area.x * s, area.y * s, area.w * s, area.h * s, shape.radius * s);
      if (source) {
        ctx.clip();
        ctx.drawImage(source, (shape.x + (shape.w - w) / 2) * s, (shape.y + (shape.h - h) / 2) * s, w * s, h * s);
      } else {
        ctx.fillStyle = PLACEHOLDER;
        ctx.fill();
      }
      ctx.restore();
    },
  };

  /** Tiles waiting for this image, now that it has loaded. @param {Element} img @returns {Iterable<number>} */
  function tilesMissing(img) {
    const tiles = missing.get(img) || [];
    missing.delete(img);
    return tiles;
  }

  return { paint, tilesMissing };
})();
