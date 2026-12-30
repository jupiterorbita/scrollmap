/**
 * SETTINGS: the single list of everything the user can change.
 *
 * This file is loaded in three places: every web page, the popup, and the background worker.
 * The popup builds its controls from DEFINITIONS, so a new setting needs no popup code.
 *
 * To add a setting:
 *   1. Add an entry to DEFINITIONS. Its `default` must keep today's behaviour.
 *   2. Read it where you need it with `Settings.values.yourKey`.
 */

/**
 * @typedef {object} SettingDefinition
 * @property {string} key       Name used in storage and in `Settings.values`.
 * @property {'toggle'|'range'|'select'} type
 * @property {boolean|number|string} default
 * @property {'behaviour'|'appearance'|'style'} [group]  The part of the popup it is in.
 * @property {string} label     Shown in the popup.
 * @property {string} [help]    One short line under the label.
 * @property {number} [min]     Range only.
 * @property {number} [max]     Range only.
 * @property {number} [step]    Range only.
 * @property {string} [unit]    Range only, e.g. '%'.
 * @property {{value: string, label: string, note?: string}[]} [options]
 *           Select only. `note` is shown while that option is chosen.
 */

/**
 * @typedef {object} SettingValues
 * @property {boolean} enabled
 * @property {number} transparency
 * @property {boolean} showOnScroll
 * @property {string} refresh
 * @property {string} look
 * @property {string} animation
 * @property {boolean} matchSelection
 * @property {boolean} findBox
 * @property {boolean} wayBack
 * @property {string} marks
 * @property {number} width
 * @property {string} theme
 * @property {string} frame
 * @property {boolean} softEnd
 * @property {string[]} offSites  Not in DEFINITIONS: a list, with a switch of its own in the popup.
 */

const Settings = (() => {
  /** @type {SettingDefinition[]} */
  const DEFINITIONS = [
    {
      // The master switch. The popup shows this one in its header.
      key: 'enabled',
      type: 'toggle',
      default: true,
      label: 'Scrollmap',
    },
    {
      key: 'transparency',
      group: 'appearance',
      type: 'range',
      default: 0,
      min: 0,
      max: 50,
      step: 5,
      unit: '%',
      label: 'Transparency',
      help: 'See the page through the map.',
    },
    {
      key: 'showOnScroll',
      group: 'behaviour',
      type: 'toggle',
      default: false,
      label: 'Show while scrolling',
      help: 'Also with the wheel or trackpad.',
    },
    {
      // Milliseconds between redraws while the page keeps changing, or 'static'.
      key: 'refresh',
      group: 'behaviour',
      type: 'select',
      default: '1000',
      label: 'Update the map',
      help: 'Slower updates are lighter on pages with moving content.',
      options: [
        { value: '1000', label: 'Every second' },
        { value: '2000', label: 'Every 2 seconds' },
        { value: '5000', label: 'Every 5 seconds' },
        {
          value: 'static',
          label: 'Never (static)',
          note: 'Drawn once per page. What loads later is only marked, until you reload.',
        },
      ],
    },
    {
      key: 'look',
      group: 'appearance',
      type: 'select',
      default: 'classic',
      label: 'Look',
      options: [
        { value: 'classic', label: 'Classic' },
        { value: 'glass', label: 'Glass', note: 'A floating, frosted panel. A little more work for older computers.' },
      ],
    },
    {
      // The lengths are in CONFIG.ANIMATION, under the same names.
      key: 'animation',
      group: 'appearance',
      type: 'select',
      default: 'fade',
      label: 'Animation',
      options: [
        { value: 'fade', label: 'Fade' },
        { value: 'blur', label: 'Blur in' },
        { value: 'instant', label: 'Instant' },
      ],
    },
    {
      key: 'matchSelection',
      group: 'behaviour',
      type: 'toggle',
      default: true,
      label: 'Mark selected words',
      help: 'Select a word to see it all over the map.',
    },
    {
      key: 'findBox',
      group: 'behaviour',
      type: 'toggle',
      default: false,
      label: 'Search with Ctrl+F',
      help: 'On the map too. Press twice for Chrome\'s own.',
    },
    {
      key: 'wayBack',
      group: 'behaviour',
      type: 'toggle',
      default: false,
      label: 'Mark where you were',
      help: 'After a jump, an arrow takes you back.',
    },
    {
      key: 'marks',
      group: 'appearance',
      type: 'select',
      default: 'words',
      label: 'Highlight',
      options: [
        { value: 'words', label: 'Words' },
        { value: 'band', label: 'Words and band' },
      ],
    },
    {
      key: 'width',
      group: 'appearance',
      type: 'range',
      default: 100,
      min: 80,
      max: 150,
      step: 5,
      unit: '%',
      label: 'Width',
      help: 'A wider map is also taller.',
    },
    {
      // The colours are in content/themes.js, under the same names.
      key: 'theme',
      group: 'style',
      type: 'select',
      default: 'none',
      label: 'Theme',
      options: [
        { value: 'none', label: 'None' },
        { value: 'slate', label: 'Slate' },
        { value: 'sand', label: 'Sand' },
        { value: 'dusk', label: 'Dusk' },
        { value: 'moss', label: 'Moss' },
        { value: 'ember', label: 'Ember' },
        { value: 'frost', label: 'Frost' },
      ],
    },
    {
      // The shapes are in content/frames.js, under the same names.
      key: 'frame',
      group: 'style',
      type: 'select',
      default: 'none',
      label: 'Frame',
      help: 'In the colours of the theme.',
      options: [
        { value: 'none', label: 'None' },
        { value: 'line', label: 'Fine line' },
        { value: 'relic', label: 'Relic' },
        { value: 'plate', label: 'Plate' },
      ],
    },
    {
      key: 'softEnd',
      group: 'style',
      type: 'toggle',
      default: false,
      label: 'Soft end',
      help: 'Endless pages fade out instead of being cut.',
    },
  ];

  const defaults = Object.fromEntries(DEFINITIONS.map((d) => [d.key, d.default]));

  /** Always holds valid values: the defaults until load() finishes, then the saved ones. */
  const values = /** @type {SettingValues} */ ({ ...defaults, offSites: [] });

  /** @type {((values: SettingValues) => void)[]} */
  const listeners = [];

  /**
   * Fall back to the default if storage holds something an older or newer version wrote.
   * @param {SettingDefinition} d
   * @param {unknown} value
   */
  function clean(d, value) {
    if (typeof value !== typeof d.default) return d.default;
    if (d.type === 'range') return Math.min(d.max, Math.max(d.min, Number(value)));
    if (d.type === 'select' && !d.options.some((o) => o.value === value)) return d.default;
    return value;
  }

  const cleanSites = (/** @type {unknown} */ list) => (Array.isArray(list) ? list.filter((site) => typeof site === 'string') : []);

  /** The site this page is on; empty for files on the computer. "www.example.com" is the same as "example.com". */
  const HERE = location.hostname.replace(/^www\./, '');
  const isOffFor = (/** @type {string} */ site) => values.offSites.includes(site);
  const isOnHere = () => values.enabled && !isOffFor(HERE);

  /** @param {string} site @param {boolean} isOff */
  const setOffFor = (site, isOff) => chrome.storage.local.set({ offSites: values.offSites.filter((s) => s !== site).concat(isOff ? site : []) });

  /** Read the saved values. Call once before using `values`. */
  async function load() {
    const saved = await chrome.storage.local.get({ ...defaults, offSites: [] });
    for (const d of DEFINITIONS) values[d.key] = clean(d, saved[d.key]);
    values.offSites = cleanSites(saved.offSites);
    return values;
  }

  /** Carry over what older versions saved. The background worker runs this after an update. */
  async function upgrade() {
    const { fade } = await chrome.storage.local.get('fade');      // 1.1: a toggle, now `animation`
    if (fade === false) await chrome.storage.local.set({ animation: 'instant' });
    await chrome.storage.local.remove('fade');
  }

  /** @param {string} key @param {boolean|number|string} value */
  const save = (key, value) => chrome.storage.local.set({ [key]: value });

  async function reset() {
    await chrome.storage.local.remove('offSites');
    await chrome.storage.local.set(defaults);
  }

  /**
   * Run a callback whenever a setting changes, in any tab or in the popup.
   * @param {(values: SettingValues) => void} callback
   */
  const onChange = (callback) => { listeners.push(callback); };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const d of DEFINITIONS) {
      if (d.key in changes) values[d.key] = clean(d, changes[d.key].newValue);
    }
    if (changes.offSites) values.offSites = cleanSites(changes.offSites.newValue);
    for (const callback of listeners) callback(values);
  });

  return { DEFINITIONS, values, load, save, reset, upgrade, onChange, HERE, isOffFor, isOnHere, setOffFor };
})();
