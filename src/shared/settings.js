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
      type: 'toggle',
      default: false,
      label: 'Show while scrolling',
      help: 'Also show the map when you use the mouse wheel or trackpad.',
    },
    {
      // Milliseconds between redraws while the page keeps changing, or 'static'.
      key: 'refresh',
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
          note: 'The map is drawn once per page. On pages that load more as you scroll, the new part is only marked, not drawn, until you reload the page.',
        },
      ],
    },
    {
      key: 'look',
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
      type: 'select',
      default: 'fade',
      label: 'Animation',
      options: [
        { value: 'fade', label: 'Fade' },
        { value: 'blur', label: 'Blur in' },
        { value: 'instant', label: 'Instant' },
      ],
    },
  ];

  const defaults = Object.fromEntries(DEFINITIONS.map((d) => [d.key, d.default]));

  /** Always holds valid values: the defaults until load() finishes, then the saved ones. */
  const values = /** @type {SettingValues} */ ({ ...defaults });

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

  /** Read the saved values. Call once before using `values`. */
  async function load() {
    const saved = await chrome.storage.local.get(defaults);
    for (const d of DEFINITIONS) values[d.key] = clean(d, saved[d.key]);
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

  const reset = () => chrome.storage.local.set(defaults);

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
    for (const callback of listeners) callback(values);
  });

  return { DEFINITIONS, values, load, save, reset, upgrade, onChange };
})();
