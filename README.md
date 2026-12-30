<p align="center"><img src="icons/icon-128.png" width="88" alt=""></p>
<h1 align="center">Scrollmap</h1>
<p align="center">
  A minimap for any web page, next to your scrollbar.<br>
  Free, open source, and nothing leaves your browser.
</p>
<p align="center">
  <a href="https://github.com/jupiterorbita/scrollmap/releases/latest/download/scrollmap.zip"><b>⬇ Download for Chrome</b></a>
  &nbsp;·&nbsp; <a href="#install">How to install</a>
  &nbsp;·&nbsp; <a href="https://github.com/jupiterorbita/scrollmap/releases">All releases</a>
  &nbsp;·&nbsp; <a href="media/demo.mp4">Watch the video</a>
</p>

![Hovering over the scrollbar opens a small map of the page. Pointing at it names a section, and clicking jumps there.](media/demo.gif)

## Why

I kept scrolling through long pages without knowing which part I was in. Code editors solved this years ago with the minimap: a tiny picture of the whole file beside the scrollbar. I wanted that for websites, so here it is.

It only shows up when you hover over the scrollbar, and goes away when you leave.

## What it does

- **Shows the whole page.** Text, headings, pictures and colours, with a box around the part you are looking at.
- **Takes you there.** Click or drag the map to jump. A label names the section you would land on.
- **Finds things.** Select a word on the page, and the map marks every other place it occurs.
- **Searches, if you like.** Turn on *Search with Ctrl+F*, and the map shows where every match is while you type.
- **Brings you back, if you like.** After a jump, an arrow marks where you were. Click it to return.
- **Works inside apps.** Panels that scroll on their own get a map too, not just whole pages.
- **Remembers.** Some pages remove content when you scroll past it. The map keeps what you have seen, and marks what has not loaded yet.
- **Stays light.** No libraries. It draws nothing until you first use it, then only redraws what changed.

| | |
|---|---|
| ![The map beside a long article](media/map.png) | ![A label naming the section under the pointer](media/section-names.png) |
| ![Orange marks on the map at every place where the selected word occurs, and an arrow where the reader was](media/find.png) | ![The map inside a notes app with its own scrolling panel](media/apps.png) |
| ![The search box beside the map, with every match marked on both](media/search.png) | ![The Glass look](media/glass.png) |

## Install

1. **[Download scrollmap.zip](https://github.com/jupiterorbita/scrollmap/releases/latest/download/scrollmap.zip)** and unzip it somewhere you will keep it. Chrome runs it from that folder.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder, the one with `manifest.json` in it.
4. Refresh any tabs you already had open. Then hover over the scrollbar of a long page.

Needs Chrome 129 or newer. Other Chromium browsers may work, but have not been tested.

**To update:** download the new zip, replace the files in the same folder, and click the reload arrow on the Scrollmap card in `chrome://extensions`.

## Settings

Click the Scrollmap icon in the toolbar.

<img src="media/settings.png" width="640" alt="The settings popup next to a see-through map">

| Setting | Default | What it does |
|---|---|---|
| Scrollmap | on | Turns everything on or off |
| Show on *this site* | on | Turn it off to hide the map on the site you are on |
| Transparency | 0% | Up to 50%, to see the page through the map |
| Show while scrolling | off | Also shows the map when you use the wheel or trackpad |
| Update the map | every second | Slower updates are lighter on pages with moving content. *Static* draws the map once per page, so content that loads later is not drawn until you reload |
| Mark selected words | on | Select a word, and the map marks every place it occurs |
| Search with Ctrl+F | off | Opens Scrollmap's search box (Cmd+F on a Mac). Press it twice for Chrome's own search |
| Mark where you were | off | After a jump, an arrow on the map takes you back |
| Look | Classic | *Glass* is a floating, frosted panel |
| Animation | Fade | *Blur in*, or *Instant* for none |
| Highlight | Words | *Words and band* adds a soft band across the map at every match |

## Privacy

Scrollmap has no servers, no analytics and no accounts, and makes no network requests of its own. Chrome will say it can "read and change all your data on all websites". It needs that to draw a map of whatever page you are on. The drawing stays in memory and is gone when you leave the page. More in [PRIVACY.md](PRIVACY.md).

## Known limits

- No map for scrollbars inside embedded frames, on Chrome's own pages, or in the Chrome Web Store.
- It cannot map what a page has not loaded. Those parts stay marked as unknown, and an endless feed fades out at its end.
- Finding only covers what the page has loaded, up to 2,000 matches. Text in form fields and embedded frames is not searched, and in apps with several panels, only the one that the map shows.
- Apps that draw their own text on a canvas, such as Google Docs, may show a blank map.

## Contributing

Forks, pull requests and ideas are welcome. It is plain JavaScript with no build step: clone it, load the folder in Chrome, edit, reload.

- [CONTRIBUTING.md](CONTRIBUTING.md) explains how it works and how to add a setting.
- Found a site where the map looks wrong? [Open an issue](https://github.com/jupiterorbita/scrollmap/issues) with the address and a screenshot.

| Folder | What is in it |
|---|---|
| `src/`, `icons/`, `manifest.json` | The extension. This is all Chrome needs |
| `tests/` | Browser tests |
| `docs/` | Design notes |
| `media/` | Video, screenshots, logo and share images |

## Licence

[MIT](LICENSE). Use it, change it, share it.
