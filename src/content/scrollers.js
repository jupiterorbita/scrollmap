/**
 * SCROLLERS: finds what can scroll, and where its scrollbar is.
 *
 * A "scroller" is the element that scrolls: the page itself, or a panel inside it (as in
 * Gmail or chat apps). The rest of the code treats both the same way.
 */

/**
 * @typedef {object} ScrollerBox  Visible area of a scroller, in viewport coordinates.
 * @property {number} left
 * @property {number} top
 * @property {number} width     Without the scrollbar.
 * @property {number} height
 * @property {number} bar       Scrollbar width; the hover strip's width if the bar takes no space.
 * @property {number} barLeft   Left edge of the scrollbar.
 * @property {boolean} isBarOnLeft  As in right-to-left panels.
 */

const Scrollers = (() => {
  const { MIN_RATIO, MIN_PANEL, EDGE_STRIP } = CONFIG;

  /** The element that scrolls the page as a whole. */
  const page = () => document.scrollingElement || document.documentElement;

  /** @param {Element} el */
  const isPage = (el) => el === page();

  /** The next element out, stepping through slots and shadow roots. @param {Element} el @returns {Element|null} */
  const parentOf = (el) => el.assignedSlot || el.parentElement || /** @type {ShadowRoot} */ (el.getRootNode()).host || null;

  /** @param {Element} el */
  const isTall = (el) => el.scrollHeight > el.clientHeight * MIN_RATIO;

  /** False for apps that lock the page with overflow: hidden and scroll a panel instead. */
  function pageScrolls() {
    if (!isTall(page())) return false;
    const html = getComputedStyle(document.documentElement).overflowY;
    if (html === 'hidden' || html === 'clip') return false;
    return !(html === 'visible' && document.body && getComputedStyle(document.body).overflowY === 'hidden');
  }

  /** @param {Element} el */
  function isScrollablePanel(el) {
    if (el.tagName === 'TEXTAREA' || el.clientHeight < MIN_PANEL || el.clientWidth < MIN_PANEL) return false;
    if (el.scrollHeight <= el.clientHeight || isPage(el)) return false;
    const style = getComputedStyle(el);
    return ['auto', 'scroll', 'overlay'].includes(style.overflowY) && style.scrollbarWidth !== 'none';
  }

  /** Whether this scroller should get a map at all. @param {Element} el */
  const deservesMap = (el) => (isPage(el) ? pageScrolls() : isTall(el) && isScrollablePanel(el));

  /** @param {Element} el @returns {ScrollerBox} */
  function boxOf(el) {
    if (isPage(el)) {
      const bar = innerWidth - el.clientWidth;
      return {
        left: 0, top: 0, width: el.clientWidth, height: el.clientHeight,
        bar: bar || EDGE_STRIP, barLeft: innerWidth - (bar || EDGE_STRIP), isBarOnLeft: false,   // even if right-to-left
      };
    }
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const borderLeft = parseFloat(style.borderLeftWidth), borderRight = parseFloat(style.borderRightWidth);
    const taken = Math.round(/** @type {HTMLElement} */ (el).offsetWidth - el.clientWidth - borderLeft - borderRight);
    const bar = taken > 0 ? taken : EDGE_STRIP;
    const isBarOnLeft = style.direction === 'rtl';
    return {
      left: rect.left + el.clientLeft,         // clientLeft includes a scrollbar on the left
      top: rect.top + el.clientTop,
      width: el.clientWidth,
      height: el.clientHeight,
      bar,
      barLeft: isBarOnLeft ? rect.left + borderLeft : rect.right - borderRight - bar,
      isBarOnLeft,
    };
  }

  /** Add this to a viewport position to get a position in the scroller's content. @param {Element} el */
  function contentOrigin(el) {
    if (isPage(el)) return { x: el.scrollLeft, y: el.scrollTop };
    const rect = el.getBoundingClientRect();
    return { x: el.scrollLeft - rect.left - el.clientLeft, y: el.scrollTop - rect.top - el.clientTop };
  }

  /**
   * Where the map has to be in the page to be clickable. An open modal dialog makes everything
   * outside it dead, and a click outside a popover closes it, so the map goes inside those.
   * @param {Element} el @returns {Element}
   */
  function mapParent(el) {
    for (let outer = el; outer; outer = parentOf(outer)) {
      if (outer.matches('dialog:modal, :popover-open')) return outer;
    }
    return [...document.querySelectorAll('dialog:modal')].at(-1) || document.documentElement;
  }

  // The panels around the pointer. Pointer moves are frequent and mostly stay on one element,
  // so the last answer is kept.
  /** @type {Element|null} */ let lastTarget = null;
  /** @type {Element[]} */ let lastPanels = [];
  function panelsAround(target) {
    if (target === lastTarget) return lastPanels;
    lastTarget = target;
    lastPanels = [];
    for (let el = target; el && el !== document.documentElement; el = parentOf(el)) {
      if (isScrollablePanel(el)) lastPanels.push(el);
    }
    return lastPanels;
  }

  /**
   * The scroller whose scrollbar is at this point, if any.
   * @param {number} x @param {number} y
   * @param {EventTarget} target  The innermost element under the pointer.
   * @returns {Element|null}
   */
  function withBarAt(x, y, target) {
    const isOnBar = (el) => {
      const box = boxOf(el);
      return x >= box.barLeft && x <= box.barLeft + box.bar && y >= box.top && y <= box.top + box.height;
    };
    // The distance check comes first because it costs nothing.
    if (innerWidth - x <= 24 && pageScrolls() && isOnBar(page())) return page();
    if (!(target instanceof Element)) return null;
    return panelsAround(target).find((el) => el.isConnected && isTall(el) && isOnBar(el)) || null;
  }

  /** What the user is most likely reading: the page or, if that does not scroll, a panel. @returns {Element|null} */
  function main() {
    const isBehindDialog = document.querySelector('dialog:modal') !== null;
    if (!isBehindDialog && pageScrolls()) return page();
    /** @type {Element|null} */ let best = null;
    // Look at a few points, and take the widest panel there is.
    for (const x of [0.5, 0.3, 0.7]) {
      let el = document.elementFromPoint(innerWidth * x, innerHeight / 2);
      while (el?.shadowRoot?.elementFromPoint) {
        const inner = el.shadowRoot.elementFromPoint(innerWidth * x, innerHeight / 2);
        if (!inner || inner === el) break;
        el = inner;
      }
      for (; el && el !== document.documentElement; el = parentOf(el)) {
        if (deservesMap(el) && el.clientWidth > (best?.clientWidth || 0)) best = el;
      }
    }
    return best;
  }

  /** Drop references to page elements. */
  const forget = () => { lastTarget = null; lastPanels = []; };

  return { page, isPage, parentOf, deservesMap, boxOf, contentOrigin, mapParent, withBarAt, main, forget };
})();
