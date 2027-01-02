// Who owns which province, and the colours of the provinces: by realm, or those of a map mode (D-110).

import { provinceFill } from "./mapSvg.js";

/** While the game runs, a map mode's colours are worked out this often (real time). */
const FILLS_MS = 1000;

/**
 * @param {SVGSVGElement} svg  the base map
 * @param {{model: any, world: any, view: any, fog: any}} o
 */
export function createProvinceColours(svg, { model, world, view, fog }) {
  const uses = new Map([.../** @type {any} */ (svg.querySelectorAll("use.province"))].map((el) => [el.dataset.province, el]));
  const owners = Object.fromEntries(model.provinces.map((p) => [p.id, view.provinces[p.id]?.owner]));
  /** @type {null|((state: any) => Record<string, string>)} the map mode's colours; null = realms */
  let fillsFor = null;
  let fillsAt = -Infinity;
  function paint(state) {
    fillsAt = performance.now();
    const fills = fillsFor?.(state);
    for (const [id, el] of uses) {
      const next = fills?.[id] ?? provinceFill(world, state.provinces[id]?.owner);
      if (el.getAttribute("fill") !== next) el.setAttribute("fill", next);
    }
  }
  return {
    /** @param {string} id */
    owner: (id) => owners[id],
    /** Colour the provinces another way, or by realm with null. @param {typeof fillsFor} fn @param {any} state */
    setFills(fn, state) {
      fillsFor = fn;
      svg.querySelector("g.edges").style.display = fn ? "none" : ""; // the realms' own colours
      svg.querySelector("g.season").style.display = fn ? "none" : ""; // nothing that changes what a colour means
      paint(state);
      fog.setThin(Boolean(fn));
    },
    /** @param {any} next @returns {boolean} did a province change hands? */
    update(next) {
      let changed = false;
      for (const { id } of model.provinces) {
        const owner = next.provinces[id]?.owner;
        if (owner === owners[id]) continue;
        owners[id] = owner;
        changed = true;
      }
      if (changed || (fillsFor && performance.now() - fillsAt > FILLS_MS)) paint(next);
      return changed;
    },
  };
}
