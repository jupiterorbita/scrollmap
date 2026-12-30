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
  &nbsp;·&nbsp; <a href="CHANGELOG.md">What's new</a>
</p>

![Hovering over the scrollbar opens a small map of the page. Clicking it jumps there, an arrow leads back, and searching marks every match on the map.](media/demo.gif)

## Why

I kept scrolling through long pages without knowing which part I was in. Code editors solved this years ago with the minimap: a tiny picture of the whole file beside the scrollbar. I wanted that for websites, so here it is.

## Minimal by default

Install it and you are done. There is nothing to set up, no button on the page and no bar taking up space. Hover over the scrollbar and the map appears; move away and it is gone.

![The same page twice: with nothing on it, and with the map beside the scrollbar while the pointer is there](media/minimal.png)

Everything else is optional. Turn on what you like, and *Reset to defaults* brings you back to this.

## What it does

**Out of the box**

| | |
|---|---|
| ![The map beside a long article](media/map.png) | ![A label naming the section under the pointer](media/section-names.png) |
| **See the whole page.** Text, headings, pictures and colours, with a box around the part you are looking at. | **Know where you will land.** Point at the map to see the section, then click or drag to go there. |
| ![Orange marks on the map at every place where the selected word occurs](media/find.png) | ![A notes app with a map inside its own scrolling panel](media/apps.png) |
| **Select a word, see it everywhere.** The map marks every other place it occurs. | **Works inside apps.** Panels that scroll on their own get a map too, and so do dialogs. |

It also **remembers**: some pages remove content when you scroll past it. The map keeps what you have seen, and marks what has not loaded yet.

**If you turn it on**

| | |
|---|---|
| ![The search box beside the map, with every match marked on both](media/search.png) | ![An arrow on the map, labelled Back to where you were](media/way-back.png) |
| **Search with Ctrl+F.** Every match shows on the map and on the page as you type. | **Way back.** After a jump, an arrow marks where you were. Click it to return. |
| ![The Glass look](media/glass.png) | ![The three groups of settings](media/settings.png) |
| **Glass.** A floating, frosted map. Or make the classic one see-through. | **Your choice.** Or switch it off for just the site you are on. |

![Six maps up close, each with another theme or frame](media/styles.png)

**Themes and frames.** Six quiet colour themes, and three frames from a thin line to fantasy metal and sci-fi armour. You can also make the map wider or narrower, and let endless pages fade out softly.

**And it stays light.** No libraries. It draws nothing until you first use it, then only redraws what changed.

## Install

1. **[Download scrollmap.zip](https://github.com/jupiterorbita/scrollmap/releases/latest/download/scrollmap.zip)** and unzip it somewhere you will keep it. Chrome runs it from that folder.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder, the one with `manifest.json` in it.
4. Refresh any tabs you already had open. Then hover over the scrollbar of a long page.

Needs Chrome 129 or newer. Other Chromium browsers may work, but have not been tested.

**Why are there two zip files?** Each [release](https://github.com/jupiterorbita/scrollmap/releases) has two, and since 3.1.0 they are identical, so download whichever you like:

- `scrollmap.zip` always has the same name, so the download link on this page always gets the latest version.
- The one with a number, such as `scrollmap-3.1.0.zip`, is for you if you keep several versions and want to tell them apart.

**To update:** download the new zip, replace the files in the same folder, and click the reload arrow on the Scrollmap card in `chrome://extensions`.

## Settings

Click the Scrollmap icon in the toolbar. (Not there? Click the puzzle piece, then the pin next to Scrollmap.)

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
| Width | 100% | From 80% to 150%. The whole map scales, so wider is also taller |
| Highlight | Words | *Words and band* adds a soft band across the map at every match |
| Theme | None | Slate, Sand, Dusk, Moss, Ember or Frost |
| Frame | None | *Fine line*, *Relic* or *Plate*, in the colours of the theme. With Glass, the frame replaces its edge |
| Soft end | off | Endless pages fade out instead of being cut. Most pages only show that they are endless once they have loaded more |

### Keys in the search box

For *Search with Ctrl+F*. On a Mac, use Cmd instead of Ctrl.

| Key | |
|---|---|
| Ctrl+F | Open the search box. In the box: close it and open Chrome's own search |
| Enter, Shift+Enter | Next match, previous match |
| Esc | Close the box and leave the match selected |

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
- Found a site where the map looks wrong? [Tell me about it](https://github.com/jupiterorbita/scrollmap/issues/new/choose).

| Folder | What is in it |
|---|---|
| `src/`, `icons/`, `manifest.json` | The extension. This is all Chrome needs |
| `tests/` | Browser tests |
| `docs/` | Design notes |
| `media/` | Video, screenshots, logo and share images |

## Licence

[MIT](LICENSE). Use it, change it, share it.
