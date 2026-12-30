/**
 * WALKING: what the page reader and the finder share, as both go through all of a page's content.
 */
const Walking = (() => {
  /** Never part of what the user sees. */
  const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'LINK', 'META', 'BR', 'OPTION', 'SOURCE', 'TRACK', 'AREA', 'MAP']);

  /** Children as displayed, so web components are read the way the user sees them. @param {Element} el */
  function childrenOf(el) {
    if (el instanceof HTMLDetailsElement && !el.open) return [...el.children].filter((child) => child.tagName === 'SUMMARY').slice(0, 1);
    const shadow = el instanceof HTMLElement ? chrome.dom.openOrClosedShadowRoot(el) : null;
    if (shadow) return shadow.childNodes;
    if (el instanceof HTMLSlotElement) {
      const assigned = el.assignedNodes();
      if (assigned.length) return assigned;
    }
    return el.childNodes;
  }

  /**
   * How far to move a stuck header, so it is drawn at its home instead of where the reader is.
   * @param {Element} el @param {DOMRect} rect @param {CSSStyleDeclaration} style
   */
  function unstick(el, rect, style) {
    const parent = Scrollers.parentOf(el)?.getBoundingClientRect();
    if (!parent || style.top === 'auto') return 0;
    let home = parent.top;
    const before = el.previousElementSibling?.getBoundingClientRect();
    const isAbove = before && before.height && before.right > rect.left + 1 && before.left < rect.right - 1;
    if (isAbove) home = before.bottom;
    home += parseFloat(style.marginTop) || 0;
    return home < rect.top - 1 ? home - rect.top : 0;
  }

  /** The part of a rectangle inside a clip. w or h is 0 or less if nothing is left. */
  function cut(x, y, w, h, /** @type {Clip} */ clip) {
    const left = Math.max(x, clip.left), top = Math.max(y, clip.top);
    return { x: left, y: top, w: Math.min(x + w, clip.right) - left, h: Math.min(y + h, clip.bottom) - top };
  }

  /** Whether an element hides what sticks out of it. @param {CSSStyleDeclaration} style */
  const clips = (style) => style.overflowX !== 'visible' && style.display !== 'inline' && style.display !== 'contents';

  const nextFrame = () => new Promise((resolve) => { requestAnimationFrame(resolve); });

  /**
   * Do a long piece of work in short slices, so that the page stays responsive.
   * @template {{runSlice: () => boolean, updateOrigin: () => void}} Work
   * @param {() => Work} begin  runSlice() returns whether anything is left; updateOrigin() is
   *                            called after every pause, because the user may have scrolled.
   * @param {TaskSignal} signal  Sets the priority, and stops the work when aborted
   *                             (the returned promise then rejects with an AbortError).
   * @returns {Promise<Work>}
   */
  const inSlices = (begin, signal) => scheduler.postTask(async () => {
    const work = begin();
    while (work.runSlice()) {
      // Slices straight after each other crowd out the page's own frames, so wait for one.
      // At background priority the browser already sees to that.
      if (signal.priority !== 'background') await nextFrame();
      await scheduler.yield();     // keeps the priority and signal of this task
      work.updateOrigin();
    }
    return work;
  }, { signal });

  return { SKIPPED_TAGS, childrenOf, unstick, cut, clips, inSlices };
})();
