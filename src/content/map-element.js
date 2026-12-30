/**
 * MAP ELEMENT: the HTML and CSS of the map.
 *
 *   <scroll-map popover>          at the end of the page, or of an open dialog or popover; fixed position, set by Minimap
 *     #shadow (closed)            keeps page styles out
 *       .wrap (.on when shown; .glass and .blur follow the settings;
 *              .bar-on-left mirrors it for scrollbars on the left)
 *         .panel                  takes clicks, drags and the wheel
 *           .strip                holds the <canvas> tiles; slides on long pages
 *             .tail               fades out the end of an endless feed
 *           .view                 the blue "you are here" box; its huge shadow dims the rest
 *         .label                  name of the section, left of the map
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
 * @property {HTMLElement} view
 * @property {HTMLElement} label
 * @property {(left: number, top: number, width: number, height: number) => void} place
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
    .blur .panel { filter: blur(10px); }
    .blur.on .panel { filter: none; }

    .glass .panel {
      border-radius: 12px;
      background: color-mix(in srgb, var(--background) 62%, transparent);
      backdrop-filter: blur(14px) saturate(1.5);
      box-shadow: 0 0 0 1px rgba(128,128,128,.28), 0 8px 28px rgba(0,0,0,.24);
    }
    .glass .view { border-radius: 8px; }

    .bar-on-left .panel { transform: translateX(-10px); box-shadow: 1px 0 0 rgba(128,128,128,.35), 10px 0 24px -10px rgba(0,0,0,.35); }
    .bar-on-left .panel.short { border-bottom-left-radius: 0; border-bottom-right-radius: 6px; }
    .bar-on-left.on .panel { transform: none; }
    .bar-on-left.glass .panel { border-radius: 12px; box-shadow: 0 0 0 1px rgba(128,128,128,.28), 0 8px 28px rgba(0,0,0,.24); }
    .bar-on-left .label { right: auto; left: calc(100% + 10px); }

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
      border: 1.5px solid ${CONFIG.ACCENT}; border-radius: 3px; cursor: grab;
      box-shadow: 0 0 0 9999px var(--veil);
    }
    .view.held { cursor: grabbing; background: color-mix(in srgb, ${CONFIG.ACCENT} 10%, transparent); }

    .label {
      position: absolute; top: 0; right: calc(100% + 10px); box-sizing: border-box; pointer-events: none;
      padding: 5px 10px; border-radius: 8px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
      font: 600 12.5px/1.35 system-ui, sans-serif; color: #fff; background: #14213d;
      box-shadow: 0 0 0 1px rgba(255,255,255,.16), 0 4px 14px rgba(0,0,0,.25);
      width: max-content; opacity: 0; transition: opacity 90ms;
    }
    .on .label.on { opacity: 1; }

    @media (prefers-reduced-motion: reduce) { .panel, .label { transition: none; } .panel { transform: none; filter: none !important; } }
    @media (prefers-reduced-transparency: reduce) { .glass .panel { background: var(--background); backdrop-filter: none; } }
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
    const panel = add('panel', wrap);
    const strip = add('strip', panel);
    const tail = add('tail', strip);
    const view = add('view', panel);
    const label = add('label', wrap);

    // Clicks on the map must not take focus, clear a selection, or close a menu on the page.
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'contextmenu']) {
      wrap.addEventListener(type, (e) => { e.preventDefault(); e.stopPropagation(); });
    }

    /** Place the map in the viewport. @param {number} left @param {number} top @param {number} width @param {number} height */
    const place = (left, top, width, height) => {
      const style = { ...HOST_STYLE, left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` };
      host.style.cssText = Object.entries(style).map(([name, value]) => `${name}:${value}!important`).join(';');
    };

    return { host, wrap, panel, strip, tail, view, label, place };
  }

  return { create };
})();
