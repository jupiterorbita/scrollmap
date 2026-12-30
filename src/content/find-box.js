/**
 * FIND BOX: a search box of our own, opened with Ctrl+F (Cmd+F on a Mac) if the user wants that.
 *
 * Extensions cannot see what is typed in Chrome's own search, so its matches can never be shown
 * on the map. This box does the same job, and the map stays open beside it.
 *
 *   typing                     goes to the first match from where the user is
 *   Enter, Shift+Enter         next and previous match
 *   Esc                        closes the box and leaves the match selected, as Chrome does
 *   Ctrl+F again               closes the box and lets Chrome open its own search
 *
 * Finder does the searching, and Minimap shows the matches on the map. This file has the box
 * itself, the current match, and the colours on the page.
 */
const FindBox = (() => {
  const CSS_TEXT = `
    .box {
      box-sizing: border-box; display: flex; align-items: center; gap: 2px; width: 100%; padding: 5px 5px 5px 12px;
      border-radius: 10px; font: 13px/1.35 system-ui, sans-serif; color: #fff; background: var(--ink);
      box-shadow: 0 0 0 1px rgba(255,255,255,.16), 0 6px 22px rgba(0,0,0,.32);
    }
    input { flex: 1; min-width: 0; padding: 4px 0; border: 0; outline: 0; font: inherit; color: inherit; background: none; }
    input::placeholder { color: #a9b4cb; opacity: 1; }
    .box:focus-within { box-shadow: 0 0 0 2px var(--accent), 0 6px 22px rgba(0,0,0,.32); }
    .status { padding: 0 6px; white-space: nowrap; color: #ffc266; font-variant-numeric: tabular-nums; }
    button { display: grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 6px; background: none; color: inherit; cursor: pointer; }
    button:hover { background: rgba(255,255,255,.14); }
    button:focus-visible { outline: 2px solid #6ba3ff; }
    svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  `;
  const PAGE_CSS = `
    ::highlight(scrollmap-match) { background-color: #ffc266; color: #000; }
    ::highlight(scrollmap-current) { background-color: ${CONFIG.CURRENT_MARK}; color: #fff; }
  `;
  const MATCH = 'scrollmap-match', CURRENT = 'scrollmap-current';

  /** @type {{host: HTMLElement, input: HTMLInputElement, status: HTMLElement}|null} Created on first use. */
  let parts = null;
  let isOpen = false;
  /** @type {CSSStyleSheet|null} Colours for the matches on the page. It is there only while the box is open. */
  let pageSheet = null;
  /** @type {Element|null} What had the focus before. */
  let focusedBefore = null;
  let lastText = '';

  /** @type {Match[]} */
  let matches = [];
  let current = -1;
  /** The search goes on from here while the user is still typing. */
  let startY = 0;
  let scrolledFrom = 0;

  const isMac = navigator.platform.startsWith('Mac');
  /** Goes by the letter, or by the key where the keyboard has other letters, such as Greek. @param {KeyboardEvent} e */
  const isFindKey = (e) => (isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey
    && (/^[a-z]$/i.test(e.key) ? e.key.toLowerCase() === 'f' : e.code === 'KeyF');

  // ------------------------------------------------------------------ open and close

  /** Runs after the page's own listeners, so that a site with a search of its own keeps it. @param {KeyboardEvent} e */
  function onKeyDown(e) {
    if (!Settings.values.findBox || e.defaultPrevented || !isFindKey(e)) return;
    if (isOpen) {                             // the box is open, but the focus is on the page
      e.preventDefault();
      parts.input.focus({ preventScroll: true });
      parts.input.select();
      return;
    }
    const scroller = Scrollers.main();
    if (scroller) Minimap.open(scroller);
    if (scroller && Minimap.isShowing(scroller)) {
      e.preventDefault();
      open(scroller);
    }                                         // otherwise there is no map, and Chrome's search will do
  }

  /** @param {Element} scroller */
  function open(scroller) {
    parts ||= createParts();
    isOpen = true;
    Minimap.hold(true);
    focusedBefore = document.activeElement;
    scrolledFrom = startY = scroller.scrollTop;
    pageSheet = new CSSStyleSheet();
    pageSheet.replaceSync(PAGE_CSS);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageSheet];

    const { input, host } = parts;
    input.value = Finder.selectedText() || lastText;
    Scrollers.mapParent(scroller).append(host);
    place();
    host.showPopover();
    input.focus({ preventScroll: true });
    input.select();
    addEventListener('resize', place);
    Finder.setTyped(input.value);
  }

  /** @param {{keepMatch?: boolean}} [options]  Whether to select the current match on the page. */
  function close({ keepMatch = false } = {}) {
    if (!isOpen) return;
    isOpen = false;
    removeEventListener('resize', place);
    lastText = parts.input.value;
    const range = matches[current]?.range;
    parts.host.remove();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== pageSheet);
    pageSheet = null;

    const isInField = focusedBefore?.matches('input, textarea, [contenteditable]');
    if (isInField && focusedBefore instanceof HTMLElement && focusedBefore.isConnected) focusedBefore.focus({ preventScroll: true });
    else if (keepMatch && range?.startContainer.isConnected) {
      getSelection().setBaseAndExtent(range.startContainer, range.startOffset, range.endContainer, range.endOffset);
    }
    focusedBefore = null;
    const scroller = Minimap.scroller();
    if (scroller) WayBack.jumped(scroller, scrolledFrom);
    Finder.setTyped(null);
    matches = [];
    current = -1;
    colourPage();
    Minimap.hold(false);
    Triggers.check();                         // closes the map, unless the pointer is on it
  }

  function createParts() {
    const host = document.createElement('scroll-map-find');
    host.popover = 'manual';
    const shadow = host.attachShadow({ mode: 'closed', delegatesFocus: true });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS_TEXT);
    shadow.adoptedStyleSheets = [sheet];

    const box = document.createElement('div');
    box.className = 'box';
    box.setAttribute('role', 'search');
    const input = document.createElement('input');
    Object.assign(input, { type: 'text', placeholder: 'Find on this page', spellcheck: false, autocomplete: 'off' });
    input.setAttribute('aria-label', 'Find on this page');
    const status = document.createElement('span');
    status.className = 'status on';
    status.setAttribute('role', 'status');
    const button = (/** @type {string} */ name, /** @type {string} */ path, /** @type {() => void} */ action) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.title = name;
      el.setAttribute('aria-label', name);
      el.append(MapElement.icon(path));
      el.addEventListener('click', action);
      return el;
    };
    box.append(input, status,
      button('Previous match', 'M3.5 10 8 5.5 12.5 10', () => step(-1)),
      button('Next match', 'M3.5 6 8 10.5 12.5 6', () => step(1)),
      button('Close', 'M4 4l8 8M12 4l-8 8', () => close({ keepMatch: true })));
    shadow.append(box);

    input.addEventListener('input', () => Finder.setTyped(input.value));
    box.addEventListener('keydown', onBoxKey);
    // What happens in the box is none of the page's business; "j" may be a shortcut there.
    for (const type of ['keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'paste', 'copy', 'cut', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      box.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    }
    return { host, input, status };
  }

  /** @param {KeyboardEvent} e */
  function onBoxKey(e) {
    if (e.isComposing) return;                // Enter and Esc belong to the input method then
    if (isFindKey(e)) close();                // and Chrome opens its own search
    else if (e.key === 'Escape') {
      e.preventDefault();                     // a dialog around the box must stay open
      close({ keepMatch: true });
    } else if (e.key === 'Enter' && e.target === parts.input) {
      e.preventDefault();
      step(e.shiftKey ? -1 : 1);
    }
  }

  /** Put the box beside the map, at the top. */
  function place() {
    const { edge, isOnRight, top, room } = Minimap.beside();
    const width = Math.max(230, Math.min(CONFIG.FIND_BOX_WIDTH, room - 20));
    const left = Math.max(4, isOnRight ? edge + 10 : edge - 10 - width);
    MapElement.pin(parts.host, { left: `${left}px`, top: `${top + 6}px`, width: `${width}px`, height: 'auto', 'pointer-events': 'auto', ...Themes.variables() });
  }

  // ------------------------------------------------------------------ matches

  /** From Minimap: new results for what is typed, or for the same text after the page changed. @param {Found} found */
  function onFound(found) {
    if (!isOpen) return;
    const old = matches[current];
    const isSameText = found.query === shownQuery;
    shownQuery = found.query;
    matches = found.matches;
    if (!matches.length) current = -1;
    else if (isSameText && old) current = nearest(old.y);
    else {
      current = Math.max(0, matches.findIndex((m) => m.y >= startY));
      if (found.isDone) show();
    }
    update(found.isDone);
  }
  let shownQuery = '';

  const nearest = (/** @type {number} */ y) => matches.reduce((best, m, i) => (Math.abs(m.y - y) < Math.abs(matches[best].y - y) ? i : best), 0);

  /** @param {1|-1} by */
  function step(by) {
    if (!matches.length) return;
    current = (current + by + matches.length) % matches.length;
    show();
    startY = matches[current].y;
    update(true);
  }

  const show = () => Minimap.reveal(matches[current]);

  function update(/** @type {boolean} */ isDone) {
    const { status, input } = parts;
    const total = matches.length >= CONFIG.MAX_MATCHES ? `${matches.length}+` : matches.length;
    if (matches.length) status.textContent = `${current + 1} of ${total}`;
    else if (!input.value.trim()) status.textContent = '';
    else if (isDone) status.textContent = 'No matches';
    Minimap.setCurrent(matches[current] || null);
    colourPage();
  }

  /** Colours the matches without changing the page: highlights are not part of its elements. */
  function colourPage() {
    const chosen = matches[current]?.range;
    const others = matches.filter((m, i) => i !== current && m.range).map((m) => m.range);
    if (others.length) CSS.highlights.set(MATCH, new Highlight(...others));
    else CSS.highlights.delete(MATCH);
    if (chosen) CSS.highlights.set(CURRENT, Object.assign(new Highlight(chosen), { priority: 1 }));
    else CSS.highlights.delete(CURRENT);
  }

  return {
    onKeyDown, onFound,
    close: () => close(),
    isOpen: () => isOpen,
  };
})();
