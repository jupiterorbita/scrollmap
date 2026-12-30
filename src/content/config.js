/**
 * CONFIG: fixed numbers used by the content scripts, all in one place.
 * Things the user can change belong in shared/settings.js instead.
 *
 * Units: "px" here means CSS pixels.
 */
const CONFIG = Object.freeze({
  // Size and position
  MAP_WIDTH: 120,             // px, at the setting of 100%
  MAX_MAP_SHARE: 0.24,        // the map never covers more than this share of a narrow panel
  EDGE_STRIP: 14,             // px at the edge that count as the scrollbar when it auto-hides (macOS)
  LABEL_WIDTH: 280,           // px; longest section label
  GLASS_GAP: 8,               // px around the map in the Glass look
  FRAME_WIDTH: 7,             // px
  FRAME_GAP: 10,              // px around a framed map; ornaments stick out of the frame a little
  MIN_VIEW_BOX: 8,            // px; smallest height of the blue "you are here" box

  // What deserves a map
  MIN_RATIO: 1.3,             // content must be this many times taller than its view
  MIN_PANEL: 200,             // px; ignore scrollable panels smaller than this, either way

  // Timing, in ms
  OPEN_DELAY: 70,             // ignores a pointer that is only passing over the scrollbar
  CLOSE_DELAY: 220,           // forgives a pointer that slips off the map for a moment
  PREVIEW: 2500,              // how long the map shows after a change in the popup
  SCROLL_LINGER: 900,         // "Show while scrolling": how long the map stays after the last scroll
  WHEEL_MEMORY: 300,          // a scroll this soon after a wheel event was caused by the wheel
  ANIMATION: { fade: 130, blur: 220, instant: 0 },   // length of each animation
  FULL_READ_EVERY: 12,        // partial updates before everything is read again, to be safe
  MAX_CHANGES: 300,           // more changed elements than this: read everything
  FORGET_AFTER: 30000,        // closed for this long: free the map's memory

  // Find on the map
  FIND_LENGTH: [2, 100],      // letters; shorter is everywhere, longer is a passage and not a search
  FIND_DELAY: 150,            // ms; a selection has to rest this long
  TYPING_DELAY: 80,           // ms; the same for the search box
  FIND_AGAIN_EVERY: 3000,     // ms, at most, while the page keeps changing
  MAX_MATCHES: 2000,
  FIND_BOX_WIDTH: 330,        // px
  MARK: '#ff9500',            // stands out on light and dark pages, and next to the blue box
  CURRENT_MARK: '#e11d63',    // the match that the search box is at
  BANDS_UP_TO: 40,            // matches; with more, bands would cover the whole map
  MARK_LANE: 6,               // px; strip with the matches of the whole page, on maps that slide

  // Way back
  STAY: 5000,                 // ms; jumps closer together than this count as one

  // Drawing
  BAND_HEIGHT: 40,            // px of map; the unit of reading and remembering (drawing.js)
  BANDS_PER_TILE: 10,         // one canvas per tile
  MAX_PIXEL_RATIO: 2,         // sharper than this is invisible at map size
  MAX_SHAPES: 150000,         // stop reading absurdly large pages here
  SLICE: 8,                   // ms of page reading before the page gets its turn
  HEADING_SIZE: 2.6,          // px on the map; text at least this tall is drawn as real letters
  THUMBNAILS_AT_ONCE: 3,

  ACCENT: '#2f7cf6',
  FEED_FADE: 48,              // px; fade at the end of an endless feed
  SOFT_END: 44,               // px; how far the soft end goes on below the content
  ENDED_AFTER: 4000,          // ms at the bottom of an endless page without anything new: that was all
  PLACEHOLDER: 'rgba(128,128,128,.25)',   // pictures not loaded yet, embedded frames
});
