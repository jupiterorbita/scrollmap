# Changelog

## 3.2.0 (2026-12-30)

All of this is off until you turn it on. Without it, the map looks exactly as in 3.1.

- **Themes:** Slate, Sand, Dusk, Moss, Ember and Frost colour the edge of the map, the box, the labels and a light tint.
- **Frames:** Fine line, Relic (old metal with small gems) and Plate (armour with small lights), in the colours of the theme.
- **Soft end:** on pages that keep loading more, the map fades out below the last part instead of being cut. If nothing more comes, the clean end returns.
- **Width:** from 80% to 150%. The whole map scales, so a wider map is also taller.
- When you change the looks in the popup, the page shows its map for a moment, so you see what you are choosing.
- Every setting now also changes a map that is already open.

## 3.1.0 (2026-12-30)

- **Search with Ctrl+F** (Cmd+F on a Mac). A new setting, off by default. It opens a search box beside the map, and every match shows on the map and on the page as you type. Enter and Shift+Enter go from match to match, Esc closes the box, and pressing Ctrl+F again opens Chrome's own search. Sites with a search of their own keep it.
- **Highlight** is a new setting: mark just the words, as before, or add a soft band across the map.
- Marking selected words can be switched off.
- **Changed:** the arrow back to where you were is now off by default. Turn on "Mark where you were" to use it.
- The settings are in two groups, Behaviour and Appearance.

This is the first public release since 2.0.0, so it also brings everything in 3.0.0 and 2.1.0 below.

## 3.0.0 (2026-12-30)

- **Find on the map.** Select a word or phrase on the page, then open the map: every place it occurs is marked in orange, with the number of matches. On pages too long for the map, a strip along its edge shows the matches of the whole page. Click a mark to go there.
- **The way back.** After you jump with the map or the scrollbar, an arrow on the map marks where you were. Click it to return. Several quick jumps in a row count as one.
- **Off for one site.** A switch in the popup hides Scrollmap on the site you are on.
- Text inside closed "Details" folds is no longer drawn on the map.

## 2.1.0 (2026-12-30)

- The map works inside dialogs: clicking it used to do nothing.
- Clicking the map of a popover (menus, side panels) no longer closes the popover.
- Right-to-left panels, as in Arabic and Hebrew: the map now opens at their scrollbar, which is on the left.
- The settings popup no longer needs scrollbars when all its notes are open.
- For contributors: GitHub runs the type check and the browser tests on every pull request.

## 2.0.0 (2026-12-25)

- Pages that load and unload content: the map remembers what you have seen, marks what has not loaded, and fades out at the end of endless feeds.
- A label names the section under the pointer, or the one you are dragging to.
- New settings: Look (Classic, Glass) and Animation (Fade, Blur in, Instant). Animation replaces the fade switch; your choice carries over.
- Much lighter: only the changed part of a page is read again. On a huge, constantly changing page this went from 47% to 5% of the main thread.
- No more hitch when the map opens on a huge page.

## 1.1.0 (2026-12-22)

- New settings popup: transparency, show while scrolling, update speed (including static), fade on or off. The toolbar icon now opens it; the on/off switch is at its top.
- Refreshing the map no longer slows down pages with moving content. It uses only time the page leaves over, and a refresh never starts before the last one is done.
- Code split into documented modules, with type checks and browser tests.

## 1.0.0 (2026-12-22)

- First version.
