/** Test pages, generated so the repository stays small. Every page is served from memory. */

const WORDS = 'the quick page scroll map shows where you are in a long document while reading about boats harbours olive trees and mountain roads'.split(' ');
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const text = (n) => Array.from({ length: n }, () => WORDS[Math.floor(random() * WORDS.length)]).join(' ');
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join('');

const BASE = '<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;font:17px/1.6 sans-serif;color:#222;background:#fdfcf9}';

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

  // Scrolling content on top of the page: a modal dialog and a panel that closes when you click outside it.
  '/dialog': `${BASE} #box{width:700px;height:600px;padding:0;overflow:auto}</style>${many(40, () => `<p>${text(80)}</p>`)}
    <dialog id="box">${many(30, (i) => `<h2>Part ${i}</h2><p>${text(80)}</p>`)}</dialog><script>box.showModal()</script>`,
  '/popover': `${BASE} #box{width:700px;height:600px;padding:0;overflow:auto}</style>${many(40, () => `<p>${text(80)}</p>`)}
    <div popover id="box">${many(30, (i) => `<h2>Part ${i}</h2><p>${text(80)}</p>`)}</div><script>box.showPopover()</script>`,
  // Chrome puts the scrollbar of a right-to-left panel on its left.
  '/rtl': `${BASE} #box{position:absolute;left:200px;top:50px;width:700px;height:600px;overflow:auto;border:3px solid #999}</style>
    <div id="box" dir="rtl">${many(30, (i) => `<h2>Part ${i}</h2><p>${text(80)}</p>`)}</div>`,

  '/short': `${BASE}</style><p>Nothing to scroll.</p>`,

  '/huge': `${BASE}</style>${many(5000, () => `<div><h3>${text(3)}</h3><p>${text(8)} <b>${text(3)}</b> <a href="#">${text(2)}</a></p><ul><li>${text(5)}</li><li>${text(5)}</li></ul></div>`)}
    <div id="spin"></div><script>if (location.search) { let n = 0; setInterval(() => { spin.className = 'n' + n++; }, 100); }</script>`,
};
