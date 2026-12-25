// The small map at the bottom right of a PC screen (D-212): the whole map in its owners' colours, the
// fog of war, capitals, the player's armies and enemies in sight, and a frame around what the big map
// shows. A click or drag moves the big map there. It draws the big map's own shapes (<use>).

import { atWar } from "../../engine/index.js";
import { provinceFill } from "../map/mapSvg.js";

/** Redrawn at most this often: armies move slowly on so small a map. */
const EVERY_MS = 500;

/**
 * What the small map shows, as plain facts.
 * @param {{world: any, state: any, realmId: string}} o
 */
export function minimapInfo({ world, state, realmId }) {
  const fills = Object.fromEntries(world.provinceIds.map((id) => [id, provinceFill(world, state.provinces[id].owner, state.sight?.[id] === "none")]));
  const spots = (test) => [...new Set(Object.values(state.armies).filter((a) => a.role === "field" && test(a.owner)).map((a) => a.location))].sort();
  return { fills, own: spots((r) => r === realmId), hostile: spots((r) => r !== realmId && atWar(state, realmId, r)) };
}

/** Its markup. @param {any} model  ui/map/mapSvg.js createMapModel */
export function minimapSvg({ fills, own, hostile }, model) {
  const { width, height } = model.proj;
  const seat = Object.fromEntries(model.mapData.provinces.map((p) => [p.id, model.proj.toXY(p.lon, p.lat)]));
  const dots = (ids, cls) => ids.filter((id) => seat[id]).map((id) => `<circle class="${cls}" cx="${seat[id][0].toFixed(0)}" cy="${seat[id][1].toFixed(0)}" r="${(width / 62).toFixed(0)}"/>`).join("");
  return `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true"><g fill-rule="evenodd" stroke="#3b2f1e" stroke-opacity="0.45" stroke-width="0.5">${model.provinces.map((p) => `<use href="#shape-${p.id}" fill="${fills[p.id]}"/>`).join("")}</g>${dots(hostile, "mini-foe")}${dots(own, "mini-own")}</svg>`;
}

/**
 * @param {HTMLElement} el
 * @param {{map: any, world: any, realmId: string, getState: () => any}} o  map: the mounted big map
 */
export function mountMinimap(el, { map, world, realmId, getState }) {
  const { width, height } = map.model.proj;
  el.innerHTML = `<div class="mini-map"></div><div class="mini-view"></div>`;
  el.style.aspectRatio = `${width} / ${height}`;
  el.hidden = false; // styles.css shows it only where there is room
  const pic = /** @type {HTMLElement} */ (el.firstElementChild), frame = /** @type {HTMLElement} */ (el.lastElementChild);
  let html = "";
  let at = -Infinity;
  function refresh() {
    if (performance.now() - at < EVERY_MS) return;
    at = performance.now();
    const next = minimapSvg(minimapInfo({ world, state: getState(), realmId }), map.model);
    if (next !== html) { html = next; pic.innerHTML = next; }
  }
  /** The frame, in per cent of the small map: moving it draws nothing else anew. @param {[number, number, number, number]} area */
  function setView([x, y, w, h]) {
    const cut = (v) => Math.max(0, Math.min(100, v * 100));
    const [l, t, r, b] = [cut(x / width), cut(y / height), cut((x + w) / width), cut((y + h) / height)];
    frame.style.cssText = `left:${l.toFixed(1)}%;top:${t.toFixed(1)}%;width:${(r - l).toFixed(1)}%;height:${(b - t).toFixed(1)}%`;
  }
  const go = (e) => {
    const r = el.getBoundingClientRect();
    map.lookAt(((e.clientX - r.left) / r.width) * width, ((e.clientY - r.top) / r.height) * height);
  };
  let frameId = 0;
  el.addEventListener("pointerdown", (e) => { if (e.button) return; el.setPointerCapture(e.pointerId); go(e); });
  el.addEventListener("pointermove", (e) => {
    if (!el.hasPointerCapture(e.pointerId) || frameId) return;
    frameId = requestAnimationFrame(() => { frameId = 0; go(e); });
  });
  refresh();
  setView(map.view());
  return { refresh, setView };
}
