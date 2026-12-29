# Scrollmap 2: design and plan

**Goal:** a map that also works on pages that load or unload content, says where you would land, looks better if you want it to, and costs less.

**Constraints:** no dependencies, no new permissions, nothing read before the first hover, no automatic scrolling. Defaults keep the look and timing of 1.1.

## Decisions

| Topic | Chosen | Not chosen, and why |
|---|---|---|
| Content that apps remove off-screen | Remember what was read, per strip of the map | Scrolling the page to load everything: jumps, uses data, marks things as read |
| Never-seen areas | Soft diagonal pattern | Blank: looks like a fault |
| Endless feeds | Fade out the lower edge | Guessing a length |
| Updates | Read again only the strips that changed | Reading everything each time (1.1) |
| Opening | Visible part first, one slice per frame | Slices back to back: they crowd out frames, which caused a 0.1 s hitch |
| Section names | Always on, only while pointing at or dragging the map | A setting: one more thing to understand |

A Drawing is cut into **bands** of 40 map pixels. A band is the unit of remembering, updating and marking as unseen. The rule for remembering: *if a band that is off-screen had content and now has none, the app unloaded it, so keep the old one. If it is on-screen, it is really empty.*

## Tasks (each: failing test, code, all tests)

- [x] Bands, partial reads, visible part first — `drawing.js`, `page-reader.js`, `drawings.js`, `painter.js`
- [x] Memory, unseen pattern, endless fade — same files
- [x] Section names — `page-reader.js`, `minimap.js`, `map-element.js`
- [x] Look and Animation, moving the 1.1 `fade` setting over — `settings.js`, `map-element.js`
- [x] `npm run speed`, compared with 1.1

## Review focus

- A page that changes height in the middle: everything below must move on the map.
- Content really removed while on-screen must disappear from the map.
- A sticky header must survive a partial update.
- Settings saved by 1.1 (`fade: false`) must carry over as "Instant".
- Glass has a gap to the scrollbar; crossing it must not close the map, also with "Instant".
