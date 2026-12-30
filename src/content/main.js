/**
 * MAIN: starts Scrollmap on a page, and follows the switches for everything and for this site.
 * Loaded last. The load order of all files is in manifest.json.
 */
(async () => {
  if (!(document.documentElement instanceof HTMLElement)) return;    // e.g. an SVG or XML file
  let wasOffHere = false;
  const apply = () => {
    if (Settings.isOnHere()) Triggers.start();
    else Triggers.stop();
    const isOffHere = Settings.isOffFor(Settings.HERE);
    if (isOffHere !== wasOffHere) chrome.runtime.sendMessage({ isOffHere }).catch(() => {});   // for the badge
    wasOffHere = isOffHere;
  };
  // The popup asks which site this is, or to show what a new look is like. Asking Chrome instead would take another permission.
  chrome.runtime.onMessage.addListener((message, sender, answer) => {
    if (message === 'site') answer(Settings.HERE);
    if (message === 'preview') Triggers.preview();
  });
  Settings.onChange(apply);
  await Settings.load();
  apply();
})();
