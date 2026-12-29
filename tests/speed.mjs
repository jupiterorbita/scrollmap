/**
 * How much Scrollmap costs on a huge page (40,000 elements) that never stops changing.
 * Run with: npm run speed [-- path/to/another/version]
 */
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { PAGES } from './pages.mjs';

const extension = path.resolve(process.argv[2] || path.join(import.meta.dirname, '..'));
const server = http.createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html' }).end(PAGES[new URL(request.url, 'http://x').pathname] || '');
});
await new Promise((done) => { server.listen(0, done); });

for (const refresh of ['1000', '5000', 'static']) {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    viewport: { width: 1400, height: 900 },
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await worker.evaluate((value) => chrome.storage.local.set({ refresh: value }), refresh);
  const page = await context.newPage();
  await page.goto(`http://localhost:${server.address().port}/huge?busy`);
  await page.waitForTimeout(1200);
  const session = await context.newCDPSession(page);
  await session.send('Performance.enable');
  const busy = async () => (await session.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
  await page.evaluate(() => {
    window.frames_ = [];
    let last = performance.now();
    const note = (now) => { frames_.push(now - last); last = now; requestAnimationFrame(note); };
    requestAnimationFrame(note);
  });
  const frames = () => page.evaluate(() => {
    const all = frames_.splice(0);
    return `${all.length} frames, ${all.filter((f) => f > 25).length} late, worst ${Math.round(Math.max(...all))} ms`;
  });
  await page.waitForTimeout(200);
  await frames();
  await page.mouse.move(1393, 300);
  await page.waitForTimeout(3000);
  console.log(`${refresh.padEnd(6)}  opening (3 s):  ${await frames()}`);
  const before = await busy();
  await page.waitForTimeout(10000);
  console.log(`${' '.repeat(8)}open (10 s):    ${await frames()}, main thread ${Math.round((await busy() - before) * 10)}%`);
  await context.close();
}
server.close();
