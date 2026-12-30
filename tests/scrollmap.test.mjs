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
/** How many dark pixels a strip of the map has: text gives many, empty areas few. */
const ink = async (y, height = 60) => {
  const png = (await page.screenshot({ clip: { x: 1266, y, width: 118, height } })).toString('base64');
  return worker.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data: p } = ctx.getImageData(0, 0, image.width, image.height);
    let dark = 0;
    for (let i = 0; i < p.length; i += 4) if (p[i] + p[i + 1] + p[i + 2] < 420) dark++;
    return dark;
  }, png);
};
/** Text of the section label, or null while it is hidden. */
const label = async () => {
  const session = await context.newCDPSession(page);
  const { root } = await session.send('DOM.getDocument', { depth: -1, pierce: true });
  await session.detach();
  const find = (node) => {
    if ((node.attributes || []).some((a) => /(^| )label( |$)/.test(a))) return node;
    for (const child of [...(node.children || []), ...(node.shadowRoots || [])]) { const hit = find(child); if (hit) return hit; }
    return null;
  };
  const node = find(root);
  return node?.attributes.some((a) => /label on/.test(a)) ? node.children[0].nodeValue : null;
};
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

  await popup.getByLabel('Transparency').fill('30');
  await popup.getByLabel('Show while scrolling').check();
  await popup.getByLabel('Animation').selectOption('blur');
  await popup.getByLabel('Look').selectOption('glass');
  await popup.getByLabel('Update the map').selectOption('static');
  await popup.getByText('drawn once per page').waitFor();
  await popup.getByLabel('Scrollmap', { exact: true }).uncheck();
  await wait(150);
  assert.deepEqual(await saved(), { enabled: false, transparency: 30, showOnScroll: true, refresh: 'static', animation: 'blur', look: 'glass' });
  assert.equal(await worker.evaluate(() => chrome.action.getBadgeText({})), 'off');
  assert.ok(await popup.getByLabel('Transparency').isDisabled());

  await page.bringToFront();
  await visit('/article');
  await hover(); assert.equal(await isShown(), false);
  await popup.getByLabel('Scrollmap', { exact: true }).check();
  await page.mouse.move(CONTENT, 300); await wait(150);
  await hover(); assert.ok(await isShown(), 'back on without a reload');

  await popup.getByRole('button', { name: 'Reset to defaults' }).click(); await wait(150);
  assert.deepEqual(await saved(), { enabled: true, transparency: 0, showOnScroll: false, refresh: '1000', animation: 'fade', look: 'classic' });
  await popup.close();
});

test('the popup fits in the 600 pixels that Chrome allows, with every note open', async () => {
  await set({ refresh: 'static', look: 'glass' });
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 300, height: 400 });
  await popup.goto(`${worker.url().split('/src/')[0]}/src/popup/popup.html`);
  await popup.getByText('A floating, frosted panel').waitFor();
  const height = await popup.evaluate(() => document.body.offsetHeight);
  await popup.close();
  await page.bringToFront();
  assert.ok(height <= 570, `${height}px; other systems' fonts need some room to spare`);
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
