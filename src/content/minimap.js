/**
 * MINIMAP: opens, updates and closes the map. Only one is ever open.
 *
 * It shows what Drawings knows about the page, decides which tiles are painted (Painter), and
 * handles clicks and drags on the map. What makes it open or close is in triggers.js.
 *
 * Pixels: "map" values are CSS pixels on the map; "page" values are pixels of page content.
 */
const Minimap = (() => {
  const TILE_HEIGHT = CONFIG.BAND_HEIGHT * CONFIG.BANDS_PER_TILE;

  /** @type {MapParts|null} Created on first use. */
  let parts = null;
  let isOpen = false;
  /** @type {Element|null} What the map shows; kept after closing, until forget(). */
  let scroller = null;
  /** @type {Map<number, {canvas: HTMLCanvasElement, isStale: boolean}>} */
  const tiles = new Map();

  /** Sizes, set by layout() and measure(). */
  const size = { width: 0, scale: 0, room: 0, viewHeight: 0, maxScroll: 1, contentHeight: 0, mapHeight: 0, shownHeight: 0, boxHeight: 0 };
  let background = '';
  /** The look that the tiles were painted for. */
  let look = '';
  /** Where things are, set by render(). */
  const position = { offset: 0, boxTop: 0 };

  const isGlass = () => Settings.values.look === 'glass';
  const scrollEventsOf = (/** @type {Element} */ el) => (Scrollers.isPage(el) ? document : el);

  // ------------------------------------------------------------------ open and close

  let forgetTimer = 0;

  /** @param {Element} target  The scroller to show. */
  function open(target) {
    if (isOpen && scroller === target) return;
    if (!target.isConnected || !Scrollers.deservesMap(target)) return;
    if (isOpen) stop();
    clearTimeout(forgetTimer);
    parts ||= createParts();
    if (scroller !== target) clearTiles();
    scroller = target;
    isOpen = true;

    layout();
    setClickThrough(false);
    const { animation } = Settings.values;
    parts.wrap.classList.toggle('blur', animation === 'blur');
    parts.wrap.classList.toggle('glass', isGlass());
    parts.wrap.style.setProperty('--time', `${CONFIG.ANIMATION[animation]}ms`);
    parts.panel.style.setProperty('--opacity', String(1 - Settings.values.transparency / 100));
    const parent = Scrollers.mapParent(scroller);
    if (parts.host.parentNode !== parent) parent.append(parts.host);
    parts.host.showPopover();
    parts.wrap.getBoundingClientRect();       // commits the hidden state, so the animation has a start
    parts.wrap.classList.add('on');
    for (const tile of tiles.values()) tile.isStale = true;   // pictures may have loaded meanwhile
    render();

    scrollEventsOf(scroller).addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onResize);
    document.addEventListener('load', onLoad, true);          // load events do not bubble
    Drawings.follow(scroller, size.scale, repaintBands);
  }

  /** Stop all work, without hiding the map yet. */
  function stop() {
    isOpen = false;
    scrollEventsOf(scroller).removeEventListener('scroll', onScroll);
    removeEventListener('resize', onResize);
    document.removeEventListener('load', onLoad, true);
    Drawings.stop();
    Thumbnails.cancel();
    drag = null;
    parts.view.classList.remove('held');
    pointerY = null;
    isScrubbing = false;
    showLabel();
  }

  function close() {
    if (!isOpen) return;
    stop();
    parts.wrap.classList.remove('on');
    const remove = () => {
      if (!isOpen) parts.host.remove();       // may have been opened again meanwhile
    };
    const time = CONFIG.ANIMATION[Settings.values.animation];
    if (time) setTimeout(remove, time + 20);
    else remove();
    forgetTimer = setTimeout(forget, CONFIG.FORGET_AFTER);
  }

  function forget() {
    if (isOpen) return;
    clearTiles();
    Drawings.forget(scroller);
    scroller = null;
    Scrollers.forget();
  }

  function createParts() {
    const p = MapElement.create();
    p.panel.addEventListener('pointerdown', startDrag);
    p.panel.addEventListener('pointermove', onPointerMove);
    p.panel.addEventListener('pointerleave', onPointerLeave);
    p.panel.addEventListener('pointerup', endDrag);
    p.panel.addEventListener('pointercancel', endDrag);
    p.panel.addEventListener('wheel', forwardWheel, { passive: false });
    return p;
  }

  // ------------------------------------------------------------------ size and position

  /** Place the map beside the scrollbar. Needed on opening and after a resize. */
  function layout() {
    const box = Scrollers.boxOf(scroller);
    const gap = isGlass() ? CONFIG.GLASS_GAP : 0;
    const top = Math.max(0, box.top) + gap, bottom = Math.min(innerHeight, box.top + box.height) - gap;
    const newBackground = Colors.backdrop(scroller);
    size.width = Math.round(Math.min(CONFIG.MAP_WIDTH, box.width * CONFIG.MAX_MAP_SHARE));
    size.room = bottom - top;
    const scale = size.width / box.width;
    if (scale !== size.scale || newBackground !== background || look !== Settings.values.look) clearTiles();
    look = Settings.values.look;
    size.scale = scale;
    background = newBackground;

    const { isBarOnLeft } = box;
    const left = isBarOnLeft ? box.barLeft + box.bar + gap : box.barLeft - gap - size.width;
    const labelRoom = isBarOnLeft ? innerWidth - left - size.width : left;
    parts.wrap.classList.toggle('bar-on-left', isBarOnLeft);
    parts.place(left, top, size.width, size.room);
    parts.wrap.style.setProperty('--background', background);
    parts.label.style.maxWidth = `${Math.max(0, Math.min(CONFIG.LABEL_WIDTH, labelRoom - 24))}px`;
    parts.panel.style.setProperty('--veil', Colors.isDark(background) ? 'rgba(0,0,0,.42)' : 'rgba(110,118,130,.24)');
    measure();
  }

  /** Update what depends on the length of the content. */
  function measure() {
    size.viewHeight = scroller.clientHeight;
    size.contentHeight = scroller.scrollHeight;
    size.maxScroll = Math.max(1, size.contentHeight - size.viewHeight);
    size.mapHeight = size.contentHeight * size.scale;
    size.shownHeight = Math.min(size.room, size.mapHeight);
    size.boxHeight = Math.max(CONFIG.MIN_VIEW_BOX, size.viewHeight * size.scale);
    parts.panel.style.height = `${size.shownHeight}px`;
    parts.panel.classList.toggle('short', size.mapHeight < size.room);
    parts.view.style.height = `${size.boxHeight}px`;
    parts.tail.style.top = `${size.mapHeight - CONFIG.FEED_FADE}px`;
  }

  /**
   * Show the current scroll position. A map taller than the window slides, so that its top shows
   * at the top of the page and its bottom at the end. Only transforms change, which is cheap.
   */
  function render() {
    const progress = Math.min(1, Math.max(0, scroller.scrollTop / size.maxScroll));
    position.offset = (size.mapHeight - size.shownHeight) * progress;
    position.boxTop = (size.shownHeight - size.boxHeight) * progress;
    parts.strip.style.transform = `translateY(${-position.offset}px)`;
    parts.view.style.transform = `translateY(${position.boxTop}px)`;
    paintTiles();
    showLabel();
  }

  let isFrameQueued = false;
  function onScroll() {
    if (isFrameQueued) return;
    isFrameQueued = true;
    requestAnimationFrame(() => {
      isFrameQueued = false;
      if (!isOpen) return;
      if (scroller.scrollHeight !== size.contentHeight) {   // e.g. an infinite feed loaded more
        measure();
        Drawings.get(scroller)?.resize(size.contentHeight);
        for (const tile of tiles.values()) tile.isStale = true;
        Drawings.changed(scroller.lastElementChild || scroller);
      }
      render();
    });
  }

  function onResize() {
    const oldScale = size.scale;
    layout();
    render();
    if (size.scale !== oldScale) Drawings.follow(scroller, size.scale, repaintBands);
  }

  /** Something in the page finished loading. @param {Event} e */
  function onLoad(e) {
    const el = /** @type {Element} */ (e.target);
    for (const index of Painter.tilesMissing(el)) repaintSoon(index);
    Drawings.changed(el);
  }

  // ------------------------------------------------------------------ tiles

  function clearTiles() {
    for (const { canvas } of tiles.values()) canvas.remove();
    tiles.clear();
  }

  const markStale = (/** @type {number} */ index) => {
    const tile = tiles.get(index);
    if (tile) tile.isStale = true;
  };

  /** Paint the tiles in view that need it, and drop those that are far away. */
  function paintTiles() {
    const drawing = Drawings.get(scroller);
    if (drawing?.scale !== size.scale) return;
    parts.tail.classList.toggle('on', drawing.isEndless);
    const last = Math.ceil(size.mapHeight / TILE_HEIGHT) - 1;
    const from = Math.floor(position.offset / TILE_HEIGHT);
    const to = Math.min(last, Math.floor((position.offset + size.shownHeight) / TILE_HEIGHT));

    for (const [index, { canvas }] of tiles) {
      if (index >= from - 1 && index <= to + 1) continue;
      canvas.remove();
      tiles.delete(index);
    }
    for (let index = from; index <= to; index++) {
      let tile = tiles.get(index);
      if (!tile) {
        tile = { canvas: document.createElement('canvas'), isStale: true };
        tiles.set(index, tile);
        parts.strip.append(tile.canvas);
      }
      if (!tile.isStale) continue;
      tile.isStale = false;
      Painter.paint(drawing, {
        canvas: tile.canvas, index, background, width: size.width,
        pixelRatio: Math.min(CONFIG.MAX_PIXEL_RATIO, devicePixelRatio || 1),
        isGlass: isGlass(),
        frozen: Settings.values.refresh === 'static',
        onPictureReady: repaintSoon,
      });
    }
  }

  /** Newly read bands. @param {BandRange} range */
  function repaintBands({ from, to }) {
    for (const [index, tile] of tiles) {
      const first = index * CONFIG.BANDS_PER_TILE;
      if (first <= to && first + CONFIG.BANDS_PER_TILE > from) tile.isStale = true;
    }
    measure();
    render();
  }

  let isRepaintQueued = false;
  /** Paint one tile again. Requests within a frame are combined. @param {number} index */
  function repaintSoon(index) {
    markStale(index);
    if (isRepaintQueued) return;
    isRepaintQueued = true;
    requestAnimationFrame(() => {
      isRepaintQueued = false;
      if (isOpen) paintTiles();
    });
  }

  // ------------------------------------------------------------------ click, drag and wheel

  /** @type {{pointerY: number, boxTop: number}|null} */
  let drag = null;
  const scrollTo = (/** @type {number} */ top) => scroller.scrollTo({ top, behavior: 'instant' });

  /** @param {PointerEvent} e */
  function startDrag(e) {
    if (!isOpen || e.button !== 0) return;
    const y = e.clientY - parts.panel.getBoundingClientRect().top;
    const isOnBox = y >= position.boxTop && y <= position.boxTop + size.boxHeight;
    if (!isOnBox) {
      scrollTo((y + position.offset) / size.scale - size.viewHeight / 2);   // centre what was clicked
      render();
    }
    drag = { pointerY: e.clientY, boxTop: position.boxTop };
    parts.panel.setPointerCapture(e.pointerId);
    parts.view.classList.add('held');
  }

  /** @param {PointerEvent} e */
  function onPointerMove(e) {
    pointerY = e.clientY - parts.panel.getBoundingClientRect().top;
    if (drag) moveDrag(e);
    else showLabel();
  }

  function onPointerLeave() {
    pointerY = null;
    showLabel();
  }

  /** @param {PointerEvent} e */
  function moveDrag(e) {
    const travel = size.shownHeight - size.boxHeight;
    if (travel <= 0) return;
    scrollTo(((drag.boxTop + e.clientY - drag.pointerY) / travel) * size.maxScroll);
  }

  function endDrag() {
    drag = null;
    parts.view.classList.remove('held');
  }

  /** The map is not inside the scroller, so the wheel has to be passed on. @param {WheelEvent} e */
  function forwardWheel(e) {
    if (e.ctrlKey || !isOpen) return;                       // Ctrl+wheel zooms the page
    e.preventDefault();
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? size.viewHeight : 1;
    scroller.scrollBy({ top: e.deltaY * unit, behavior: 'instant' });
  }

  // ------------------------------------------------------------------ section label

  /** Pointer position on the map, or null. @type {number|null} */
  let pointerY = null;
  /** The page's own scrollbar is being dragged. */
  let isScrubbing = false;

  /** Name the section under the pointer or, while dragging, the one in the middle of the screen. */
  function showLabel() {
    const isMoving = drag !== null || isScrubbing;
    let text = '', y = 0;
    if (isOpen && (isMoving || pointerY !== null)) {
      y = isMoving ? position.boxTop + size.boxHeight / 2 : pointerY;
      text = Drawings.get(scroller)?.headingAt((y + position.offset) / size.scale) || '';
    }
    parts.label.classList.toggle('on', text !== '');
    if (!text) return;
    parts.label.textContent = text;
    const inside = Math.min(size.room - 14, Math.max(14, y));
    parts.label.style.transform = `translateY(calc(${inside}px - 50%))`;
  }

  // ------------------------------------------------------------------ questions from triggers.js

  /** Let clicks fall through to the page. @param {boolean} on */
  const setClickThrough = (on) => { parts?.wrap.classList.toggle('click-through', on); };

  /** @param {boolean} on */
  function setScrubbing(on) {
    if (isScrubbing === on || !parts) return;
    isScrubbing = on;
    showLabel();
  }

  /** Whether a viewport point is over the map, or in the gap between the map and the scrollbar. */
  function covers(/** @type {number} */ x, /** @type {number} */ y) {
    if (!isOpen) return false;
    const rect = parts.panel.getBoundingClientRect();
    const gap = isGlass() ? CONFIG.GLASS_GAP : 0;
    const isBarOnLeft = parts.wrap.classList.contains('bar-on-left');
    return x >= rect.left - (isBarOnLeft ? gap : 0) && x <= rect.right + (isBarOnLeft ? 0 : gap) && y >= rect.top && y <= rect.bottom;
  }

  return {
    open, close, covers, setClickThrough, setScrubbing,
    isOpen: () => isOpen,
    /** @param {Element} el */
    isShowing: (el) => isOpen && scroller === el,
    isDragging: () => drag !== null,
    /** @param {EventTarget} target */
    isMap: (target) => parts !== null && target === parts.host,
  };
})();
