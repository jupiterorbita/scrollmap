/** COLORS: small helpers for the colour strings that getComputedStyle returns. */
const Colors = (() => {
  /** Fully transparent, so there is nothing to draw. @param {string} color */
  const isClear = (color) => !color || color === 'transparent' || /^rgba\(.*,\s*0\)$|\/\s*0\)$/.test(color);

  /** Fully opaque. @param {string} color */
  const isSolid = (color) => !isClear(color) && !/^rgba|\//.test(color);

  /** All colours in a CSS value, e.g. the stops of a gradient. @param {string} css @returns {string[]} */
  const listIn = (css) => css.match(/(?:rgba?|oklch|oklab|lab|lch|color|hsla?)\([^()]*\)/g) || [];

  // One pixel, painted and read back, so that any CSS colour format can be measured.
  const probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });

  /** @param {string} color */
  function isDark(color) {
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    return r * 0.3 + g * 0.59 + b * 0.11 < 110;
  }

  /** The colour behind a scroller's content: the nearest solid background around it. @param {Element} scroller */
  function backdrop(scroller) {
    const start = Scrollers.isPage(scroller) ? document.body : scroller;
    for (let el = start; el; el = Scrollers.parentOf(el)) {
      const color = getComputedStyle(el).backgroundColor;
      if (isSolid(color)) return color;
    }
    const darkPage = getComputedStyle(document.documentElement).colorScheme.includes('dark')
      && matchMedia('(prefers-color-scheme: dark)').matches;
    return darkPage ? '#121212' : '#fff';
  }

  return { isClear, isSolid, listIn, isDark, backdrop };
})();
