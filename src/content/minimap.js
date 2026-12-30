/**
 * MINIMAP: opens, updates and closes the map. Only one is ever open.
 *
 * It shows what Drawings knows about the page, decides which tiles are painted (Painter), and
 * handles clicks and drags on the map. What makes it open or close is in triggers.js.
 * On top of the picture it shows matches of the selected text (Finder) and the way back (WayBack).
 *
 * Pixels: "map" values are CSS pixels on the map; "page" values are pixels of page content.
 */
const Minimap = (() => {
  const TILE_HEIGHT = CONFIG.BAND_HEIGHT * CONFIG.BANDS_PER_TILE;

  /** @type {MapParts|null} Created on first use. */
  let parts = null;
  let isOpen = false;
  /** The search box is open, so the map has to stay. */
  let isHeld = false;
  /** @type {Element|null} What the map shows; kept after closing, until forget(). */
  let scroller = null;
  /** @type {Map<number, {canvas: HTMLCanvasElement, isStale: boolean}>} */
  const tiles = new Map();

  /** Sizes, set by layout() and measure(). `end` is the length of the soft end, or 0. */
  const size = { width: 0, scale: 0, room: 0, viewHeight: 0, maxScroll: 1, contentHeight: 0, mapHeight: 0, shownHeight: 0, boxHeight: 0, end: 0 };
  let background = '';
  /** The look that the tiles were painted for. */
  let look = '';
  /** The free space beside the map, set by layout(). */
  const side = { edge: 0, isOnRight: false, top: 0, room: 0 };
  /** Where things are, set by render(). */
  const position = { offset: 0, boxTop: 0 };

  const isGlass = () => Settings.values.look === 'glass';
  const isFramed = () => Settings.values.frame !== 'none';
  /** Between the map and everything around it. */
  const gapAround = () => (isFramed() ? CONFIG.FRAME_GAP : isGlass() ? CONFIG.GLASS_GAP : 0);
  const scrollEventsOf = (/** @type {Element} */ el) => (Scrollers.isPage(el) ? document : el);

  // ------------------------------------------------------------------ open and close

  let forgetTimer = 0;

  /** @param {Element} target  The scroller to show. */
  function open(target) {
    if (isOpen && (scroller === target || isHeld)) return;
    if (!target.isConnected || !Scrollers.deservesMap(target)) return;
    if (isOpen) stop();
    clearTimeout(forgetTimer);
    parts ||= createParts();
    if (scroller !== target) clearTiles();
    scroller = target;
    isOpen = true;

    layout();
    setClickThrough(false);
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
    Finder.follow(scroller, (result) => { showFound(result); FindBox.onFound(result); });
  }

  /** Stop all work, without hiding the map yet. */
  function stop() {
    isOpen = false;
    scrollEventsOf(scroller).removeEventListener('scroll', onScroll);
    removeEventListener('resize', onResize);
    document.removeEventListener('load', onLoad, true);
    Drawings.stop();
    Finder.stop();
    Thumbnails.cancel();
    drag = null;
    parts.view.classList.remove('held');
    pointer = null;
    isScrubbing = false;
    showLabel();
  }

  function close() {
    if (!isOpen || isHeld) return;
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

  /** Everything about the looks that does not depend on the page. */
  function applySettings() {
    const { animation, transparency, theme } = Settings.values;
    const { classList, style } = parts.wrap;
    classList.toggle('blur', animation === 'blur');
    classList.toggle('glass', isGlass());
    classList.toggle('themed', theme !== 'none');
    classList.toggle('framed', isFramed());
    style.setProperty('--time', `${CONFIG.ANIMATION[animation]}ms`);
    style.setProperty('--opacity', String(1 - transparency / 100));
    style.setProperty('--rim', `${isFramed() ? CONFIG.FRAME_GAP : 0}px`);
    for (const [name, value] of Object.entries(Themes.variables())) style.setProperty(name, value);
  }

  /** Place the map beside the scrollbar. Needed on opening and after a resize. */
  function layout() {
    applySettings();
    const box = Scrollers.boxOf(scroller);
    const gap = gapAround();
    const top = Math.max(0, box.top) + gap, bottom = Math.min(innerHeight, box.top + box.height) - gap;
    const newBackground = Colors.backdrop(scroller);
    size.width = Math.round(Math.min(CONFIG.MAP_WIDTH * Settings.values.width / 100, box.width * CONFIG.MAX_MAP_SHARE));
    size.room = bottom - top;
    const scale = size.width / box.width;
    if (scale !== size.scale || newBackground !== background || look !== Settings.values.look) clearTiles();
    look = Settings.values.look;
    size.scale = scale;
    background = newBackground;

    const left = box.isBarOnLeft ? box.barLeft + box.bar + gap : box.barLeft - gap - size.width;
    const labelRoom = box.isBarOnLeft ? innerWidth - left - size.width : left;
    parts.wrap.classList.toggle('bar-on-left', box.isBarOnLeft);
    MapElement.pin(parts.host, { left: `${left}px`, top: `${top}px`, width: `${size.width}px`, height: `${size.room}px` });
    const rim = isFramed() ? CONFIG.FRAME_GAP : 0;
    Object.assign(side, { edge: box.isBarOnLeft ? left + size.width + rim : left - rim, isOnRight: box.isBarOnLeft, top, room: labelRoom });
    parts.wrap.style.setProperty('--background', background);
    parts.label.style.maxWidth = parts.count.style.maxWidth = `${Math.max(0, Math.min(CONFIG.LABEL_WIDTH, labelRoom - rim - 24))}px`;
    parts.panel.style.setProperty('--veil', Themes.veil(Colors.isDark(background)));
    measure();
  }

  /** Update what depends on the length of the content. */
  function measure() {
    size.viewHeight = scroller.clientHeight;
    size.contentHeight = scroller.scrollHeight;
    size.maxScroll = Math.max(1, size.contentHeight - size.viewHeight);
    size.mapHeight = size.contentHeight * size.scale;
    size.end = Settings.values.softEnd && Drawings.hasMore(Drawings.get(scroller)) ? CONFIG.SOFT_END : 0;
    size.shownHeight = Math.min(size.room, size.mapHeight + size.end);
    size.boxHeight = Math.max(CONFIG.MIN_VIEW_BOX, size.viewHeight * size.scale);
    parts.panel.style.height = `${size.shownHeight}px`;
    parts.panel.classList.toggle('short', size.mapHeight < size.room);
    parts.view.style.height = `${size.boxHeight}px`;
    parts.tail.style.top = `${size.mapHeight - CONFIG.FEED_FADE}px`;
    parts.more.style.top = `${size.mapHeight}px`;
    parts.more.classList.toggle('on', size.end > 0);
    parts.wrap.classList.toggle('soft', size.end > 0);
    parts.wrap.style.setProperty('--shown', `${size.shownHeight}px`);
    drawFrame();
  }

  let drawnFrame = '';
  function drawFrame() {
    const { frame } = Settings.values;
    const wanted = `${frame} ${size.width} ${size.shownHeight}`;
    if (frame === 'none' || wanted === drawnFrame) return;
    drawnFrame = wanted;
    Frames.draw(parts.frame, frame, size.width, size.shownHeight);
  }

  /**
   * Show the current scroll position. A map taller than the window slides, so that its top shows
   * at the top of the page and its bottom at the end. Only transforms change, which is cheap.
   */
  function render() {
    const progress = Math.min(1, Math.max(0, scroller.scrollTop / size.maxScroll));
    position.offset = (size.mapHeight + size.end - size.shownHeight) * progress;
    position.boxTop = (size.shownHeight - size.end - size.boxHeight) * progress;
    if (size.end) parts.wrap.style.setProperty('--past', `${Math.min(200, size.mapHeight + size.end - size.shownHeight - position.offset)}px`);
    parts.strip.style.transform = `translateY(${-position.offset}px)`;
    parts.view.style.transform = `translateY(${position.boxTop}px)`;
    paintTiles();
    paintMarks();
    showWayBack();
    showLabel();
  }

  let isFrameQueued = false;
  function onScroll() {
    if (isFrameQueued) return;
    isFrameQueued = true;
    requestAnimationFrame(() => {
      isFrameQueued = false;
      if (!isOpen) return;
      Drawings.noticeEnd();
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
    Finder.searchAgain();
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
    parts.tail.classList.toggle('on', Drawings.hasMore(drawing));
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
    Finder.searchAgain();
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

  // ------------------------------------------------------------------ matches and the way back

  /** @type {Found} */
  let found = { query: '', matches: [], isDone: true };
  /** @type {Match|null} The one that the search box is at. */
  let current = null;

  /** @param {Found} result */
  function showFound(result) {
    found = result;
    current = null;
    const { length } = found.matches;
    const number = length >= CONFIG.MAX_MATCHES ? `${length}+ matches` : length === 1 ? '1 match' : `${length} matches`;
    parts.count.classList.toggle('on', length > 0 && !isHeld);      // the search box has a count of its own
    if (length) parts.count.textContent = `${number} for “${found.query}”`;
    paintMarks();
  }

  /** A map that slides shows only part of the page, so a strip at its edge shows all matches at once. */
  const hasLane = () => found.matches.length > 0 && size.mapHeight + size.end > size.shownHeight;

  function paintMarks() {
    const { marks } = parts, ratio = Math.min(CONFIG.MAX_PIXEL_RATIO, devicePixelRatio || 1);
    marks.hidden = !found.matches.length;
    if (marks.hidden) return;
    marks.width = Math.round(size.width * ratio);         // also clears it
    marks.height = Math.round(size.shownHeight * ratio);
    marks.style.cssText = `width:${size.width}px;height:${size.shownHeight}px`;
    const ctx = marks.getContext('2d');
    ctx.scale(ratio, ratio);
    const middleOf = (/** @type {Match} */ { y, h }) => (y + h / 2) * size.scale - position.offset;
    const shown = found.matches.filter((m) => middleOf(m) > -4 && middleOf(m) < size.shownHeight + 4);
    if (Settings.values.marks === 'band' && found.matches.length <= CONFIG.BANDS_UP_TO) {
      ctx.globalAlpha = 0.35;
      let last = -Infinity;
      for (const match of shown) {
        const middle = middleOf(match);
        ctx.fillStyle = match === current ? CONFIG.CURRENT_MARK : CONFIG.MARK;
        if (Math.abs(middle - last) > 3 || match === current) ctx.fillRect(0, middle - 4, size.width, 8);   // one per line of text
        last = middle;
      }
      ctx.globalAlpha = 1;
    }
    const paintMark = (/** @type {Match} */ match) => {
      const { x, w, h } = match;
      const width = Math.max(7, w * size.scale), height = Math.max(4, h * size.scale);
      ctx.fillRect(Math.min(size.width - width, x * size.scale), middleOf(match) - height / 2, width, height);
    };
    ctx.fillStyle = CONFIG.MARK;
    for (const match of shown) paintMark(match);
    if (current) {
      ctx.fillStyle = CONFIG.CURRENT_MARK;
      paintMark(current);
    }
    if (!hasLane()) return;
    const left = laneLeft();
    ctx.fillStyle = background;
    ctx.fillRect(left, 0, CONFIG.MARK_LANE, size.shownHeight);
    ctx.fillStyle = 'rgba(128,128,128,.35)';
    ctx.fillRect(left, 0, CONFIG.MARK_LANE, size.shownHeight);
    ctx.fillStyle = CONFIG.MARK;
    const paintTick = (/** @type {Match} */ { y, h }) => ctx.fillRect(left, ((y + h / 2) / size.contentHeight) * size.shownHeight - 1.5, CONFIG.MARK_LANE, 3);
    found.matches.forEach(paintTick);
    if (!current) return;
    ctx.fillStyle = CONFIG.CURRENT_MARK;
    paintTick(current);
  }

  /** From the search box. @param {Match|null} match */
  function setCurrent(match) {
    current = match;
    if (isOpen) paintMarks();
  }

  /** Scroll a match into view, unless it is already well inside. @param {Match} match */
  function reveal({ y, h }) {
    const margin = Math.min(100, size.viewHeight / 5);
    if (y < scroller.scrollTop + margin || y + h > scroller.scrollTop + size.viewHeight - margin) scrollTo(y + h / 2 - size.viewHeight / 2);
  }

  const isBarOnLeft = () => parts.wrap.classList.contains('bar-on-left');
  /** The strip is on the side of the scrollbar. */
  const laneLeft = () => (isBarOnLeft() ? 0 : size.width - CONFIG.MARK_LANE);

  const isOnLane = (/** @type {number} */ x) => hasLane() && x >= laneLeft() && x <= laneLeft() + CONFIG.MARK_LANE;

  /** The page position that a point on the map stands for. @param {number} x @param {number} y */
  function pageYAt(x, y) {
    if (!isOnLane(x)) return (y + position.offset) / size.scale;
    // One pixel of the strip can be many screens of a long page, so go to the nearest match.
    const wanted = (y / size.shownHeight) * size.contentHeight;
    const nearest = found.matches.reduce((best, m) => (Math.abs(m.y - wanted) < Math.abs(best.y - wanted) ? m : best));
    return nearest.y + nearest.h / 2;
  }

  /** Place the button at the middle of what was on screen, or at the edge if that part is not in view. */
  function showWayBack() {
    const top = drag ? null : WayBack.get(scroller);
    parts.back.classList.toggle('on', top !== null);
    if (top === null) return;
    const y = (top + size.viewHeight / 2) * size.scale - position.offset;
    const inside = Math.min(size.shownHeight - 13, Math.max(13, y));
    parts.back.classList.toggle('at-edge', inside !== y);
    parts.back.style.transform = `translateY(${inside}px)`;
  }

  // Changes show at once, also in maps that are open in other windows.
  Settings.onChange(() => { if (isOpen) onResize(); });

  // ------------------------------------------------------------------ click, drag and wheel

  /** @type {{pointerY: number, boxTop: number, from: number}|null} from is the scroll position before. */
  let drag = null;
  const scrollTo = (/** @type {number} */ top) => scroller.scrollTo({ top, behavior: 'instant' });

  const pointOnMap = (/** @type {PointerEvent} */ e) => {
    const { left, top } = parts.panel.getBoundingClientRect();
    return { x: e.clientX - left, y: e.clientY - top };
  };
  const isOnWayBack = (/** @type {PointerEvent} */ e) => parts.back.contains(/** @type {Node} */ (e.target));

  /** @param {PointerEvent} e */
  function startDrag(e) {
    if (!isOpen || e.button !== 0) return;
    if (isOnWayBack(e)) {
      WayBack.go(scroller);
      render();
      return;
    }
    const from = scroller.scrollTop;
    const { x, y } = pointOnMap(e);
    const isOnBox = y >= position.boxTop && y <= position.boxTop + size.boxHeight && !isOnLane(x);
    if (!isOnBox) {
      scrollTo(pageYAt(x, y) - size.viewHeight / 2);   // centre what was clicked
      render();
    }
    drag = { pointerY: e.clientY, boxTop: position.boxTop, from };
    parts.panel.setPointerCapture(e.pointerId);
    parts.view.classList.add('held');
  }

  /** @param {PointerEvent} e */
  function onPointerMove(e) {
    pointer = { ...pointOnMap(e), isOnWayBack: isOnWayBack(e) };
    if (drag) moveDrag(e);
    else showLabel();
  }

  function onPointerLeave() {
    pointer = null;
    showLabel();
  }

  /** @param {PointerEvent} e */
  function moveDrag(e) {
    const travel = size.shownHeight - size.end - size.boxHeight;
    if (travel <= 0) return;
    scrollTo(((drag.boxTop + e.clientY - drag.pointerY) / travel) * size.maxScroll);
  }

  function endDrag() {
    if (!drag) return;
    const { from } = drag;
    drag = null;
    parts.view.classList.remove('held');
    WayBack.jumped(scroller, from);
    showWayBack();
  }

  /** The map is not inside the scroller, so the wheel has to be passed on. @param {WheelEvent} e */
  function forwardWheel(e) {
    if (e.ctrlKey || !isOpen) return;                       // Ctrl+wheel zooms the page
    e.preventDefault();
    const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? size.viewHeight : 1;
    scroller.scrollBy({ top: e.deltaY * unit, behavior: 'instant' });
  }

  // ------------------------------------------------------------------ section label

  /** Pointer position on the map, or null. @type {{x: number, y: number, isOnWayBack: boolean}|null} */
  let pointer = null;
  /** The page's own scrollbar is being dragged. */
  let isScrubbing = false;
  /** The scroll position before that. */
  let scrubbedFrom = 0;

  /** Name the section under the pointer or, while dragging, the one in the middle of the screen. */
  function showLabel() {
    const isMoving = drag !== null || isScrubbing;
    let text = '', y = 0;
    if (isOpen && !isMoving && pointer?.isOnWayBack && parts.back.classList.contains('on')) {
      y = pointer.y;
      text = 'Back to where you were';
    } else if (isOpen && (isMoving || pointer)) {
      y = isMoving ? position.boxTop + size.boxHeight / 2 : pointer.y;
      const pageY = isMoving ? (y + position.offset) / size.scale : pageYAt(pointer.x, y);
      text = Drawings.get(scroller)?.headingAt(pageY) || '';
    }
    parts.label.classList.toggle('on', text !== '');
    if (!text) return;
    parts.label.textContent = text;
    const top = isHeld ? 66 : found.matches.length ? 48 : 14;          // stay clear of the search box or the number of matches
    const inside = Math.min(size.room - 14, Math.max(top, y));
    parts.label.style.transform = `translateY(calc(${inside}px - 50%))`;
  }

  // ------------------------------------------------------------------ questions from triggers.js

  /** Let clicks fall through to the page. @param {boolean} on */
  const setClickThrough = (on) => { parts?.wrap.classList.toggle('click-through', on); };

  /** The page's own scrollbar is being dragged, or was let go. @param {boolean} on */
  function setScrubbing(on) {
    if (isScrubbing === on || !isOpen) return;
    isScrubbing = on;
    if (on) scrubbedFrom = scroller.scrollTop;
    else WayBack.jumped(scroller, scrubbedFrom);
    showWayBack();
    showLabel();
  }

  /** Whether a viewport point is over the map, or in the gap between the map and the scrollbar. */
  function covers(/** @type {number} */ x, /** @type {number} */ y) {
    if (!isOpen) return false;
    const rect = parts.panel.getBoundingClientRect();
    const gap = gapAround();
    return x >= rect.left - (isBarOnLeft() ? gap : 0) && x <= rect.right + (isBarOnLeft() ? 0 : gap) && y >= rect.top && y <= rect.bottom;
  }

  return {
    open, close, covers, setClickThrough, setScrubbing, setCurrent, reveal,
    beside: () => side,
    /** Keep the map open, whatever else happens. @param {boolean} on */
    hold: (on) => { isHeld = on; },
    scroller: () => (isOpen ? scroller : null),
    isOpen: () => isOpen,
    /** @param {Element} el */
    isShowing: (el) => isOpen && scroller === el,
    isDragging: () => drag !== null,
    /** @param {EventTarget} target */
    isMap: (target) => parts !== null && target === parts.host,
  };
})();
