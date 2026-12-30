/**
 * FINDER: finds every place on the page where a text occurs: what is typed in the search box
 * (find-box.js) or, without that, what is selected.
 *
 * It only works while the map is open, and only if there is something to find. It searches what the
 * page has loaded, ignoring upper and lower case, also across bold words and links ("light<b>house</b>")
 * but not from one paragraph into the next.
 */

/**
 * @typedef {object} Match  Where it is in the scroller's content, in page pixels.
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {StaticRange} [range]  Only for the search box, which colours the match on the page.
 */
/** @typedef {{query: string, matches: Match[], isDone: boolean}} Found  isDone is false while the search is on. */

const Finder = (() => {
  const TYPING_TAGS = new Set(['TEXTAREA', 'SELECT', 'INPUT']);

  /** One search of one scroller. */
  class Search {
    /** @param {Element} scroller @param {string} query @param {boolean} withRanges */
    constructor(scroller, query, withRanges) {
      this.scroller = scroller;
      this.withRanges = withRanges;
      const escaped = query.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
      this.pattern = new RegExp(escaped.replace(/ /g, '\\s+'), 'giu');       // the page may break the line there
      this.start = Scrollers.isPage(scroller) ? document.body : scroller;
      /** @type {Node[]} Still to visit. */
      this.stack = [this.start];
      /** @type {Match[]} The result. */
      this.matches = [];
      this.range = document.createRange();
      /** @type {Map<Element, Element>} The paragraph, or other block, that an element's text is part of. */
      this.blocks = new Map();
      this.clearText(null);
      this.updateOrigin();
    }

    updateOrigin() {
      this.origin = Scrollers.contentOrigin(this.scroller);
      /** @type {Map<Element, {shiftY: number, clip: Clip}|null>} */
      this.places = new Map();
    }

    /** The text collected so far of one block, and the nodes it came from. @param {Element|null} block */
    clearText(block) {
      this.block = block;
      this.text = '';
      /** @type {{node: Text, from: number}[]} */
      this.pieces = [];
    }

    /** Visit nodes until the time slice is used up. @returns {boolean} whether any are left */
    runSlice() {
      const deadline = performance.now() + CONFIG.SLICE;
      while (this.stack.length && this.matches.length < CONFIG.MAX_MATCHES) {
        this.visit(this.stack.pop());
        if (performance.now() > deadline) return true;
      }
      this.searchText();
      return false;
    }

    /** @param {Node} node */
    visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = /** @type {Text} */ (node);
        const parent = text.parentElement || /** @type {ShadowRoot} */ (text.getRootNode()).host;
        const block = this.blockOf(parent);
        if (block !== this.block) {
          this.searchText();
          this.clearText(block);
        }
        this.pieces.push({ node: text, from: this.text.length });
        this.text += text.data;
      } else if (node instanceof Element) {
        if (node.tagName === 'BR') this.text += '\n';
        if (Walking.SKIPPED_TAGS.has(node.tagName) || TYPING_TAGS.has(node.tagName) || Minimap.isMap(node)) return;
        const children = Walking.childrenOf(node);
        for (let i = children.length - 1; i >= 0; i--) this.stack.push(children[i]);   // in reverse: page order
      }
    }

    /** @param {Element} el @returns {Element} */
    blockOf(el) {
      let block = this.blocks.get(el);
      if (!block) {
        const { display } = getComputedStyle(el);
        const outer = display === 'inline' || display === 'contents' ? Scrollers.parentOf(el) : null;
        block = outer ? this.blockOf(outer) : el;
        this.blocks.set(el, block);
      }
      return block;
    }

    searchText() {
      let piece = 0;
      const { pieces } = this;
      /** The text node and offset for a position in this.text. Positions only ever go up. */
      const at = (/** @type {number} */ position) => {
        while (piece + 1 < pieces.length && pieces[piece + 1].from <= position) piece++;
        const { node, from } = pieces[piece];
        return { node, offset: Math.min(position - from, node.length) };
      };
      for (const match of this.text.matchAll(this.pattern)) {
        if (this.matches.length >= CONFIG.MAX_MATCHES) return;
        const first = at(match.index), last = at(match.index + match[0].length - 1);
        this.range.setStart(first.node, first.offset);
        this.range.setEnd(last.node, Math.min(last.offset + 1, last.node.length));
        this.add(first.node.parentElement || /** @type {ShadowRoot} */ (first.node.getRootNode()).host);
      }
    }

    /** Note the place of this.range, if the user can get to see it. @param {Element} el  The element it is in. */
    add(el) {
      const rect = [...this.range.getClientRects()].find((r) => r.width > 0 && r.height > 0);
      const place = rect && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && this.placeOf(el);
      if (!place) return;
      const { x, y, w, h } = Walking.cut(rect.left + this.origin.x, rect.top + this.origin.y + place.shiftY, rect.width, rect.height, place.clip);
      if (w <= 1 || h <= 1) return;
      const { range } = this;
      this.matches.push(this.withRanges ? { x, y, w, h, range: new StaticRange(range) } : { x, y, w, h });
    }

    /**
     * What an element's ancestors do to its place, as in page-reader.js; null if it is folded away,
     * or floats over the content, because then it is everywhere and nowhere.
     * @param {Element|null} el @returns {{shiftY: number, clip: Clip}|null}
     */
    placeOf(el) {
      if (!el || el === this.start) {
        return { shiftY: 0, clip: { left: 0, top: 0, right: this.scroller.clientWidth, bottom: this.scroller.scrollHeight } };
      }
      if (this.places.has(el)) return this.places.get(el);
      const outer = this.placeOf(Scrollers.parentOf(el));
      const style = getComputedStyle(el);
      let place = style.position === 'fixed' || style.contentVisibility === 'hidden' ? null : outer;
      if (place && (style.position === 'sticky' || Walking.clips(style))) {
        const rect = el.getBoundingClientRect();
        const shiftY = place.shiftY + (style.position === 'sticky' ? Walking.unstick(el, rect, style) : 0);
        let { clip } = place;
        if (Walking.clips(style)) {
          const area = Walking.cut(rect.left + this.origin.x, rect.top + this.origin.y + shiftY, rect.width, rect.height, clip);
          clip = { left: area.x, top: area.y, right: area.x + area.w, bottom: area.y + area.h };
        }
        place = { shiftY, clip };
      }
      this.places.set(el, place);
      return place;
    }
  }

  // ------------------------------------------------------------------ what to look for

  /** @type {{scroller: Element, onFound: (found: Found) => void}|null} */
  let following = null;
  let query = '';
  /** @type {string|null} What is in the search box; null while that is closed. */
  let typed = null;
  /** @type {TaskController|null} The search in progress, if any. */
  let searching = null;
  let timer = 0;
  let searchedAt = -Infinity;

  /** The selected text, if it is something to look for. */
  function selectedText() {
    if (document.activeElement?.matches('input, textarea')) return '';
    const text = String(getSelection()).trim();
    if (text.length < CONFIG.FIND_LENGTH[0] || text.length > CONFIG.FIND_LENGTH[1] || text.includes('\n')) return '';
    return text.replace(/\s+/g, ' ');
  }

  /**
   * Report matches of the selected text until stop() is called.
   * @param {Element} scroller @param {(found: Found) => void} onFound  Also called when there is nothing to find.
   */
  function follow(scroller, onFound) {
    stop();
    following = { scroller, onFound };
    document.addEventListener('selectionchange', onSelection);
    onFound({ query: '', matches: [], isDone: true });
    updateQuery();
  }

  function stop() {
    following = null;
    query = '';
    typed = null;
    document.removeEventListener('selectionchange', onSelection);
    clearTimeout(timer);
    timer = 0;
    searching?.abort();
    searching = null;
  }

  /** A selection changes with every move of the mouse, so wait until it rests. */
  function onSelection() {
    if (typed !== null) return;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; updateQuery(); }, CONFIG.FIND_DELAY);
  }

  /** From the search box. @param {string|null} text */
  function setTyped(text) {
    if (!following) return;
    typed = text;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; updateQuery(); }, text === null ? 0 : CONFIG.TYPING_DELAY);
  }

  function updateQuery() {
    let text = '';
    if (typed !== null) text = typed.trim() && typed.replace(/\s+/g, ' ');
    else if (Settings.values.matchSelection) text = selectedText();
    if (text === query) return;
    query = text;
    following.onFound({ query, matches: [], isDone: !query });
    if (query) search('user-visible');
    else searching?.abort();
  }

  /** The page changed, so there may be other matches now. */
  function searchAgain() {
    if (!query || timer) return;
    timer = setTimeout(() => { timer = 0; search('background'); }, Math.max(0, searchedAt + CONFIG.FIND_AGAIN_EVERY - performance.now()));
  }

  /** @param {TaskPriority} priority */
  async function search(priority) {
    searching?.abort();
    const task = searching = new TaskController({ priority });
    const { scroller, onFound } = following, wanted = query, withRanges = typed !== null;
    try {
      const { matches } = await Walking.inSlices(() => new Search(scroller, wanted, withRanges), task.signal);
      if (searching === task) onFound({ query: wanted, matches, isDone: true });
    } catch (error) {
      if (error.name !== 'AbortError') throw error;      // the map closed, or the selection changed
    } finally {
      if (searching === task) searching = null;
      searchedAt = performance.now();
    }
  }

  return { follow, stop, searchAgain, selectedText, setTyped };
})();
