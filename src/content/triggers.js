/**
 * TRIGGERS: decides when the map opens and closes.
 *
 *   - the pointer rests on a scrollbar
 *   - a scrollbar is dragged
 *   - the wheel or trackpad scrolls, if "Show while scrolling" is on
 *   - a look is changed in the popup
 *   - Ctrl+F is pressed, if "Search with Ctrl+F" is on (find-box.js)
 *
 * This is the only code that runs on every page all the time, so it has to stay cheap: at most
 * one check per frame, and none at all while Scrollmap is switched off.
 */
const Triggers = (() => {
  // ------------------------------------------------------------------ timers

  let openTimer = 0, closeTimer = 0;
  /** @type {Element|null} The scroller that openTimer is for. */
  let openingFor = null;
  /** The map stays up at least until then, after wheel scrolling. */
  let lingerUntil = 0;
  const isInstant = () => Settings.values.animation === 'instant';

  function openSoon(/** @type {Element} */ scroller) {
    if (openingFor === scroller) return;
    cancelOpen();
    openingFor = scroller;
    openTimer = setTimeout(() => {
      openingFor = null;
      Minimap.open(scroller);
    }, isInstant() ? 0 : CONFIG.OPEN_DELAY);
  }
  function cancelOpen() {
    clearTimeout(openTimer);
    openingFor = null;
  }
  function closeSoon() {
    if (closeTimer || !Minimap.isOpen()) return;
    const delay = isInstant() ? 0 : CONFIG.CLOSE_DELAY;
    closeTimer = setTimeout(() => {
      closeTimer = 0;
      Minimap.close();
    }, Math.max(delay, lingerUntil - performance.now()));
  }
  function cancelClose() {
    clearTimeout(closeTimer);
    closeTimer = 0;
  }

  // ------------------------------------------------------------------ pointer

  const pointer = { x: -1, y: -1, buttons: 0, target: /** @type {EventTarget|null} */ (null) };
  let isCheckQueued = false;
  /** The pointer is on a scrollbar or on the map. */
  let isHovering = false;
  /** Chrome sends no pointer events during a scrollbar drag, so its start has to be remembered. */
  let isDraggingScrollbar = false;
  /** The map appeared under a resting pointer, so clicks go through it until the pointer leaves. */
  let isUnderPointer = false;

  /** Also used for pointerup, so that letting go of the map after a drag counts. @param {MouseEvent} e */
  function onMouseMove(e) {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.buttons = e.buttons;
    pointer.target = e.composedPath()[0];      // the real element, also inside web components
    if (isCheckQueued) return;
    isCheckQueued = true;
    requestAnimationFrame(checkPointer);
  }

  function checkPointer() {
    isCheckQueued = false;
    if (!isListening || Minimap.isDragging()) return;
    if (isDraggingScrollbar) {
      if (pointer.buttons) return;
      isDraggingScrollbar = false;
      Minimap.setScrubbing(false);
    }

    // Go by position: right after a drag, the map still receives events from elsewhere.
    if (!isUnderPointer && Minimap.covers(pointer.x, pointer.y)) {
      isHovering = true;
      cancelClose();
      return;
    }

    // With a button down, the user is selecting or dragging something on the page.
    const scroller = pointer.buttons ? null : Scrollers.withBarAt(pointer.x, pointer.y, pointer.target);
    isHovering = scroller !== null;
    if (isUnderPointer && (isHovering || !Minimap.covers(pointer.x, pointer.y))) {
      isUnderPointer = false;
      Minimap.setClickThrough(false);
    }
    if (!scroller) {
      cancelOpen();
      closeSoon();
      return;
    }
    cancelClose();
    if (Minimap.isShowing(scroller)) cancelOpen();
    else openSoon(scroller);
  }

  /** @param {MouseEvent} e */
  function onMouseDown(e) {
    const target = e.composedPath()[0];
    if (e.button !== 0 || Minimap.isMap(target)) return;
    const scroller = Scrollers.withBarAt(e.clientX, e.clientY, target);
    if (!scroller) return;
    isDraggingScrollbar = true;
    cancelOpen();
    cancelClose();
    Minimap.open(scroller);
    if (Minimap.isShowing(scroller)) Minimap.setScrubbing(true);
  }

  /** The pointer left the window, or the window lost focus. @param {Event} e */
  function onLeave(e) {
    if (e.type === 'mouseleave' && e.target !== document.documentElement) return;
    cancelOpen();
    if (isDraggingScrollbar || Minimap.isDragging()) return;
    isHovering = false;
    closeSoon();
  }

  // ------------------------------------------------------------------ wheel and trackpad

  let lastWheel = -Infinity;
  /** @param {WheelEvent} e */
  function onWheel(e) {
    if (!e.ctrlKey) lastWheel = performance.now();
  }

  /** Runs for the page and for every panel, but reacts only to scrolling by wheel. @param {Event} e */
  function onScroll(e) {
    if (!Settings.values.showOnScroll || FindBox.isOpen()) return;
    const now = performance.now();
    if (now - lastWheel > CONFIG.WHEEL_MEMORY || isHovering || isDraggingScrollbar || Minimap.isDragging()) return;
    const scroller = e.target === document ? Scrollers.page() : /** @type {Element} */ (e.target);
    if (!Minimap.isShowing(scroller)) {
      if (!Scrollers.deservesMap(scroller)) return;
      cancelOpen();
      Minimap.open(scroller);
      isUnderPointer = Minimap.covers(pointer.x, pointer.y);
      Minimap.setClickThrough(isUnderPointer);
    }
    lingerUntil = now + CONFIG.SCROLL_LINGER;
    cancelClose();
    closeSoon();
  }

  /** Show the map for a moment, so that the user sees what a setting does. */
  function preview() {
    if (!isListening) return;
    const scroller = Minimap.scroller() || Scrollers.main();
    if (!scroller) return;
    Minimap.open(scroller);
    lingerUntil = performance.now() + CONFIG.PREVIEW;
    cancelClose();
    closeSoon();
  }

  // ------------------------------------------------------------------ on and off

  /** @type {[EventTarget, string, (e: any) => void][]} */
  const LISTENERS = [
    [window, 'mousemove', onMouseMove],
    [window, 'pointerup', onMouseMove],
    [window, 'mousedown', onMouseDown],
    [document.documentElement, 'mouseleave', onLeave],
    [window, 'blur', onLeave],
    [window, 'wheel', onWheel],
    [document, 'scroll', onScroll],
    [window, 'pagehide', () => { FindBox.close(); Minimap.close(); }],
  ];
  let isListening = false;

  function start() {
    if (isListening) return;
    isListening = true;
    for (const [target, type, handler] of LISTENERS) target.addEventListener(type, handler, { capture: true, passive: true });
    addEventListener('keydown', FindBox.onKeyDown);        // not capturing: sites come first
  }

  function stop() {
    if (!isListening) return;
    isListening = false;
    for (const [target, type, handler] of LISTENERS) target.removeEventListener(type, handler, { capture: true });
    removeEventListener('keydown', FindBox.onKeyDown);
    FindBox.close();
    cancelOpen();
    cancelClose();
    lingerUntil = 0;
    isHovering = isDraggingScrollbar = isUnderPointer = false;
    Minimap.close();
  }

  return { start, stop, preview, check: checkPointer };
})();
