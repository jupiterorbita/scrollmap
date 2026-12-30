/**
 * THEMES: the colours of everything around the picture of the page: the edge, the frame, the
 * "you are here" box, the labels, and a light tint. The picture itself keeps the page's colours.
 *
 * To add a theme, add it here and, under the same name, to the options in shared/settings.js.
 */
/**
 * @typedef {object} Theme
 * @property {string} light   The three steps of the gradient; frames look like metal through them.
 * @property {string} mid
 * @property {string} dark
 * @property {string} accent  The box, and the gems and lights of a frame. Needs 3:1 against white.
 * @property {string} ink     Behind white text, so it has to be dark.
 */
const Themes = (() => {
  /** @type {Record<string, Theme>} */
  const ALL = {
    none:  { light: '#c9ced6', mid: '#8b94a3', dark: '#4a5261', accent: CONFIG.ACCENT, ink: '#14213d' },
    slate: { light: '#c3cedb', mid: '#7f92a8', dark: '#3f4d60', accent: '#4f7fb5', ink: '#263241' },
    sand:  { light: '#f0dfbf', mid: '#c2a272', dark: '#6f5533', accent: '#b0792a', ink: '#4a3822' },
    dusk:  { light: '#d9b3cf', mid: '#8d7fc0', dark: '#3d3a6b', accent: '#8b6fd6', ink: '#2c2950' },
    moss:  { light: '#c9d9bd', mid: '#7a9f86', dark: '#2f4f43', accent: '#3a8d69', ink: '#213a31' },
    ember: { light: '#f0c29a', mid: '#c0704f', dark: '#5e2a28', accent: '#cf5b3c', ink: '#431f1e' },
    frost: { light: '#dff3f5', mid: '#86bccb', dark: '#2f5f78', accent: '#2891ad', ink: '#1d4153' },
  };

  /** The chosen theme as CSS variables. */
  function variables() {
    const { light, mid, dark, accent, ink } = ALL[Settings.values.theme];
    return { '--light': light, '--mid': mid, '--dark': dark, '--accent': accent, '--ink': ink };
  }

  /** What dims the map outside the box. @param {boolean} isDarkPage */
  function veil(isDarkPage) {
    if (Settings.values.theme === 'none') return isDarkPage ? 'rgba(0,0,0,.42)' : 'rgba(110,118,130,.24)';
    return isDarkPage
      ? 'color-mix(in oklab, color-mix(in oklab, var(--dark) 40%, black) 45%, transparent)'
      : 'color-mix(in oklab, color-mix(in oklab, var(--mid) 60%, #6e7682) 20%, transparent)';
  }

  return { variables, veil };
})();
