/**
 * FRAMES: decorative borders around the map, drawn as SVG in the colours of the theme.
 *
 * Shapes are in units of their own, which are a little larger than pixels (see UNIT). In them the
 * frame is 9 wide, and ornaments may stick out by another 3. All of that has to stay within
 * CONFIG.FRAME_GAP, or it would cover the scrollbar.
 *
 * Colours are attributes with CSS variables, not styles, because pages can forbid inline styles.
 *
 * To add a frame, add it here and, under the same name, to the options in shared/settings.js.
 */
const Frames = (() => {
  const WIDTH = 9;
  const UNIT = CONFIG.FRAME_WIDTH / WIDTH;       // px
  const LIGHT = 'var(--light)', MID = 'var(--mid)', DARK = 'var(--dark)', ACCENT = 'var(--accent)';

  /** @param {string} name @param {Record<string, string|number>} attributes @param {Element} parent */
  function add(name, attributes, parent) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, String(value));
    parent.append(el);
    return el;
  }

  /** @param {Element} svg @param {string} id @param {[number, string][]} stops @param {boolean} isDiagonal */
  function gradient(svg, id, stops, isDiagonal) {
    const el = add('linearGradient', { id, x1: 0, y1: 0, x2: isDiagonal ? 1 : 0, y2: 1 }, svg);
    for (const [offset, color] of stops) add('stop', { offset, 'stop-color': color }, el);
  }

  /** Draw something in all four corners; it is designed for the top left. @param {(corner: Element) => void} draw */
  function inCorners(/** @type {Element} */ svg, /** @type {number} */ w, /** @type {number} */ h, draw) {
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      draw(add('g', { transform: `translate(${x * w} ${y * h}) scale(${x ? -1 : 1} ${y ? -1 : 1})` }, svg));
    }
  }

  /** @type {Record<string, (svg: Element, w: number, h: number) => void>} */
  const SHAPES = {
    /** Two thin lines with a diamond in each corner. */
    line(svg, w, h) {
      const rect = (/** @type {number} */ inset, /** @type {object} */ rest) => add('rect', { x: inset, y: inset, width: w - 2 * inset, height: h - 2 * inset, fill: 'none', ...rest }, svg);
      rect(6.5, { rx: 3, stroke: 'url(#metal)', 'stroke-width': 2.2 });
      rect(3.5, { rx: 5, stroke: MID, 'stroke-width': 0.8, opacity: 0.7 });
      inCorners(svg, w, h, (corner) => add('path', { d: 'M5 .5 9.5 5 5 9.5 .5 5Z', fill: 'url(#bevel)', stroke: DARK, 'stroke-width': 0.7 }, corner));
    },

    /** Old metal: leaves around a gem in each corner, and a clasp at the top and bottom. */
    relic(svg, w, h) {
      const rect = (/** @type {number} */ inset, /** @type {object} */ rest) => add('rect', { x: inset, y: inset, width: w - 2 * inset, height: h - 2 * inset, fill: 'none', ...rest }, svg);
      rect(5.5, { stroke: DARK, 'stroke-width': 6 });
      rect(5.5, { stroke: 'url(#metal)', 'stroke-width': 4.4 });
      rect(4.3, { stroke: LIGHT, 'stroke-width': 0.8, opacity: 0.85 });
      rect(7.4, { stroke: DARK, 'stroke-width': 0.7, opacity: 0.8 });
      inCorners(svg, w, h, (corner) => {
        add('path', { d: 'M-3-3H9C15-2 18 1 25 2.2 19 5.5 14 5 11.5 8.5 10.5 10 10 10.5 8.5 11.5 5 14 5.5 19 2.2 25 1 18-2 15-3 9Z', fill: 'url(#bevel)', stroke: DARK, 'stroke-width': 1.1 }, corner);
        add('path', { d: 'M0 0 8.5-.6C12 .4 14 2 18 2.6 13 3.6 11 4 9 6.6M0 0-.6 8.5C.4 12 2 14 2.6 18', fill: 'none', stroke: LIGHT, 'stroke-width': 0.8, opacity: 0.9 }, corner);
        add('path', { d: 'M4.6 1.2 8 4.6 4.6 8 1.2 4.6Z', fill: ACCENT, stroke: DARK, 'stroke-width': 0.8 }, corner);
        add('path', { d: 'M4.6 2.2 7 4.6H4.6Z', fill: '#fff', opacity: 0.55 }, corner);
      });
      if (w < 90) return;
      for (const y of [5.5, h - 5.5]) {
        const clasp = add('g', { transform: `translate(${w / 2} ${y})` }, svg);
        add('path', { d: 'M-15 0C-9-1-7-5 0-6.5 7-5 9-1 15 0 9 1 7 5 0 6.5-7 5-9 1-15 0Z', fill: 'url(#bevel)', stroke: DARK }, clasp);
        add('path', { d: 'M0-3.6 3.6 0 0 3.6-3.6 0Z', fill: ACCENT, stroke: DARK, 'stroke-width': 0.7 }, clasp);
      }
    },

    /** Armour: cut corners with heavy brackets, and small lights. */
    plate(svg, w, h) {
      const outline = (/** @type {number} */ i) => `M${7 + i} ${i}H${w - 7 - i}L${w - i} ${7 + i}V${h - 7 - i}L${w - 7 - i} ${h - i}H${7 + i}L${i} ${h - 7 - i}V${7 + i}Z`;
      add('path', { d: outline(4.5), fill: 'none', stroke: DARK, 'stroke-width': 7 }, svg);
      add('path', { d: outline(4.5), fill: 'none', stroke: 'url(#metal)', 'stroke-width': 4.6 }, svg);
      add('path', { d: outline(6.6), fill: 'none', stroke: DARK }, svg);
      inCorners(svg, w, h, (corner) => {
        add('path', { d: 'M6-2.5H30L26 7.5H11.5L7.5 11.5V26L-2.5 30V6Z', fill: 'url(#bevel)', stroke: DARK, 'stroke-width': 1.1 }, corner);
        add('path', { d: 'M7-.8H27', fill: 'none', stroke: LIGHT, 'stroke-width': 0.8 }, corner);
        add('path', { d: 'M12 3.4H21', fill: 'none', stroke: ACCENT, 'stroke-width': 1.8, 'stroke-linecap': 'round' }, corner);
      });
      if (h < 160) return;
      for (const x of [0.6, w - 8.8]) {
        add('rect', { x, y: h / 2 - 22, width: 8.2, height: 44, rx: 1.5, fill: 'url(#bevel)', stroke: DARK }, svg);
        for (const y of [-14, -3, 8]) add('rect', { x: x + 2.8, y: h / 2 + y, width: 2.6, height: 6, rx: 1, fill: ACCENT }, svg);
      }
    },
  };

  /**
   * Draw a frame around a map of this size, in px.
   * @param {SVGSVGElement} svg  Emptied first. @param {string} name @param {number} width @param {number} height
   */
  function draw(svg, name, width, height) {
    svg.replaceChildren();
    const w = width / UNIT + 2 * WIDTH, h = height / UNIT + 2 * WIDTH;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('width', String(w * UNIT));
    svg.setAttribute('height', String(h * UNIT));
    gradient(svg, 'metal', [[0, LIGHT], [0.35, MID], [0.65, DARK], [1, MID]], false);
    gradient(svg, 'bevel', [[0, LIGHT], [0.5, MID], [1, DARK]], true);
    SHAPES[name](svg, w, h);
  }

  return { draw };
})();
