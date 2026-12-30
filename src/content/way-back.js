/**
 * WAY BACK: remembers where the user was before jumping elsewhere with the map or the scrollbar.
 *
 * Looking for something often takes several jumps. Those count as one: the place to go back to
 * is where the user last stayed for a while, not the last stop on the way.
 *
 * Off unless the user turns it on; then nothing is remembered either.
 */
const WayBack = (() => {
  /** @type {WeakMap<Element, {top: number, jumpedAt: number, address: string}>} */
  let store = new WeakMap();
  Settings.onChange(({ wayBack }) => { if (!wayBack) store = new WeakMap(); });

  /** @param {Element} scroller */
  function find(scroller) {
    const place = store.get(scroller);
    return place?.address === Drawings.address() ? place : null;
  }

  /** Call after a jump. @param {Element} scroller @param {number} from  The scroll position before it. */
  function jumped(scroller, from) {
    if (!Settings.values.wayBack || !isFar(scroller, from)) return;
    const now = performance.now(), place = find(scroller);
    if (place && now - place.jumpedAt < CONFIG.STAY) place.jumpedAt = now;
    else store.set(scroller, { top: from, jumpedAt: now, address: Drawings.address() });
  }

  /** Go back. The way back then leads to where the user just was. @param {Element} scroller */
  function go(scroller) {
    const place = find(scroller);
    if (!place) return;
    const { top } = place;
    store.set(scroller, { top: scroller.scrollTop, jumpedAt: -Infinity, address: Drawings.address() });
    scroller.scrollTo({ top, behavior: 'instant' });
  }

  /** Whether a scroll position shows mostly other content than now. @param {Element} scroller @param {number} top */
  const isFar = (scroller, top) => Math.abs(scroller.scrollTop - top) > scroller.clientHeight * 0.75;

  /** The scroll position to go back to; null if there is none or it is on screen. @param {Element} scroller */
  function get(scroller) {
    const place = find(scroller);
    return place && isFar(scroller, place.top) ? place.top : null;
  }

  return { jumped, go, get };
})();
