/**
 * MAIN: starts Scrollmap on a page, and follows the master switch.
 * Loaded last. The load order of all files is in manifest.json.
 */
(async () => {
  if (!(document.documentElement instanceof HTMLElement)) return;    // e.g. an SVG or XML file
  const apply = (/** @type {SettingValues} */ { enabled }) => (enabled ? Triggers.start() : Triggers.stop());
  Settings.onChange(apply);
  apply(await Settings.load());
})();
