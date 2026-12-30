/**
 * MAP ELEMENT: the HTML and CSS of the map.
 *
 *   <scroll-map popover>          at the end of the page, or of an open dialog or popover; fixed position, set by Minimap
 *     #shadow (closed)            keeps page styles out
 *       .wrap (.on when shown; .glass, .blur, .themed and .framed follow the settings; .soft is a soft end;
 *              .bar-on-left mirrors it for scrollbars on the left)
 *         .edge                   the gradient along a themed map without a frame
 *         .panel                  takes clicks, drags and the wheel
 *           .strip                holds the <canvas> tiles; slides on long pages
 *             .tail               fades out the end of an endless feed
 *             .more               the soft end: hints of more below the content
 *           .haze                 blurs the soft end
 *           .view                 the blue "you are here" box; its huge shadow dims the rest
 *           .back                 button at the place to go back to
 *           .marks                a <canvas> over all that, for the matches of the selected text
 *         .frame                  an <svg>, drawn by frames.js
 *         .label                  name of the section, left of the map
 *         .count                  number of matches, left of the map at the top
 *
 * It is a popover so that it sits in the browser's top layer, above any z-index on the page.
 */
/**
 * @typedef {object} MapParts
 * @property {HTMLElement} host
 * @property {HTMLElement} wrap
 * @property {HTMLElement} panel
 * @property {HTMLElement} strip
 * @property {HTMLElement} tail
 * @property {HTMLElement} more
 * @property {SVGSVGElement} frame
 * @property {HTMLElement} view
 * @property {HTMLCanvasElement} marks
 * @property {HTMLElement} back
 * @property {HTMLElement} label
 * @property {HTMLElement} count
 */

const MapElement = (() => {
  const CSS = `
    .panel {
      position: absolute; inset: 0; overflow: hidden; contain: strict;
      cursor: default; touch-action: none; pointer-events: auto;
      opacity: 0; transform: translateX(10px);
      transition: opacity var(--time) ease-out, transform var(--time) ease-out, filter var(--time) ease-out;
      box-shadow: -1px 0 0 rgba(128,128,128,.35), -10px 0 24px -10px rgba(0,0,0,.35);
    }
    .panel.short { border-bottom-left-radius: 6px; }
    .on .panel { opacity: 1; transform: none; }

    .edge, .frame { position: absolute; pointer-events: none; display: none; opacity: 0; transform: translateX(10px); transition: opacity var(--time) ease-out, transform var(--time) ease-out; }
    .on :is(.edge, .frame) { opacity: 1; transform: none; }
    .edge { top: 0; left: -3px; width: 3px; height: var(--shown); background: linear-gradient(in oklab, var(--light), var(--accent) 45%, var(--dark)); }
    .themed .edge { display: block; }
    .themed .panel { box-shadow: -10px 0 24px -10px rgba(0,0,0,.35); }
    .frame { left: -${CONFIG.FRAME_WIDTH}px; top: -${CONFIG.FRAME_WIDTH}px; overflow: visible; filter: drop-shadow(0 2px 6px rgba(0,0,0,.3)); }
    .framed .frame { display: block; }
    .framed .edge { display: none; }

    /* --past is how far the end of the map is below the panel; it is 0 at the end of the page. */
    .more {
      position: absolute; inset-inline: 0; height: ${CONFIG.SOFT_END}px; z-index: 1; display: none;
      --line: rgba(110,115,125,.75);
      background:
        linear-gradient(var(--line), var(--line)) 14% 9px / 62% 3px, linear-gradient(var(--line), var(--line)) 16% 18px / 70% 3px,
        linear-gradient(var(--line), var(--line)) 13% 27px / 48% 3px, linear-gradient(var(--line), var(--line)) 15% 36px / 66% 3px, var(--background);
      background-repeat: no-repeat;
    }
    .more.on { display: block; }
    .glass .more { background-color: transparent; }
    .haze {
      position: absolute; inset-inline: 0; bottom: calc(-1 * var(--past, 0px)); height: ${CONFIG.SOFT_END + 30}px; display: none;
      backdrop-filter: blur(1.4px); mask-image: linear-gradient(transparent, #000 40px); pointer-events: none;
    }
    .soft .haze { display: block; }
    .wrap.soft .tail { display: none; }
    .soft :is(.panel, .edge) { mask-image: linear-gradient(#000 calc(100% + var(--past) - ${CONFIG.SOFT_END}px), rgba(0,0,0,.8) calc(100% + var(--past) - ${CONFIG.SOFT_END / 2}px), transparent calc(100% + var(--past))); }
    .soft .frame { mask-image: linear-gradient(#000 calc(100% + var(--past) - ${CONFIG.SOFT_END + 50}px), transparent calc(100% + var(--past) - 22px)); }
    .blur .panel { filter: blur(10px); }
    .blur.on .panel { filter: none; }

    .glass .panel {
      border-radius: 12px;
      background: color-mix(in srgb, var(--background) 62%, transparent);
      backdrop-filter: blur(14px) saturate(1.5);
      box-shadow: 0 0 0 1px rgba(128,128,128,.28), 0 8px 28px rgba(0,0,0,.24);
    }
    .glass .view { border-radius: 8px; }
    .glass.themed .panel { box-shadow: 0 0 0 1.5px var(--mid), 0 8px 28px rgba(0,0,0,.24); }
    .glass .edge { display: none; }
    .wrap.framed .panel { border-radius: 2px; box-shadow: none; }

    .bar-on-left .panel { transform: translateX(-10px); box-shadow: 1px 0 0 rgba(128,128,128,.35), 10px 0 24px -10px rgba(0,0,0,.35); }
    .bar-on-left .panel.short { border-bottom-left-radius: 0; border-bottom-right-radius: 6px; }
    .bar-on-left :is(.edge, .frame) { transform: translateX(-10px); }
    .bar-on-left .edge { left: auto; right: -3px; }
    .bar-on-left.themed .panel { box-shadow: 10px 0 24px -10px rgba(0,0,0,.35); }
    .bar-on-left.on :is(.panel, .edge, .frame) { transform: none; }
    .bar-on-left.glass .panel { border-radius: 12px; box-shadow: 0 0 0 1px rgba(128,128,128,.28), 0 8px 28px rgba(0,0,0,.24); }
    .bar-on-left :is(.label, .count) { right: auto; left: calc(100% + 10px + var(--rim)); }

    .click-through .panel { pointer-events: none; }

    /* Transparency applies here only, so that the blue box always stands out. */
    .strip { position: absolute; inset: 0 0 auto; will-change: transform; opacity: var(--opacity, 1); }
    canvas { position: absolute; left: 0; display: block; }
    .tail {
      position: absolute; inset: auto 0; height: ${CONFIG.FEED_FADE}px; z-index: 1; display: none;
      background: linear-gradient(transparent, var(--background));
    }
    .tail.on { display: block; }

    .view {
      position: absolute; inset: 0 0 auto; box-sizing: border-box; will-change: transform;
      border: 1.5px solid var(--accent); border-radius: 3px; cursor: grab;
      box-shadow: 0 0 0 9999px var(--veil);
    }
    .view.held { cursor: grabbing; background: color-mix(in srgb, var(--accent) 10%, transparent); }

    .marks { pointer-events: none; }
    .marks[hidden] { display: none; }
    .back {
      position: absolute; top: 0; left: 0; display: none; box-sizing: border-box; width: 30px; height: 20px; margin-top: -10px;
      border: solid #fff; border-width: 1.5px 1.5px 1.5px 0; border-radius: 0 10px 10px 0; background: var(--ink); cursor: pointer;
    }
    .back.on { display: block; }
    .back:hover { background: var(--accent); }
    .back svg { display: block; width: 14px; height: 14px; margin: 1.5px 0 0 5px; fill: none; stroke: #fff; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    /* The line at the exact place. */
    .back::after { content: ""; position: absolute; left: 100%; top: 50%; width: 200px; border-top: 1.5px dashed var(--ink); filter: drop-shadow(0 0 1px #fff) drop-shadow(0 0 1px #fff); pointer-events: none; }
    .back.at-edge::after { display: none; }

    .label, .count {
      position: absolute; top: 0; right: calc(100% + 10px + var(--rim)); box-sizing: border-box; pointer-events: none;
      padding: 5px 10px; border-radius: 8px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
      font: 600 12.5px/1.35 system-ui, sans-serif; color: #fff; background: var(--ink);
      box-shadow: 0 0 0 1px rgba(255,255,255,.16), 0 4px 14px rgba(0,0,0,.25);
      width: max-content; opacity: 0; transition: opacity 90ms;
    }
    .count { top: 6px; color: #14213d; background: #ffc266; }
    .on :is(.label, .count).on { opacity: 1; }

    @media (prefers-reduced-motion: reduce) { .panel, .edge, .frame, .label, .count { transition: none; } .panel, .edge, .frame { transform: none; } .panel { filter: none !important; } }
    @media (prefers-reduced-transparency: reduce) { .glass .panel { background: var(--background); backdrop-filter: none; } .haze { backdrop-filter: none; } }
  `;

  // Set with !important on the element itself, so no page style can move or hide the map.
  const HOST_STYLE = {
    all: 'initial', position: 'fixed', display: 'block', inset: 'auto', overflow: 'visible',
    margin: '0', padding: '0', border: '0', background: 'none', 'pointer-events': 'none',
  };

  /** @returns {MapParts} */
  function create() {
    const host = document.createElement('scroll-map');
    host.popover = 'manual';
    host.setAttribute('aria-hidden', 'true');      // a visual aid; the page itself is what gets read out
    const shadow = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();             // unlike <style>, allowed under any page security policy
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];

    const add = (/** @type {string} */ className, /** @type {Node} */ parent) => {
      const div = document.createElement('div');
      div.className = className;
      parent.appendChild(div);
      return div;
    };
    const wrap = add('wrap', shadow);
    add('edge', wrap);
    const panel = add('panel', wrap);
    const strip = add('strip', panel);
    const tail = add('tail', strip);
    const more = add('more', strip);
    add('haze', panel);
    const view = add('view', panel);
    const marks = document.createElement('canvas');
    marks.className = 'marks';
    const back = add('back', panel);
    back.append(icon('M6 3 2.5 6.5 6 10M2.5 6.5H10a3.5 3.5 0 0 1 0 7H7'));     // an arrow turning back
    panel.append(marks);                           // last, so that the button never hides a match
    const frame = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    frame.setAttribute('class', 'frame');
    wrap.append(frame);
    const label = add('label', wrap);
    const count = add('count', wrap);

    // Clicks on the map must not take focus, clear a selection, or close a menu on the page.
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'contextmenu']) {
      wrap.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); });
    }

    return { host, wrap, panel, strip, tail, more, frame, view, marks, back, label, count };
  }

  /** Fix an element of ours in the viewport. @param {HTMLElement} host @param {Record<string, string>} style */
  function pin(host, style) {
    host.style.cssText = Object.entries({ ...HOST_STYLE, ...style }).map(([name, value]) => `${name}:${value}!important`).join(';');
  }

  /** @param {string} path  Drawn as a line, on a grid of 16. */
  function icon(path) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 16 16');
    line.setAttribute('d', path);
    svg.append(line);
    return svg;
  }

  return { create, pin, icon };
})();
