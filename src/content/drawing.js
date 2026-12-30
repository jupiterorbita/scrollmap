/**
 * DRAWING: everything the map knows about one scroller's content.
 *
 * The content is cut into horizontal BANDS, each CONFIG.BAND_HEIGHT map pixels high. A band is the
 * unit of everything: reading, painting, updating, and remembering what an app has unloaded.
 *
 * Shapes use "content coordinates": page pixels measured from the top left of the scroller's
 * content, whatever the current scroll position. A shape is filed under every band it touches.
 */

/**
 * @typedef {object} Shape
 * @property {'box'|'outline'|'rule'|'line'|'word'|'picture'} kind
 *   box: filled rectangle · outline: border · rule: thin horizontal line ·
 *   line: one line of text, drawn as word-sized bars · word: heading word, drawn as letters ·
 *   picture: <img>, <video> or <canvas>
 * @property {number} x
 * @property {number} y
 * @property {number} w
 * @property {number} h
 * @property {string} [color]
 * @property {string} [color2]     box: end colour of a gradient.
 * @property {number} [radius]     Corner radius, in page pixels.
 * @property {number} [alpha]
 * @property {string} [text]
 * @property {number} [textWidth]  line: width before clipping.
 * @property {number} [size]       Font size, in page pixels.
 * @property {boolean} [bold]
 * @property {string} [font]
 * @property {any} [el]            picture: the element itself.
 * @property {string} [fit]        picture: its object-fit.
 * @property {Clip} [clip]
 */
/** @typedef {{left: number, top: number, right: number, bottom: number}} Clip */
/** @typedef {{from: number, to: number}} BandRange  First and last band, both included. */

/** One strip of the map. */
class Band {
  constructor() {
    /** @type {Shape[]} Back to front. */
    this.shapes = [];
    /** @type {{y: number, text: string}[]} Headings that start in this band. */
    this.headings = [];
    /** Has text or pictures, not just backgrounds. */
    this.hasContent = false;
    /** Was on screen when it was read, so if it is empty, it is really empty. */
    this.wasSeen = false;
    /** Part of a long stretch that the page has not loaded yet. Set by Drawing.merge(). */
    this.isUnknown = false;
  }
}

class Drawing {
  /** @param {number} scale  Map pixels per page pixel. @param {number} contentHeight  Page pixels. */
  constructor(scale, contentHeight) {
    this.scale = scale;
    /** @type {Band[]} Holes are bands that have not been read. */
    this.bands = [];
    this.resize(contentHeight);
    this.isComplete = false;      // read from top to bottom at least once
    this.readAt = 0;
    this.readHeight = 0;          // contentHeight at the last read
    this.address = '';            // the page address it was read from; see Drawings
    this.isEndless = false;       // the content grew when the reader came near its end
    this.announcesMore = false;   // the page says that it is a feed
    this.hasEnded = false;        // but nothing more came when the reader waited at the end
    this.unloads = false;         // the page removes content that is off-screen
    this.partialReads = 0;        // since the last full read
  }

  /** @param {number} contentHeight */
  resize(contentHeight) {
    this.contentHeight = contentHeight;
    this.bandCount = Math.max(1, Math.ceil((contentHeight * this.scale) / CONFIG.BAND_HEIGHT));
    if (this.bands.length > this.bandCount) this.bands.length = this.bandCount;
  }

  /** The band at a page position. @param {number} y */
  bandAt(y) {
    return Math.min(this.bandCount - 1, Math.max(0, Math.floor((y * this.scale) / CONFIG.BAND_HEIGHT)));
  }

  /** @param {number} top @param {number} bottom @returns {BandRange} */
  rangeOf(top, bottom) {
    return { from: this.bandAt(top), to: this.bandAt(bottom) };
  }

  /** @returns {BandRange} */
  get everything() {
    return { from: 0, to: this.bandCount - 1 };
  }

  /** Whether some of the page can only be learned by watching the reader scroll. */
  get isPatchy() {
    return this.unloads || this.bands.some((band) => band?.isUnknown);
  }

  /**
   * Take over newly read bands.
   *
   * Apps with long lists only keep what is near the screen in the page. So if an off-screen band
   * had content and now has none, the page unloaded it, and the map remembers the old one.
   * On screen there is no such doubt: what is empty there is empty.
   *
   * @param {Band[]} fresh
   * @param {BandRange} range     The bands that were read.
   * @param {BandRange} onScreen
   * @param {number} viewHeight  Page pixels.
   */
  merge(fresh, range, onScreen, viewHeight) {
    for (let i = range.from; i <= Math.min(range.to, this.bandCount - 1); i++) {
      const band = fresh[i] || new Band(), old = this.bands[i];
      const isOnScreen = i >= onScreen.from && i <= onScreen.to;
      if (old?.hasContent && !band.hasContent && !isOnScreen) {
        this.unloads = true;
        continue;
      }
      band.wasSeen = isOnScreen || (old?.wasSeen ?? false);
      this.bands[i] = band;
    }
    if (range.from === 0 && range.to >= this.bandCount - 1) this.isComplete = true;
    if (this.isComplete) this.markUnknown(viewHeight);
  }

  /** Empty stretches taller than the screen that nobody has looked at yet. @param {number} viewHeight */
  markUnknown(viewHeight) {
    const longRun = (viewHeight * this.scale) / CONFIG.BAND_HEIGHT;
    let start = 0;
    for (let i = 0; i <= this.bandCount; i++) {
      const band = this.bands[i];
      if (i < this.bandCount && !band?.hasContent && !band?.wasSeen) continue;
      for (let j = start; j < i; j++) (this.bands[j] ||= new Band()).isUnknown = i - start > longRun;
      if (band) band.isUnknown = false;
      start = i + 1;
    }
  }

  /** The heading of the section that a page position is in, or ''. @param {number} y */
  headingAt(y) {
    for (let i = this.bandAt(y); i >= 0; i--) {
      const heading = this.bands[i]?.headings.findLast((h) => h.y <= y);
      if (heading) return heading.text;
    }
    return '';
  }
}
