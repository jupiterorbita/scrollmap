# Working on Scrollmap

Thanks for helping. Fork the repository, make a branch, and open a pull request against `main`.

Plain JavaScript, no build step and no runtime dependencies. Edit a file, click the reload arrow in `chrome://extensions`, refresh the page, done.

## How it works

```
triggers.js ──► minimap.js ◄──────────── drawings.js ◄── page-reader.js ◄── the page
when to show    the open map  Drawing    what to read,   turns content
                     │        (bands)    and when        into shapes
                     └──► painter.js ──► <canvas> tiles
```

1. **Triggers** notices the pointer on a scrollbar and tells **Minimap** to open.
2. **Minimap** asks **Drawings** to follow that scroller. **PageReader** walks the page and records simple shapes (boxes, lines of text, pictures) in a **Drawing**: first around the reader, then everywhere.
3. **Painter** paints the visible tiles onto small canvases. While scrolling, finished tiles only slide.
4. When the page changes, **Drawings** reads just the *bands* that changed, at most once per "Update the map" interval, and Minimap paints those again.

A **band** is a strip of the map 40 pixels high. If a band that is off-screen suddenly has no content, the app has unloaded it, and the old version is kept. That is how the map remembers long chats and lists.

**Finder** and **WayBack** work the same way, on the side: Minimap shows their results on top of the picture.

The reasoning behind the bands is in [docs/v2-plan.md](docs/v2-plan.md).

## Where things are

| File | Job |
|---|---|
| `src/shared/settings.js` | **The list of user settings.** Used by every other part |
| `src/popup/` | Settings popup, built from that list |
| `src/background.js` | The "off" badge on the toolbar icon |
| `src/content/config.js` | Fixed sizes and timings |
| `src/content/triggers.js` | Decides when to open and close |
| `src/content/minimap.js` | The open map: tiles, position, click and drag, section label |
| `src/content/drawings.js` | Keeps each drawing up to date: what to read, and when |
| `src/content/drawing.js` | The data: bands, shapes, headings, and the rule for remembering |
| `src/content/finder.js` | Finds the selected or typed text on the page |
| `src/content/find-box.js` | The search box for Ctrl+F, and the colours of its matches on the page |
| `src/content/way-back.js` | Remembers where the user was before a jump |
| `src/content/themes.js` | The colours of the themes |
| `src/content/frames.js` | The frames, drawn as SVG |
| `src/content/map-element.js` | Its HTML and CSS |
| `src/content/page-reader.js` | Page content to shapes |
| `src/content/painter.js` | Shapes to pixels |
| `src/content/walking.js` | What page-reader and finder share: going through a page, in slices |
| `src/content/thumbnails.js` | Shrinks images |
| `src/content/scrollers.js` | Finds scrollable areas and their scrollbars |
| `src/content/colors.js` | Colour helpers |
| `src/content/main.js` | Start-up |
| `tests/` | Browser tests and their pages |

Chrome does not support `import` in content scripts listed in the manifest. Instead, every file defines one global (`Settings`, `Minimap`, ...), visible only to this extension. **The order in `manifest.json` matters:** a file must come after those it uses while loading. New files have to be added there.

## Add a setting

1. Add an entry to `DEFINITIONS` in `src/shared/settings.js`, and its type to `SettingValues` above it. The popup shows it automatically.

   ```js
   {
     key: 'mapWidth',
     group: 'appearance',      // or 'behaviour', 'style'
     type: 'range',            // or 'toggle', 'select'
     default: 120,             // must match how things work today
     min: 80, max: 240, step: 10, unit: 'px',
     label: 'Map width',
   },
   ```

2. Use it: `Settings.values.mapWidth`. Most settings are read when the map opens, so changes apply from the next hover.
3. Add a test, and a row to the table in `README.md`.

## Add a kind of content

Record it in `Pass.visit()` in `page-reader.js`. If no existing `Shape` kind fits, add one to the `Shape` type in `drawing.js` and a function of the same name to `PAINTERS` in `painter.js`.

## Rules that keep it light

- **Do nothing until the first hover.** Only `triggers.js` runs all the time, at most once per frame.
- **Read as little as possible.** A small change must not cause a full read; `npm run speed` shows if it does.
- **PageReader and Finder only read.** Changing the page while reading it forces repeated layouts, which is slow.
- **Long work is sliced** with `scheduler.yield()`. Refreshes run at background priority.
- **Scrolling only changes transforms.** Do not repaint tiles on scroll.
- **Defaults do not change behaviour** for people who already use the extension.
- **No new permissions** without a strong reason. Users see a warning for each.

## Checks

```sh
npm install
npx playwright install chromium
npm run check     # types, from the JSDoc comments
npm test          # the real extension in a real browser
npm run speed     # cost on a huge, busy page; add a folder to compare another version
npm run pack      # a zip with only what Chrome needs
```

GitHub runs `check` and `test` on every pull request. Before you open one, run both yourself, try one normal page and one app with inner panels (such as Gmail), and add a line to `CHANGELOG.md`.
