# Changelog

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
