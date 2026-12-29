/**
 * THUMBNAILS: shrinks page images to map size.
 *
 * The browser does the shrinking off the main thread. A few run at a time, and each result is
 * kept for as long as its <img> exists.
 */
const Thumbnails = (() => {
  /**
   * @typedef {object} Job
   * @property {HTMLImageElement} img
   * @property {string} src
   * @property {number} width
   * @property {number} height
   * @property {ImageBitmap|null} bitmap
   * @property {boolean} failed
   * @property {Set<() => void>} waiting  Called once the bitmap is ready.
   */
  /** @type {WeakMap<HTMLImageElement, Job>} */ const jobs = new WeakMap();
  /** @type {Job[]} */ const queue = [];
  let running = 0;

  /**
   * The image at map size, or null while it is being prepared.
   * @param {HTMLImageElement} img
   * @param {number} width @param {number} height   In canvas pixels.
   * @param {boolean} frozen         Keep the first picture even if the page swaps it (static maps).
   * @param {() => void} onReady
   */
  function get(img, width, height, frozen, onReady) {
    const src = img.currentSrc || img.src;
    const known = jobs.get(img);
    if (known && (known.src === src || (frozen && known.bitmap))) {
      if (!known.bitmap && !known.failed) known.waiting.add(onReady);
      return known.bitmap;
    }
    const job = {
      img, src, bitmap: null, failed: false, waiting: new Set([onReady]),
      width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)),
    };
    jobs.set(img, job);
    queue.push(job);
    runNext();
    return null;
  }

  async function runNext() {
    if (running >= CONFIG.THUMBNAILS_AT_ONCE || !queue.length) return;
    running++;
    const job = queue.shift();
    try {
      job.bitmap = await createImageBitmap(job.img, { resizeWidth: job.width, resizeHeight: job.height, resizeQuality: 'medium' });
      for (const onReady of job.waiting) onReady();
    } catch {
      job.failed = true;       // e.g. an SVG without a size: it keeps its grey placeholder
    }
    job.waiting.clear();
    running--;
    runNext();
  }

  /** Drop work that has not started. It is asked for again when the map is next painted. */
  function cancel() {
    for (const job of queue.splice(0)) jobs.delete(job.img);
  }

  return { get, cancel };
})();
