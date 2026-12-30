/** Test pages, generated so the repository stays small. Every page is served from memory. */

const WORDS = 'the quick page scroll map shows where you are in a long document while reading about boats harbours olive trees and mountain roads'.split(' ');
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const text = (n) => Array.from({ length: n }, () => WORDS[Math.floor(random() * WORDS.length)]).join(' ');
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join('');

const BASE = '<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;font:17px/1.6 sans-serif;color:#222;background:#fdfcf9}';

const findable = (n) => {
  const special = {
    3: 'A lighthouse at the start.', 20: 'Under the LIGHTHOUSE, at noon.', 40: 'By the lighthouse again.', 50: 'A light<b>house</b> in two parts.',
    10: '<span hidden>lighthouse</span>', 11: '<span style="visibility:hidden">lighthouse</span>', 12: '<details><summary>More</summary>lighthouse</details>',
    13: '<span style="position:absolute;width:1px;height:1px;overflow:hidden">lighthouse</span>', 14: 'light</p><p>house',
  };
  return `${BASE}</style><header style="position:fixed;top:0;left:0">lighthouse</header>
    ${many(n, (i) => `${i % 10 ? '' : `<h2>Part ${i / 10}</h2>`}<p id="p${i}">${special[i] || text(80)}</p>`)}`;
};

export const PAGES = {
  '/article': `${BASE}
    nav{position:sticky;top:0;background:#14213d;color:#fff;padding:16px}
    main{max-width:760px;margin:auto} pre{background:#1e1e2e;color:#a6e3a1;padding:20px}</style>
    <nav>Harbour Notes</nav><main><h1 style="font-size:60px">Slow roads and olive trees</h1>
    ${many(12, () => `<h2>${text(4)}</h2>${many(3, () => `<p>${text(70)}</p>`)}<pre>${many(8, (i) => `${' '.repeat((i % 3) * 4)}${text(4)}\n`)}</pre>`)}</main>`,

  '/app': `${BASE}
    html,body{height:100%;overflow:hidden} body{display:flex;background:#1f1e1d;color:#eee}
    #side{width:260px;overflow-y:auto} #chat{flex:1;overflow-y:auto;padding:30px} #right{width:180px}</style>
    <div id="side">${many(60, () => `<p>${text(4)}</p>`)}</div>
    <div id="chat">${many(60, () => `<p>${text(80)}</p>`)}</div><div id="right"></div>`,

  // Content that never stops changing. The first screen has a block that changes colour.
  '/busy': `${BASE} #box{height:400px}</style><div id="box"></div>${many(60, () => `<p>${text(80)}</p>`)}
    <script>let n = 0; setInterval(() => { box.style.background = 'hsl(' + (n += 47) + ' 80% 50%)'; }, 100);</script>`,

  // Changes its address and content without loading, as single-page apps do.
  '/spa': `${BASE}</style><div id="box" style="height:4000px;background:#d33"></div>
    <script>const go = () => { history.pushState(0, '', '/spa?two'); box.style.background = '#33d'; };</script>`,

  // Keeps only the rows near the screen, as long chats and big lists do. Fits the window's height on the map.
  '/virtual': `${BASE} #list{position:relative;height:9600px} .row{position:absolute;left:0;right:0;height:80px;font-weight:700} .row :is(h2,p){margin:0}</style>
    <div id="list"></div><script>
    const render = () => {
      const first = Math.max(0, Math.floor(scrollY / 80) - 1), last = Math.min(119, first + 14);
      let html = '';
      for (let i = first; i <= last; i++) html += '<div class="row" style="top:' + i * 80 + 'px">' + (i % 10 ? '<p>' + 'words and more words to fill this row with ink '.repeat(4) + '</p>' : '<h2>Part ' + i / 10 + '</h2>') + '</div>';
      list.innerHTML = html;
    };
    addEventListener('scroll', render); render();</script>`,

  '/feed': `${BASE}</style><div id="feed">${many(30, () => `<p>${text(60)}</p>`)}</div><script>
    addEventListener('scroll', () => { if (scrollY + innerHeight > document.documentElement.scrollHeight - 300) feed.append(...[...feed.children].slice(0, 30).map((p) => p.cloneNode(true))); });</script>`,

  // The same, but there is nothing more after two times.
  '/feed-ends': `${BASE}</style><div id="feed">${many(30, () => `<p>${text(60)}</p>`)}</div><script>
    let left = 2;
    addEventListener('scroll', () => { if (left && scrollY + innerHeight > document.documentElement.scrollHeight - 300) { left--; feed.append(...[...feed.children].slice(0, 30).map((p) => p.cloneNode(true))); } });</script>`,
  // Says that it is a feed, so nothing has to load first.
  '/feed-announced': `${BASE}</style><div role="feed">${many(20, () => `<article><p>${text(60)}</p></article>`)}</div>`,

  // Scrolling content on top of the page: a modal dialog and a panel that closes when you click outside it.
  '/dialog': `${BASE} #box{width:700px;height:600px;padding:0;overflow:auto}</style>${many(40, () => `<p>${text(80)}</p>`)}
    <dialog id="box">${many(30, (i) => `<h2>Part ${i}</h2><p>${text(80)}</p>`)}</dialog><script>box.showModal()</script>`,
  '/popover': `${BASE} #box{width:700px;height:600px;padding:0;overflow:auto}</style>${many(40, () => `<p>${text(80)}</p>`)}
    <div popover id="box">${many(30, (i) => `<h2>Part ${i}</h2><p>${text(80)}</p>`)}</div><script>box.showPopover()</script>`,
  // Chrome puts the scrollbar of a right-to-left panel on its left.
  '/rtl': `${BASE} #box{position:absolute;left:200px;top:50px;width:700px;height:600px;overflow:auto;border:3px solid #999}</style>
    <div id="box" dir="rtl">${many(30, (i) => `<h2>Part ${i}</h2><p>${text(80)}</p>`)}</div>`,

  // "lighthouse" can be seen four times. The others are hidden, float over the page, or are two words.
  '/find': findable(60),
  '/find-long': findable(400),

  // A photo and a drawing, each partly cut off by its frame, with text below.
  '/pictures': `${BASE} .frame{height:500px;overflow:hidden} .frame *{width:100%;height:900px;display:block}</style>
    <div class="frame"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300'%3E%3Crect width='400' height='300' fill='%23102080'/%3E%3C/svg%3E"></div>
    <div class="frame"><canvas id="c" width="400" height="300"></canvas></div>${many(40, () => `<p>${text(80)}</p>`)}
    <script>const x = c.getContext('2d'); x.fillStyle = '#800'; x.fillRect(0, 0, 400, 300);</script>`,

  '/short': `${BASE}</style><p>Nothing to scroll.</p>`,

  '/huge': `${BASE}</style>${many(5000, () => `<div><h3>${text(3)}</h3><p>${text(8)} <b>${text(3)}</b> <a href="#">${text(2)}</a></p><ul><li>${text(5)}</li><li>${text(5)}</li></ul></div>`)}
    <div id="spin"></div><script>if (location.search) { let n = 0; setInterval(() => { spin.className = 'n' + n++; }, 100); }</script>`,
};
