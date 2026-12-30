/**
 * DRAWINGS: keeps one Drawing per scroller, and keeps it up to date.
 *
 * While the map is open it "follows" the scroller: it reads the page when needed, notes what
 * changes, and reads only the changed bands again, at most once per "Update the map" interval.
 * The map itself (minimap.js) only shows the result, and is told when to repaint.
 */
const Drawings = (() => {
  /** @type {WeakMap<Element, Drawing>} */
  const store = new WeakMap();

  /** @type {{scroller: Element, scale: number, onUpdate: (range: BandRange) => void}|null} */
  let following = null;
  /** @type {TaskController|null} The read in progress, if any. */
  let reading = null;
  let refreshTimer = 0;

  /** What has changed since the last read. */
  const changes = { hasAny: false, isAll: false, elements: /** @type {Set<Element>} */ (new Set()) };

  const isStatic = () => Settings.values.refresh === 'static';

  /**
   * Identifies the page, so that apps which change page without loading get a new map.
   * Ordinary #anchors are left out; "#/route" addresses are real pages.
   */
  const address = () => (/^#[/!]/.test(location.hash) ? location.href : location.href.split('#')[0]);

  /** The drawing of a scroller, unless it was made for another map size or another page. @param {Element} scroller @param {number} scale */
  function usable(scroller, scale) {
    const drawing = store.get(scroller);
    return drawing && drawing.scale === scale && drawing.address === address() ? drawing : null;
  }

  // ------------------------------------------------------------------ following

  /**
   * Keep a scroller's drawing up to date until stop() is called.
   * @param {Element} scroller
   * @param {number} scale  Map pixels per page pixel.
   * @param {(range: BandRange) => void} onUpdate  Called with the bands to paint again.
   */
  function follow(scroller, scale, onUpdate) {
    stop();
    following = { scroller, scale, onUpdate };
    if (!isStatic()) watch(scroller);
    const drawing = usable(scroller, scale);
    if (!drawing?.isComplete) readAll();
    else if (!isStatic()) {
      // Nobody watched since it was last read, so anything may have changed.
      changes.hasAny = changes.isAll = true;
      if (performance.now() - drawing.readAt >= Number(Settings.values.refresh)) readChanges();
      else readSoon();
    }
  }

  function stop() {
    following = null;
    observer.disconnect();
    clearTimeout(refreshTimer);
    refreshTimer = 0;
    clearTimeout(endTimer);
    endTimer = 0;
    reading?.abort();
    reading = null;
    clearChanges();
  }

  /** Free memory, unless reading the page again could not bring the same drawing back. @param {Element} scroller */
  function forget(scroller) {
    if (!isStatic() && !store.get(scroller)?.isPatchy) store.delete(scroller);
  }

  // ------------------------------------------------------------------ endless pages

  /** Pages can say that they load more by themselves. The feed has to be what the page ends with. @param {Element} scroller */
  function announcesMore(scroller) {
    const feed = [...scroller.querySelectorAll('[role="feed"]')].at(-1);
    if (!feed) return false;
    const end = feed.getBoundingClientRect().bottom + Scrollers.contentOrigin(scroller).y;
    return end > scroller.scrollHeight - scroller.clientHeight;
  }

  /** Whether there is probably more to come than the page has loaded. @param {Drawing} [drawing] */
  const hasMore = (drawing) => Boolean(drawing) && !drawing.hasEnded && (drawing.isEndless || (Settings.values.softEnd && drawing.announcesMore));

  let endTimer = 0;
  /** Call when the reader scrolls. Who waits at the end of an endless page and gets nothing has seen it all. */
  function noticeEnd() {
    clearTimeout(endTimer);
    endTimer = 0;
    if (!following) return;
    const { scroller, onUpdate } = following, drawing = store.get(scroller);
    const height = scroller.scrollHeight;
    if (!hasMore(drawing) || scroller.scrollTop + scroller.clientHeight < height - 5) return;
    endTimer = setTimeout(() => {
      if (scroller.scrollHeight !== height) return;
      drawing.hasEnded = true;
      onUpdate({ from: 0, to: -1 });           // nothing to paint again, only the end
    }, CONFIG.ENDED_AFTER);
  }

  // ------------------------------------------------------------------ noticing changes

  // Only attributes that usually change the look are watched.
  const observer = new MutationObserver(onMutations);
  function watch(/** @type {Element} */ scroller) {
    observer.observe(Scrollers.isPage(scroller) ? document.body : scroller, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open', 'src'],
    });
  }

  /** @param {MutationRecord[]} records */
  function onMutations(records) {
    for (const { type, target, addedNodes, previousSibling, nextSibling } of records) {
      if (changes.isAll) break;
      if (type !== 'childList') {
        noteChange(target);
        continue;
      }
      // The parent may be the whole page, so go by what was added, or by what is next to a gap.
      for (const node of addedNodes) noteChange(node);
      if (addedNodes.length) continue;
      if (previousSibling || nextSibling) {
        noteChange(previousSibling);
        noteChange(nextSibling);
      } else {
        noteChange(target);
      }
    }
    readSoon();
  }

  /** @param {Node|null} node */
  function noteChange(node) {
    let el = node instanceof Element ? node : node?.parentElement;
    // The map itself may be the last thing in a dialog. What is next to it is meant.
    if (el && Minimap.isMap(el)) el = el.previousElementSibling || el.parentElement;
    if (!el || changes.isAll) return;
    changes.hasAny = true;
    changes.elements.add(el);
    if (changes.elements.size > CONFIG.MAX_CHANGES) changes.isAll = true;
  }

  /** For changes that are not mutations, such as a picture that finished loading. @param {Element} el */
  function changed(el) {
    if (!following || isStatic()) return;
    noteChange(el);
    readSoon();
  }

  function clearChanges() {
    changes.hasAny = changes.isAll = false;
    changes.elements.clear();
  }

  /** The bands that the noted changes touch. @param {Drawing} drawing  Already at the new height. @returns {BandRange} */
  function changedRange(drawing) {
    const { scroller } = following;
    if (changes.isAll || drawing.partialReads >= CONFIG.FULL_READ_EVERY) return drawing.everything;

    const origin = Scrollers.contentOrigin(scroller);
    let top = Infinity, bottom = -Infinity;
    for (let el of changes.elements) {
      if (!el.isConnected) continue;
      // Hidden now, so it has no position. It used to be next to its neighbour, or in its parent.
      while (!el.getClientRects().length && el.parentElement) el = el.previousElementSibling || el.parentElement;
      const rect = el.getBoundingClientRect();
      top = Math.min(top, rect.top + origin.y);
      bottom = Math.max(bottom, rect.bottom + origin.y);
    }
    if (drawing.contentHeight !== drawing.readHeight) bottom = drawing.contentHeight;   // everything below has moved
    return top > bottom ? drawing.everything : drawing.rangeOf(top, bottom);
  }

  // ------------------------------------------------------------------ reading

  /**
   * Read what changed once the interval is over. Changes within one interval share a read, and
   * the interval only starts when the last read is done, so a huge page is never read non-stop.
   */
  function readSoon() {
    if (!following || isStatic() || refreshTimer || reading || !changes.hasAny) return;
    refreshTimer = setTimeout(() => { refreshTimer = 0; readChanges(); }, Number(Settings.values.refresh));
  }

  async function readChanges() {
    const { scroller, scale } = following;
    const drawing = usable(scroller, scale);
    if (!drawing?.isComplete) return readAll();
    const { scrollTop, clientHeight, scrollHeight } = scroller;
    const hasGrown = scrollHeight > drawing.readHeight + clientHeight / 2;
    if (hasGrown && scrollTop + 2 * clientHeight > drawing.readHeight) drawing.isEndless = true;
    if (hasGrown) drawing.hasEnded = false;
    drawing.resize(scrollHeight);
    const range = changedRange(drawing);
    clearChanges();
    drawing.partialReads++;
    await readInto(drawing, range, 'background');
  }

  /** A new drawing: first the part around the reader, so that there is something to see, then the rest. */
  async function readAll() {
    const { scroller, scale } = following;
    const drawing = new Drawing(scale, scroller.scrollHeight);
    drawing.address = address();
    drawing.announcesMore = announcesMore(scroller);
    store.set(scroller, drawing);
    clearChanges();
    following.onUpdate(drawing.everything);          // clears the old map
    const middle = scroller.scrollTop + scroller.clientHeight / 2;
    const nearby = scroller.clientHeight * 4;
    const isDone = await readInto(drawing, drawing.rangeOf(middle - nearby, middle + nearby), 'user-visible');
    if (isDone) await readInto(drawing, drawing.everything, 'user-visible');
  }

  /**
   * @param {Drawing} drawing @param {BandRange} range @param {TaskPriority} priority
   * @returns {Promise<boolean>} false if it was stopped
   */
  async function readInto(drawing, range, priority) {
    const { scroller, onUpdate } = following;
    const task = reading = new TaskController({ priority });
    /** @type {Band[]} */ let bands;
    try {
      bands = await PageReader.read(scroller, drawing, range, { signal: task.signal });
    } catch (error) {
      if (error.name === 'AbortError') return false;     // the map closed
      throw error;
    }
    if (reading !== task) return false;
    reading = null;
    mergeInto(drawing, scroller, bands, range);
    onUpdate(range);
    readSoon();                                          // for changes made in the meantime
    return true;
  }

  /** @param {Drawing} drawing @param {Element} scroller @param {Band[]} bands @param {BandRange} range */
  function mergeInto(drawing, scroller, bands, range) {
    const onScreen = drawing.rangeOf(scroller.scrollTop, scroller.scrollTop + scroller.clientHeight);
    drawing.merge(bands, range, onScreen, scroller.clientHeight);
    if (range.from === 0 && range.to >= drawing.bandCount - 1) drawing.partialReads = 0;
    drawing.readHeight = drawing.contentHeight;
    drawing.readAt = performance.now();
    if (drawing.isPatchy) document.addEventListener('scrollend', onScrollEnd, true);
  }

  // ------------------------------------------------------------------ learning while closed

  /**
   * On pages that unload content, the map can only know what was on screen at some point. So once
   * the map has been used on such a page, every stop of the reader is noted, also while it is
   * closed. Ordinary pages never get this listener.
   * @param {Event} e
   */
  async function onScrollEnd(e) {
    if (following || !Settings.isOnHere() || isStatic()) return;
    const scroller = e.target === document ? Scrollers.page() : /** @type {Element} */ (e.target);
    const drawing = store.get(scroller);
    if (!drawing?.isPatchy || drawing.address !== address()) return;
    drawing.resize(scroller.scrollHeight);
    const range = drawing.rangeOf(scroller.scrollTop, scroller.scrollTop + scroller.clientHeight);
    const { signal } = new TaskController({ priority: 'background' });
    const bands = await PageReader.read(scroller, drawing, range, { signal });
    if (!following) mergeInto(drawing, scroller, bands, range);
  }

  return { get: (/** @type {Element} */ scroller) => store.get(scroller), address, follow, stop, changed, forget, hasMore, noticeEnd };
})();
