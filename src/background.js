/**
 * BACKGROUND WORKER: keeps the "off" badge on the toolbar icon in step with the switches.
 * Chrome stops and restarts this worker freely, so it must not keep state in variables.
 */
importScripts('shared/settings.js');

async function updateBadge() {
  const { enabled } = await Settings.load();
  await chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
  await chrome.action.setBadgeText({ text: enabled ? '' : 'off' });
}

chrome.runtime.onInstalled.addListener(async () => {
  await Settings.upgrade();
  await updateBadge();
});
chrome.runtime.onStartup.addListener(updateBadge);
Settings.onChange(updateBadge);

// From main.js: Scrollmap is off for the site in that tab. Chrome drops this when the tab moves on.
chrome.runtime.onMessage.addListener(({ isOffHere }, { tab }) => {
  if (tab) chrome.action.setBadgeText({ tabId: tab.id, text: isOffHere ? 'off' : null }).catch(() => {});
});
