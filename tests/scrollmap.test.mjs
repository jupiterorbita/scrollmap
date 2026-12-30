/**
 * Tests of the real extension in a real browser. Run with: npm test
 *
 * The map lives in a closed shadow root, so tests look at it the way a user does: whether it
 * is there (`isShown`) and what it looks like (`picture`).
 */
import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { PAGES } from './pages.mjs';

const EXTENSION = path.resolve(import.meta.dirname, '..');
const BAR = 1393, MAP = 1330, CONTENT = 600;     // x positions in a 1400px window

let server, origin, context, worker, page, session;
/** Where the extension's own scripts run in the page; null until they are there. */
let extensionWorld = null;
const errors = [];

before(async () => {
  server = http.createServer((request, response) => {
    const body = PAGES[new URL(request.url, 'http://x').pathname];
    response.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(body);
  });
  await new Promise((done) => { server.listen(0, done); });
  origin = `http://localhost:${server.address().port}`;
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    viewport: { width: 1400, height: 900 },
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
  });
  worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  session = await context.newCDPSession(page);
  session.on('Runtime.executionContextsCleared', () => { extensionWorld = null; });
  session.on('Runtime.executionContextCreated', ({ context: world }) => { if (world.origin.startsWith('chrome-extension:')) extensionWorld = world.id; });
  // 'pageerror' leaves out errors in the extension's own scripts.
  session.on('Runtime.exceptionThrown', ({ exceptionDetails: e }) => errors.push(e.exception?.description || e.text));
  await session.send('Runtime.enable');
});
after(async () => {
  await context?.close();
  server?.close();
  assert.deepEqual(errors, [], 'no errors on any page');
});
beforeEach(async () => {
  await page.mouse.move(CONTENT, 450);
  await worker.evaluate(() => chrome.storage.local.clear());
});

afterEach(() => page.mouse.up());      // a failed drag must not fail every test after it

const wait = (ms) => page.waitForTimeout(ms);
const set = (values) => worker.evaluate((v) => chrome.storage.local.set(v), values);
/**
 * Chrome may start the extension a while after the page has loaded, and tests move the mouse only
 * once. main.js asks for the settings before this does, so it has its answer, and listens, first.
 */
const extensionStarts = async () => {
  for (let i = 0; i < 100; i++, await wait(50)) {
    if (!extensionWorld) continue;
    const { result } = await session.send('Runtime.evaluate', {
      contextId: extensionWorld, awaitPromise: true, returnByValue: true,
      expression: "typeof Triggers === 'object' && Settings.load().then(() => true)",
    });
    if (result.value === true) return;
  }
  throw new Error('Scrollmap did not start on this page');
};
const visit = async (address) => { await page.goto(origin + address); await extensionStarts(); await wait(250); };
const isShown = () => page.evaluate(() => Boolean(document.querySelector('scroll-map:popover-open')));
const scrollTop = (selector) => page.evaluate((s) => Math.round((s ? document.querySelector(s) : document.scrollingElement).scrollTop), selector);
const picture = async () => (await page.screenshot({ clip: { x: 1266, y: 0, width: 118, height: 60 } })).toString('base64');
/** The rows of the map that have pixels of some kind, as [y, count] pairs. */
const rows = async (kind, y, height) => {
  const png = (await page.screenshot({ clip: { x: 1266, y, width: 118, height } })).toString('base64');
  return worker.evaluate(async ([data, kind]) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data: p } = ctx.getImageData(0, 0, image.width, image.height);
    const is = {
      dark: (r, g, b) => r + g + b < 420,
      mark: (r, g, b) => r > 220 && g > 90 && g < 185 && b < 70,       // the orange of a match
    }[kind];
    const found = [];
    for (let row = 0; row < image.height; row++) {
      let count = 0;
      for (let i = row * image.width * 4, end = i + image.width * 4; i < end; i += 4) if (is(p[i], p[i + 1], p[i + 2])) count++;
      if (count) found.push([row, count]);
    }
    return found;
  }, [png, kind]);
};
/** How many dark pixels a strip of the map has: text gives many, empty areas few. */
const ink = async (y, height = 60) => (await rows('dark', y, height)).reduce((sum, [, count]) => sum + count, 0);
/** Where the matches are marked on the map: the middle of each group of rows. */
const marks = async () => {
  const groups = [];
  for (const [y] of await rows('mark', 0, 900)) {
    if (y - 1 === groups.at(-1)?.at(-1)) groups.at(-1).push(y);
    else groups.push([y]);
  }
  return groups.map((g) => (g[0] + g.at(-1)) / 2);
};
/** Text and position of a part of the map, or null while it is hidden. @param {string} name  Its class. */
const part = async (name) => {
  const { root } = await session.send('DOM.getDocument', { depth: -1, pierce: true });
  const classOf = (node) => (node.attributes || [])[(node.attributes || []).indexOf('class') + 1]?.split(' ') || [];
  const find = (node) => {
    if (classOf(node).includes(name)) return node;
    for (const child of [...(node.children || []), ...(node.shadowRoots || [])]) { const hit = find(child); if (hit) return hit; }
    return null;
  };
  const node = find(root);
  if (!node || !classOf(node).includes('on')) return null;
  const { model } = await session.send('DOM.getBoxModel', { nodeId: node.nodeId });
  const [x1, y1, x2, , , y2] = model.border;
  return { text: node.children?.[0]?.nodeValue ?? '', x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
};
const label = async () => (await part('label'))?.text ?? null;
const hover = async (ms = 500) => { await page.mouse.move(BAR, 400); await wait(ms); };

test('hovering the scrollbar opens the map; leaving closes and removes it', async () => {
  await visit('/article');
  assert.equal(await page.evaluate(() => document.querySelector('scroll-map')), null, 'untouched before first use');
  await hover();
  assert.ok(await isShown());
  await page.mouse.move(MAP, 300); await wait(400);
  assert.ok(await isShown(), 'stays while on the map');
  await page.mouse.move(CONTENT, 300); await wait(600);
  assert.equal(await page.evaluate(() => document.querySelector('scroll-map')), null);
});

test('a pointer passing over the scrollbar does nothing', async () => {
  await visit('/article');
  await page.mouse.move(BAR, 300); await wait(20);
  await page.mouse.move(CONTENT, 300); await wait(300);
  assert.equal(await isShown(), false);
});

test('clicking jumps, dragging scrolls, and the wheel works on the map', async () => {
  await visit('/article');
  await hover();
  await page.mouse.move(MAP, 300);
  await page.mouse.wheel(0, 500); await wait(200);
  assert.equal(await scrollTop(), 500);
  await page.mouse.move(MAP, 420);
  await page.mouse.down(); await wait(50);
  const clicked = await scrollTop();
  assert.ok(clicked > 2000, `jumped to ${clicked}`);
  await page.mouse.move(MAP, 470, { steps: 4 }); await wait(50);
  assert.ok(await scrollTop() > clicked);
  await page.mouse.move(CONTENT, 470, { steps: 4 });
  assert.ok(await isShown(), 'stays while dragging, wherever the pointer is');
  await page.mouse.up(); await wait(600);
  assert.equal(await isShown(), false);
});

test('dragging the real scrollbar keeps the map open until release', async () => {
  await visit('/article');
  await page.mouse.move(BAR, 30); await page.mouse.down();
  await page.mouse.move(BAR, 200, { steps: 5 }); await wait(200);
  assert.ok(await isShown() && await scrollTop() > 200);
  await page.mouse.move(CONTENT, 220, { steps: 3 }); await wait(500);
  assert.ok(await isShown());
  await page.mouse.up(); await page.mouse.move(CONTENT, 230); await wait(600);
  assert.equal(await isShown(), false);
});

test('panels inside a page get their own map', async () => {
  await visit('/app');
  await page.mouse.move(1213, 300); await wait(400);
  assert.ok(await isShown());
  await page.mouse.click(1150, 500); await wait(100);
  assert.ok(await scrollTop('#chat') > 0);
  await page.mouse.move(253, 300); await wait(500);
  assert.ok(await isShown(), 'the other panel');
  await page.mouse.move(BAR, 300); await wait(500);
  assert.equal(await isShown(), false, 'nothing scrolls at the window edge');
});

for (const kind of ['dialog', 'popover']) {
  test(`the map of a ${kind} can be clicked, and leaves it open`, async () => {
    await visit(`/${kind}`);
    const box = await page.locator('#box').boundingBox();
    const isBoxOpen = () => page.evaluate(() => document.querySelector('#box').matches('dialog[open], :popover-open'));
    await page.mouse.move(box.x + box.width - 10, 300); await wait(500);
    assert.ok(await isShown());
    await page.mouse.move(box.x + box.width - 80, 500); await wait(150);
    assert.match(await label(), /^Part /);
    await page.mouse.click(box.x + box.width - 80, 500); await wait(150);
    assert.ok(await scrollTop('#box') > 500, 'jumped');
    assert.ok(await isBoxOpen(), 'still open');
    await page.mouse.move(20, 880); await wait(600);
    assert.equal(await page.evaluate(() => document.querySelector('scroll-map')), null, 'cleaned up');
    assert.ok(await isBoxOpen());
  });
}

test('with a dialog open, the map of the page behind it works too', async () => {
  await visit('/dialog');
  await hover();
  assert.ok(await isShown());
  await page.mouse.click(MAP, 100); await wait(150);
  assert.ok(await scrollTop() > 0);
});

test('a dialog that grows while its map is open is read again', async () => {
  await visit('/dialog');
  const box = await page.locator('#box').boundingBox();
  await page.mouse.move(box.x + box.width - 10, 300); await wait(500);
  await page.evaluate(() => {
    const block = document.createElement('div');
    block.innerHTML = '<h2>Added later</h2><div style="height:3000px"></div>';
    document.querySelector('#box').append(block);
  });
  await wait(1500);
  await page.evaluate(() => document.querySelector('#box').scrollTo(0, 1e6)); await wait(100);
  await page.mouse.move(box.x + box.width - 80, box.y + 590); await wait(150);
  assert.equal(await label(), 'Added later');
});

test('in right-to-left panels the map sits beside the scrollbar on the left', async () => {
  await visit('/rtl');
  await page.mouse.move(895, 300); await wait(500);
  assert.equal(await isShown(), false, 'no scrollbar on the right');
  for (const look of ['classic', 'glass']) {
    await set({ look }); await wait(100);
    await page.mouse.move(210, 300); await wait(500);
    assert.ok(await isShown(), look);
    const map = await page.evaluate(() => document.querySelector('scroll-map').getBoundingClientRect().toJSON());
    assert.equal(map.left, look === 'glass' ? 226 : 218);
    await page.mouse.move(221, 300, { steps: 3 }); await wait(300);
    assert.ok(await isShown(), `${look}: on the way to the map`);
    await page.mouse.move(270, 500); await wait(150);
    assert.match(await label(), /^Part /);
    await page.mouse.click(270, look === 'glass' ? 550 : 400); await wait(150);
    assert.ok(await scrollTop('#box') > 0);
    await page.mouse.move(1200, 850); await wait(600);
    assert.equal(await isShown(), false);
  }
});

test('a page that hardly scrolls gets no map', async () => {
  await visit('/short');
  await hover();
  assert.equal(await isShown(), false);
});

test('setting: transparency lets the page show through', async () => {
  await visit('/busy');
  // The map covers the coloured block. Freeze both, then compare a solid and a half-clear map.
  await page.evaluate(() => { for (let i = 0; i < 99; i++) clearInterval(i); });
  await hover(); const solid = await picture();
  await page.mouse.move(CONTENT, 450); await wait(500);
  await set({ transparency: 50 });
  await hover(); assert.notEqual(await picture(), solid);
});

test('setting: show while scrolling', async () => {
  await visit('/article');
  await page.mouse.wheel(0, 300); await wait(200);
  assert.equal(await isShown(), false, 'off by default');
  await set({ showOnScroll: true }); await wait(400);
  await page.evaluate(() => scrollTo(0, 0)); await wait(400);
  assert.equal(await isShown(), false, 'ignores scrolling by the page itself');
  await page.mouse.wheel(0, 300); await wait(200);
  assert.ok(await isShown());
  await page.mouse.move(CONTENT + 5, 450); await wait(400);
  assert.ok(await isShown(), 'moving the pointer does not cut it short');
  await wait(1100);
  assert.equal(await isShown(), false, 'goes away by itself');

  await page.mouse.move(MAP, 300);
  await page.mouse.wheel(0, 300); await wait(200);
  assert.ok(await isShown());
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).tagName, [MAP, 300]);
  assert.notEqual(under, 'SCROLL-MAP', 'the page under a resting pointer stays clickable');

  await visit('/app');
  await page.mouse.move(700, 450); await page.mouse.wheel(0, 300); await wait(200);
  assert.ok(await isShown(), 'works in panels');
});

test('setting: live maps follow the page, static maps do not', async () => {
  await visit('/busy');
  await hover(); const live = await picture(); await wait(1600);
  assert.notEqual(await picture(), live);

  await set({ refresh: 'static' });
  await visit('/busy');
  await hover(); const still = await picture(); await wait(1600);
  assert.equal(await picture(), still);
  await page.mouse.move(CONTENT, 450); await wait(500);
  await hover();
  assert.equal(await picture(), still, 'also after reopening');
});

test('setting: a slower refresh waits longer', async () => {
  await set({ refresh: '5000' });
  await visit('/busy');
  await hover(); const first = await picture(); await wait(2500);
  assert.equal(await picture(), first);
  await wait(3500);
  assert.notEqual(await picture(), first);
});

test('a static map is drawn again when an app moves to another page', async () => {
  await set({ refresh: 'static' });
  await visit('/spa');
  await hover(); const first = await picture();
  await page.mouse.move(CONTENT, 450); await wait(500);
  await page.evaluate(() => go());
  await hover();
  assert.notEqual(await picture(), first);
});

test('setting: with the instant animation, the map shows and hides at once', async () => {
  await set({ animation: 'instant' });
  await visit('/article');
  await hover(60); assert.ok(await isShown());
  await page.mouse.move(CONTENT, 300); await wait(60);
  assert.equal(await isShown(), false);
});

test('the popup saves every setting and turns Scrollmap off and on', async () => {
  const popup = await context.newPage();
  popup.on('pageerror', (e) => errors.push(e.message));
  await popup.goto(`${worker.url().split('/src/')[0]}/src/popup/popup.html`);
  const saved = () => worker.evaluate(() => chrome.storage.local.get());
  await popup.evaluate(() => Settings.load().then(() => {}));     // by then the popup has shown them

  await popup.getByLabel('Show while scrolling').check();
  await popup.getByLabel('Update the map').selectOption('static');
  await popup.getByText('drawn once per page').waitFor();
  await popup.getByLabel('Mark selected words').uncheck();
  await popup.getByLabel('Search with Ctrl+F').check();
  await popup.getByLabel('Mark where you were').check();
  await popup.getByText('Appearance').click();
  await popup.getByLabel('Transparency').fill('30');
  await popup.getByLabel('Animation').selectOption('blur');
  await popup.getByLabel('Look').selectOption('glass');
  await popup.getByLabel('Highlight').selectOption('band');
  await popup.getByLabel('Width').fill('120');
  await popup.getByText('Style').click();
  await popup.getByLabel('Theme').selectOption('moss');
  await popup.getByLabel('Frame').selectOption('relic');
  await popup.getByLabel('Soft end').check();
  await popup.getByLabel('Scrollmap', { exact: true }).uncheck();
  await wait(150);
  assert.deepEqual(await saved(), { enabled: false, transparency: 30, showOnScroll: true, refresh: 'static', animation: 'blur', look: 'glass', matchSelection: false, findBox: true, wayBack: true, marks: 'band', width: 120, theme: 'moss', frame: 'relic', softEnd: true });
  assert.equal(await worker.evaluate(() => chrome.action.getBadgeText({})), 'off');
  assert.ok(await popup.getByLabel('Transparency').isDisabled());

  await page.bringToFront();
  await visit('/article');
  await hover(); assert.equal(await isShown(), false);
  await popup.getByLabel('Scrollmap', { exact: true }).check();
  await page.mouse.move(CONTENT, 300); await wait(150);
  await hover(); assert.ok(await isShown(), 'back on without a reload');

  await popup.getByRole('button', { name: 'Reset to defaults' }).click(); await wait(150);
  assert.deepEqual(await saved(), { enabled: true, transparency: 0, showOnScroll: false, refresh: '1000', animation: 'fade', look: 'classic', matchSelection: true, findBox: false, wayBack: false, marks: 'words', width: 100, theme: 'none', frame: 'none', softEnd: false });
  await popup.close();
});

test('the popup fits in the 600 pixels that Chrome allows, with every note open', async () => {
  await set({ refresh: 'static', look: 'glass' });
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 300, height: 400 });
  await popup.addInitScript(() => {
    chrome.tabs.query = async () => [{ id: 1 }];
    chrome.tabs.sendMessage = async () => 'a-rather-long-name.of-some-department.example.com';
  });
  await popup.goto(`${worker.url().split('/src/')[0]}/src/popup/popup.html`);
  await popup.getByText('drawn once per page').waitFor();
  const heights = [await popup.evaluate(() => document.body.offsetHeight)];
  await popup.getByText('Appearance').click();
  await popup.getByText('A floating, frosted panel').waitFor();
  heights.push(await popup.evaluate(() => document.body.offsetHeight));
  await popup.getByText('Style').click();
  await popup.getByLabel('Theme').waitFor();
  heights.push(await popup.evaluate(() => document.body.offsetHeight));
  await popup.close();
  await page.bringToFront();
  assert.ok(Math.max(...heights) <= 570, `${heights}px; other systems' fonts need some room to spare`);
});

test('remembers rows that the page removed, and marks parts never seen', async () => {
  await visit('/virtual');
  await hover();
  const seen = await ink(5);
  assert.ok(seen > 300, `the first rows are drawn (${seen})`);
  assert.ok(await ink(500) < 40, 'rows far below do not exist yet');
  await page.evaluate(() => scrollTo(0, 7000)); await wait(1800);
  assert.ok(await ink(5) > seen * 0.6, 'the first rows are still on the map');
  assert.ok(await ink(400) < 40, 'the skipped middle is not made up');
});

test('on such pages, also remembers what was seen while the map was closed', async () => {
  await visit('/virtual');
  await hover();
  await page.mouse.move(CONTENT, 450); await wait(500);
  for (const y of [4000, 8000]) { await page.evaluate((top) => scrollTo(0, top), y); await wait(900); }
  await hover();
  assert.ok(await ink(360) > 200);
});

test('content removed on screen disappears from the map', async () => {
  await visit('/article');
  await hover();
  const before = await ink(20, 40);
  await page.evaluate(() => { for (const p of [...document.querySelectorAll('p')].slice(0, 3)) p.style.visibility = 'hidden'; });
  await wait(1500);
  assert.ok(await ink(20, 40) < before * 0.6, `was ${before}`);
});

test('a partial update gives the same map as reading the page anew', async () => {
  await visit('/article');
  await page.evaluate(() => scrollTo(0, 3000));
  await hover(700);
  await page.evaluate(() => {
    const box = document.createElement('div');
    box.style.cssText = 'height:900px;background:#c33';
    document.querySelectorAll('h2')[4].before(box);
    document.querySelectorAll('h2')[1].textContent = 'Changed';
  });
  await wait(1600);
  const shot = async () => (await page.screenshot({ clip: { x: 1266, y: 0, width: 118, height: 900 } })).toString('base64');
  const partial = await shot();
  await page.mouse.move(CONTENT, 450); await wait(1300);
  await hover(900);
  assert.equal(await shot(), partial);
});

test('pictures are drawn, cut off as on the page, and so is what comes after them', async () => {
  await visit('/pictures');
  await hover(900);
  assert.ok(await ink(5, 35) > 3000, 'the photo');
  assert.ok(await ink(48, 35) > 3000, 'the canvas');
  assert.ok(await ink(100, 300) > 1000, 'the text below');
});

test('an endless feed: the map grows and stays correct', async () => {
  await visit('/feed');
  await hover();
  await page.evaluate(() => scrollTo(0, 1e6)); await wait(300);
  await page.evaluate(() => scrollTo(0, 1e6)); await wait(1500);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight - 2500)); await wait(1300);
  assert.ok(await ink(500) > 200, 'the added part is drawn');
});

test('pointing at the map names the section you would land on', async () => {
  await visit('/article');
  await hover();
  assert.equal(await label(), null);
  await page.mouse.move(MAP, 400); await wait(150);
  const text = await label();
  assert.ok(text);
  await page.mouse.click(MAP, 400); await wait(150);
  const expected = await page.evaluate(() => [...document.querySelectorAll('h1,h2')]
    .filter((h) => h.getBoundingClientRect().top <= innerHeight / 2).at(-1).textContent);
  assert.equal(text, expected);
  await page.mouse.move(BAR, 400); await wait(150);
  assert.equal(await label(), null, 'gone when the pointer leaves the map');
  await visit('/app');
  await page.mouse.move(1213, 300); await wait(400);
  await page.mouse.move(1150, 300); await wait(150);
  assert.equal(await label(), null, 'no label without headings');
});

// ---------------------------------------------------------------- find on the map

/** Select a word of a paragraph, as a double click does. */
const select = (id, word) => page.evaluate(([id, word]) => {
  const node = document.getElementById(id).firstChild, at = word ? node.data.indexOf(word) : 0;
  if (word) getSelection().setBaseAndExtent(node, at, node, at + word.length);
  else getSelection().removeAllRanges();
}, [id, word]);

test('selected text is marked everywhere on the map', async () => {
  await visit('/find');
  await hover();
  assert.deepEqual(await marks(), [], 'nothing without a selection');
  assert.equal(await part('count'), null);
  await select('p3', 'lighthouse'); await wait(500);
  assert.equal((await part('count')).text, '4 matches for “lighthouse”');
  const expected = await page.evaluate(() => [3, 20, 40, 50].map((i) => {
    const rect = document.getElementById(`p${i}`).getBoundingClientRect();
    return (rect.top + scrollY + rect.height / 2) * 120 / document.documentElement.clientWidth;
  }));
  const found = await marks();
  assert.equal(found.length, 4);
  found.forEach((y, i) => assert.ok(Math.abs(y - expected[i]) <= 2, `mark ${i} at ${y}, expected ${expected[i]}`));

  await page.mouse.click(MAP, found[2]); await wait(200);
  assert.ok(await page.evaluate(() => { const { top } = document.getElementById('p40').getBoundingClientRect(); return top > 300 && top < 600; }), 'clicking a mark goes there');
  assert.equal((await marks()).length, 4, 'the selection survives the click');
  await select('p3', ''); await wait(400);
  assert.deepEqual(await marks(), [], 'gone with the selection');
  assert.equal(await part('count'), null);
});

test('text selected before the map opens is marked too, but not whole passages or typed text', async () => {
  await visit('/find');
  await select('p3', 'A lighthouse at'); await hover();
  assert.equal((await part('count')).text, '1 match for “A lighthouse at”');
  await page.mouse.move(CONTENT, 450); await wait(500);
  await page.evaluate(() => getSelection().selectAllChildren(document.body));
  await hover();
  assert.equal(await part('count'), null, 'everything selected');
  await page.evaluate(() => {
    const input = Object.assign(document.createElement('input'), { value: 'lighthouse' });
    document.body.prepend(input); input.focus(); input.select();
  });
  await wait(400);
  assert.equal(await part('count'), null, 'typing in a field');
});

test('matches follow the page when it changes', async () => {
  await visit('/find');
  await select('p3', 'lighthouse'); await hover();
  await page.evaluate(() => { document.getElementById('p30').textContent = 'One more lighthouse.'; });
  await wait(4500);
  assert.equal((await part('count')).text, '5 matches for “lighthouse”');
});

test('setting: selected words are not marked when that is off', async () => {
  await set({ matchSelection: false });
  await visit('/find');
  await select('p3', 'lighthouse'); await hover();
  assert.deepEqual(await marks(), []);
  assert.equal(await part('count'), null);
});

test('setting: the band highlight adds a tint across the map, unless there are many matches', async () => {
  const tint = async () => (await page.screenshot({ clip: { x: 1376, y: 0, width: 8, height: 640 } })).toString('base64');
  await visit('/find');
  await hover(); const without = await tint();
  await select('p3', 'lighthouse'); await wait(500);
  assert.equal(await tint(), without, 'the standard highlight marks the words only');
  await set({ marks: 'band' }); await wait(200);
  assert.notEqual(await tint(), without, 'changes at once');
  assert.equal((await marks()).length, 4, 'the marks themselves stay');
});

// ---------------------------------------------------------------- searching with Ctrl+F

/** Press Ctrl+F. @returns whether Chrome gets to see it, and opens its own search. */
const pressFind = async () => {
  await page.evaluate(() => { window.wasTaken = null; addEventListener('keydown', (e) => { if (e.code === 'KeyF') window.wasTaken = e.defaultPrevented; }); });
  await page.keyboard.press('Control+f'); await wait(350);
  return page.evaluate(() => window.wasTaken === false);
};
const boxIsOpen = () => page.evaluate(() => document.activeElement?.localName === 'scroll-map-find');
const inView = (id) => page.evaluate((id) => { const { top, bottom } = document.getElementById(id).getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }, id);
const status = async () => (await part('status'))?.text ?? null;

test('setting: Ctrl+F is left to Chrome by default', async () => {
  await visit('/find');
  assert.ok(await pressFind());
  assert.equal(await boxIsOpen(), false);
});

test('Ctrl+F searches the page: on the map, on the page, from match to match', async () => {
  await set({ findBox: true });
  await visit('/find');
  assert.equal(await pressFind(), false);
  assert.ok(await boxIsOpen() && await isShown());
  await page.keyboard.type('Lighthouse'); await wait(500);
  assert.equal(await status(), '1 of 4');
  assert.equal(await part('count'), null, 'one count is enough');
  assert.equal((await marks()).length, 3, 'the current match has a colour of its own');
  const highlighted = () => page.evaluate(() => ['scrollmap-match', 'scrollmap-current'].map((name) => CSS.highlights.get(name)?.size ?? 0));
  assert.deepEqual(await highlighted(), [3, 1]);

  await page.keyboard.press('Enter'); await wait(150);
  assert.equal(await status(), '2 of 4');
  assert.ok(await inView('p20'));
  await page.keyboard.press('Shift+Enter'); await page.keyboard.press('Shift+Enter'); await wait(150);
  assert.equal(await status(), '4 of 4', 'around the end');
  assert.ok(await inView('p50'));
  await page.mouse.move(CONTENT, 300); await wait(600);
  assert.ok(await isShown(), 'the map stays while searching');
  await page.keyboard.type('zzz'); await wait(400);
  assert.equal(await status(), 'No matches');
  assert.deepEqual(await highlighted(), [0, 0]);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
  await wait(400);

  await page.keyboard.press('Escape'); await wait(700);
  assert.equal(await page.evaluate(() => document.querySelector('scroll-map-find, scroll-map')), null, 'all gone');
  assert.deepEqual(await highlighted(), [0, 0]);
  assert.equal(await page.evaluate(() => document.adoptedStyleSheets.length), 0);
  assert.equal((await page.evaluate(() => String(getSelection()))).toLowerCase(), 'lighthouse', 'the match is selected, as Chrome does');
});

test('a second Ctrl+F opens the search of Chrome', async () => {
  await set({ findBox: true });
  await visit('/find');
  await pressFind();
  await page.keyboard.press('Control+f'); await wait(300);
  assert.equal(await page.evaluate(() => document.querySelector('scroll-map-find')), null);
});

test('Ctrl+F also works with a Greek keyboard, and starts with the selected text', async () => {
  await set({ findBox: true });
  await visit('/find');
  await select('p3', 'lighthouse');
  await session.send('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 2, key: 'φ', code: 'KeyF', windowsVirtualKeyCode: 70 });
  await wait(600);
  assert.ok(await boxIsOpen());
  assert.equal(await status(), '1 of 4');
});

test('Ctrl+F is left alone where the site has its own search, or where nothing scrolls', async () => {
  await set({ findBox: true });
  await visit('/find');
  await page.evaluate(() => document.addEventListener('keydown', (e) => { if (e.ctrlKey) e.preventDefault(); }));
  await page.keyboard.press('Control+f'); await wait(300);
  assert.equal(await boxIsOpen(), false);
  await visit('/short');
  assert.ok(await pressFind());
  assert.equal(await boxIsOpen(), false);
});

test('typing in the search box does not set off shortcuts of the page', async () => {
  await set({ findBox: true });
  await visit('/find');
  await page.evaluate(() => { window.keys = ''; document.addEventListener('keydown', (e) => { keys += e.key; }); });
  await page.keyboard.press('Control+f'); await wait(300);
  await page.keyboard.type('jk'); await wait(100);
  assert.equal(await page.evaluate(() => keys.replace('Control', '')), 'f');
});

test('Ctrl+F searches the main panel of an app', async () => {
  await set({ findBox: true });
  await visit('/app');
  await page.evaluate(() => { document.querySelectorAll('#chat p')[50].textContent = 'A pelican.'; });
  await pressFind();
  await page.keyboard.type('pelican'); await wait(500);
  assert.equal(await status(), '1 of 1');
  assert.ok(await scrollTop('#chat') > 1000);
  await page.mouse.move(253, 300); await wait(500);
  assert.equal(await status(), '1 of 1', 'hovering another scrollbar does not take the map away');
});

test('Ctrl+F in a dialog searches the dialog, and Esc closes only the search box', async () => {
  await set({ findBox: true });
  await visit('/dialog');
  await page.keyboard.press('Control+f'); await wait(300);
  await page.keyboard.type('part 12'); await wait(500);
  assert.equal(await status(), '1 of 1');
  assert.ok(await scrollTop('#box') > 500);
  await page.keyboard.press('Escape'); await wait(300);
  assert.equal(await page.evaluate(() => document.querySelector('scroll-map-find')), null);
  assert.ok(await page.evaluate(() => document.querySelector('#box').open));
});

test('search results follow the page when it changes, and stay at the same match', async () => {
  await set({ findBox: true });
  await visit('/find');
  await page.keyboard.press('Control+f'); await wait(300);
  await page.keyboard.type('lighthouse'); await wait(400);
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await wait(200);
  assert.equal(await status(), '3 of 4');
  await page.evaluate(() => { document.getElementById('p5').textContent = 'One more lighthouse.'; });
  await wait(4500);
  assert.equal(await status(), '4 of 5');
  assert.ok(await inView('p40'));
});

test('switching Scrollmap off closes the search box', async () => {
  await set({ findBox: true });
  await visit('/find');
  await pressFind();
  await set({ enabled: false }); await wait(400);
  assert.equal(await page.evaluate(() => document.querySelector('scroll-map-find, scroll-map')), null);
});

test('on long pages, a strip beside the map shows the matches of the whole page', async () => {
  await visit('/find-long');
  await select('p3', 'lighthouse'); await hover();
  const lane = await page.evaluate(() => {
    const at = (i) => { const r = document.getElementById(`p${i}`).getBoundingClientRect(); return (r.top + scrollY) / document.documentElement.scrollHeight * innerHeight; };
    return at(50);
  });
  await page.mouse.click(1382, Math.round(lane) + 1); await wait(200);
  assert.ok(await page.evaluate(() => { const { top } = document.getElementById('p50').getBoundingClientRect(); return top > 300 && top < 600; }), 'clicking there goes to the match');
});

// ---------------------------------------------------------------- the way back

test('setting: without "Mark where you were", a jump leaves nothing on the map', async () => {
  await visit('/article');
  await hover();
  await page.mouse.click(MAP, 420); await wait(150);
  assert.equal(await part('back'), null);
  await set({ wayBack: true }); await wait(100);
  await page.mouse.click(MAP, 100); await wait(150);
  assert.ok(await part('back'), 'works from the next jump on');
});

test('after a jump, the map marks where you were and takes you back', async () => {
  await set({ wayBack: true });
  await visit('/article');
  await page.evaluate(() => scrollTo(0, 400));
  await hover();
  assert.equal(await part('back'), null);
  await page.mouse.click(MAP, 420); await wait(150);
  const jumped = await scrollTop();
  assert.ok(await part('back'));
  await page.mouse.click(MAP, 300); await wait(150);
  assert.ok(await part('back'), 'looking around does not move the mark');

  await page.mouse.move(CONTENT, 450); await wait(600);
  await hover();
  let back = await part('back');
  assert.ok(back, 'still there when the map opens again');
  await page.mouse.move(back.x, back.y); await wait(150);
  assert.equal(await label(), 'Back to where you were');
  await page.mouse.click(back.x, back.y); await wait(150);
  assert.equal(await scrollTop(), 400);
  back = await part('back');
  assert.ok(back, 'and it works the other way too');
  await page.mouse.click(back.x, back.y); await wait(150);
  assert.ok(await scrollTop() > 1000 && await scrollTop() !== jumped);
});

test('dragging the scrollbar leaves a way back, scrolling by wheel does not', async () => {
  await set({ wayBack: true });
  await visit('/article');
  await hover();
  await page.mouse.wheel(0, 3000); await wait(300);
  assert.equal(await part('back'), null);
  await page.evaluate(() => scrollTo(0, 0)); await wait(100);
  await page.mouse.move(BAR, 30); await page.mouse.down();
  await page.mouse.move(BAR, 400, { steps: 5 }); await page.mouse.up();
  await page.mouse.move(BAR, 402); await wait(300);
  assert.ok(await part('back'));
});

test('on a long page the way back stays in reach, and another page has none', async () => {
  await set({ wayBack: true });
  await visit('/find-long');
  await hover();
  await page.mouse.click(MAP, 800); await wait(150);
  await page.evaluate(() => scrollTo(0, 30000)); await wait(200);
  const back = await part('back');
  assert.ok(back.y > 0 && back.y < 30, `at the top edge (${back?.y})`);
  await page.evaluate(() => history.pushState(0, '', '/find-long?two')); await wait(50);
  await page.mouse.wheel(0, 10); await wait(200);
  assert.equal(await part('back'), null);
});

// ---------------------------------------------------------------- off for one site

test('the popup turns Scrollmap off for one site only', async () => {
  await visit('/article');
  const popup = await context.newPage();
  popup.on('pageerror', (e) => errors.push(e.message));
  // In a test the popup is a tab itself, so it is told which tab it belongs to.
  const tab = await worker.evaluate(async () => {
    for (const { id } of await chrome.tabs.query({})) if (await chrome.tabs.sendMessage(id, 'site').catch(() => '')) return id;
  });
  await popup.addInitScript((id) => { chrome.tabs.query = async () => [{ id }]; }, tab);
  await popup.goto(`${worker.url().split('/src/')[0]}/src/popup/popup.html`);
  const here = popup.getByLabel('Show on localhost');
  assert.ok(await here.isChecked());
  await here.uncheck(); await wait(200);
  assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get('offSites')), { offSites: ['localhost'] });
  const badge = () => worker.evaluate((tabId) => chrome.action.getBadgeText({ tabId }), tab);
  assert.equal(await badge(), 'off');

  await page.bringToFront();
  await hover(); assert.equal(await isShown(), false);
  await visit('/article');
  await hover(); assert.equal(await isShown(), false, 'also after a reload');
  assert.equal(await badge(), 'off');
  await page.goto(`${origin.replace('localhost', '127.0.0.1')}/article`); await extensionStarts(); await wait(250);
  await hover(); assert.ok(await isShown(), 'other sites are not affected');

  await visit('/article');
  await here.check(); await wait(200);
  await page.mouse.move(CONTENT, 300); await wait(100);
  await hover(); assert.ok(await isShown(), 'back on');
  assert.equal(await badge(), '');
  await here.uncheck(); await wait(100);
  await popup.getByRole('button', { name: 'Reset to defaults' }).click(); await wait(200);
  assert.ok(await here.isChecked());
  await popup.close();
});

test('on pages without Scrollmap, the popup has no switch for the site', async () => {
  const popup = await context.newPage();
  await popup.goto(`${worker.url().split('/src/')[0]}/src/popup/popup.html`);
  await popup.getByLabel('Update the map').waitFor(); await wait(200);
  assert.equal(await popup.getByText('Show on').isVisible(), false);
  await popup.close();
  await page.bringToFront();
});

test('setting: the glass look differs, and its gap to the scrollbar can be crossed', async () => {
  await visit('/article');
  await hover(); const classic = await picture();
  await page.mouse.move(CONTENT, 450); await wait(500);
  await set({ look: 'glass', animation: 'instant' });
  await hover(); assert.notEqual(await picture(), classic);
  await page.mouse.move(1381, 400); await wait(200);
  assert.ok(await isShown(), 'in the gap');
  await page.mouse.move(MAP, 400); await wait(200);
  assert.ok(await isShown());
});

// ---------------------------------------------------------------- width, themes, frames and the soft end

const mapBox = () => page.evaluate(() => document.querySelector('scroll-map')?.getBoundingClientRect().toJSON());

test('setting: the width scales the whole map, also while it is open', async () => {
  await visit('/article');
  await hover();
  assert.equal((await mapBox()).width, 120);
  await set({ width: 150 }); await wait(500);
  assert.deepEqual([(await mapBox()).width, (await mapBox()).right], [180, 1385]);
  assert.ok(await ink(100, 200) > 500, 'drawn again');
  await page.mouse.move(1230, 300); await wait(150);
  const text = await label();
  await page.mouse.click(1230, 300); await wait(150);
  const expected = await page.evaluate(() => [...document.querySelectorAll('h1,h2')]
    .filter((h) => h.getBoundingClientRect().top <= innerHeight / 2).at(-1).textContent);
  assert.equal(text, expected, 'clicks land where they point');
  await set({ width: 80 }); await wait(400);
  assert.equal((await mapBox()).width, 96);
});

test('setting: every theme looks different, and shows at once', async () => {
  await visit('/article');
  await hover();
  const pictures = new Set([await picture()]);
  const themes = ['slate', 'sand', 'dusk', 'moss', 'ember', 'frost'];
  for (const theme of themes) { await set({ theme }); await wait(150); pictures.add(await picture()); }
  assert.equal(pictures.size, themes.length + 1);
  await set({ theme: 'none' }); await wait(150);
  assert.ok(pictures.has(await picture()), 'and back again');
});

for (const frame of ['line', 'relic', 'plate']) {
  test(`setting: the ${frame} frame fits beside the scrollbar and stays out of the way`, async () => {
    await set({ frame, look: 'glass' });
    await visit('/article');
    await hover();
    assert.equal((await mapBox()).right, 1375);
    const outside = (await page.screenshot({ clip: { x: 1385, y: 0, width: 15, height: 900 } })).toString('base64');
    await page.mouse.move(1380, 400); await wait(300);
    assert.ok(await isShown(), 'on the way to the map');
    await page.mouse.move(1320, 400); await wait(150);
    assert.ok(await label());
    await page.mouse.click(1320, 400); await wait(150);
    assert.ok(await scrollTop() > 1000);
    await page.evaluate(() => scrollTo(0, 0)); await page.mouse.move(BAR, 400); await wait(300);
    await set({ frame: 'none', look: 'classic' }); await wait(300);
    assert.equal((await mapBox()).right, 1385);
    assert.equal((await page.screenshot({ clip: { x: 1385, y: 0, width: 15, height: 900 } })).toString('base64'), outside, 'the scrollbar is not covered');
  });
}

test('setting: an endless page gets a soft end once it has loaded more', async () => {
  await set({ softEnd: true });
  await visit('/feed');
  await hover();
  assert.equal(await part('more'), null, 'nothing tells that there is more yet');
  await page.evaluate(() => scrollTo(0, 1e6)); await wait(1800);
  await page.evaluate(() => scrollTo(0, 1e6)); await wait(1500);
  assert.ok(await part('more'));
  await page.mouse.click(MAP, 300); await wait(200);
  assert.ok(await part('more'), 'also after jumping away');
  await set({ softEnd: false }); await wait(200);
  assert.equal(await part('more'), null);
});

test('the soft end goes when nothing more loads, and ordinary pages never have one', async () => {
  await set({ softEnd: true });
  await visit('/feed-ends');
  await hover();
  for (let i = 0; i < 3; i++) { await page.evaluate(() => scrollTo(0, 1e6)); await wait(1500); }
  await page.evaluate(() => scrollTo(0, 1e6)); await wait(5500);
  assert.equal(await part('more'), null, 'this was the end');
  await visit('/article');
  await hover();
  await page.evaluate(() => scrollTo(0, 1e6)); await wait(1500);
  assert.equal(await part('more'), null);
});

test('a page that says it is a feed has a soft end from the start', async () => {
  await set({ softEnd: true });
  await visit('/feed-announced');
  await hover();
  assert.ok(await part('more'));
});

test('a new look in the popup shows on the page for a moment', async () => {
  await visit('/article');
  const preview = () => worker.evaluate(async () => {
    for (const { id } of await chrome.tabs.query({})) chrome.tabs.sendMessage(id, 'preview').catch(() => {});
  });
  await preview(); await wait(400);
  assert.ok(await isShown());
  await wait(1500); await preview(); await wait(1500);
  assert.ok(await isShown(), 'longer with every change');
  await wait(2000);
  assert.equal(await isShown(), false);
  await page.mouse.move(CONTENT, 300); await hover();
  assert.ok(await isShown(), 'and hovering works as before');
});

test('the fade setting of version 1.1 carries over', async () => {
  await set({ fade: false });
  await worker.evaluate(() => Settings.upgrade());
  const saved = await worker.evaluate(() => chrome.storage.local.get());
  assert.equal(saved.animation, 'instant');
  assert.equal('fade' in saved, false);
});

test('unknown saved values fall back to the defaults', async () => {
  await set({ transparency: 'lots', refresh: '7', enabled: 1 });
  await visit('/article');
  await hover();
  assert.ok(await isShown());
});
