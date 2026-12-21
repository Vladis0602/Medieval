// Route preview for a march (M5, GDD §21, D-095): before the player confirms a Move or Redirect,
// show the route, how long it takes and what to watch out for. PC: hovering a province with an
// own army selected (tooltip + line on the map), right-click confirms. Mobile: tapping the target
// (army section of the panel + line on the map), Move confirms. Shared by both layouts.
//
// Everything comes from the engine: whether the order would be accepted (engine.checkOrder) and
// the route with arrival times, seasons and weather attrition (previewRoute). Supply warnings
// join with supply in M6.

import { previewRoute, routeStarts, seasonAt } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "./provinceInfo.js";

/**
 * Rough duration for screens that update while the game runs: whole hours under two days, then
 * days and hours. Coarse on purpose, so the text (and the panel's buttons) rarely change.
 * @param {number} h
 */
export function roughHours(h) {
  if (h < 1) return "under 1 h";
  if (h < 48) return `${Math.round(h)} h`;
  const total = Math.round(h); // round first, so 167.6 h reads "7 d", not "6 d 24 h"
  const d = Math.floor(total / 24);
  const rest = total - d * 24;
  return rest ? `${d} d ${rest} h` : `${d} d`;
}

/**
 * @typedef {object} RoutePreview
 * @property {"Move"|"Redirect"} type
 * @property {string} provinceId
 * @property {string} provinceName
 * @property {string|null} blocked   the engine's reason the order would be refused
 * @property {string[]} path          provinces from where the route starts to the destination
 * @property {number|null} hours      march length from now
 * @property {{province: string, name: string, hours: number}[]} steps   each province entered, hours from now
 * @property {string[]} warnings
 */

/**
 * Preview of marching `armyId` to `provinceId`, or null when there is nothing to preview (not the
 * player's army, or the army already stands there or is already going there).
 * @param {string} armyId
 * @param {string|null} provinceId
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @returns {RoutePreview|null}
 */
export function routePreviewInfo(armyId, provinceId, { world, engine, state, playerId }) {
  const a = state.armies?.[armyId];
  const realmId = state.players?.[playerId]?.realmId;
  if (!a || !provinceId || a.owner !== realmId || !world.provinces[provinceId]) return null;
  if (provinceId === (a.move ? a.move.dest : a.location)) return null;
  const now = state.time;
  const type = a.move ? "Redirect" : "Move";
  const name = (pid) => world.provinces[pid]?.name ?? pid;
  const problem = engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: now, type, payload: { armyId, provinceId } }); // null = accepted
  const base = { type, provinceId, provinceName: name(provinceId), blocked: problem ? problem.reason : null, path: [], hours: null, steps: [], warnings: [] };
  if (problem) return base;
  const p = previewRoute(engine.rules, world, state, a, routeStarts(a, now), provinceId);
  if (!p) return { ...base, blocked: "No route" };
  const steps = p.steps.map((s) => ({ province: s.province, name: name(s.province), hours: (s.arriveAt - now) / MS_PER_HOUR }));
  return { ...base, path: p.path, hours: (p.arriveAt - now) / MS_PER_HOUR, steps, warnings: routeWarnings(world, state, a, p, seasonAt(engine.rules.terrain, now, world.scenario.startSeason)) };
}

/**
 * What to watch out for on a route: weather attrition outside the realm's land, a season change
 * on the way, and leaving the realm's own land. Supply comes with M6.
 */
function routeWarnings(world, state, army, p, seasonNow) {
  const out = [];
  const worst = new Map();
  for (const s of p.steps) {
    if (s.attritionPctPerHour > (worst.get(s.province)?.attritionPctPerHour ?? 0)) worst.set(s.province, s);
  }
  for (const s of worst.values()) {
    out.push(`Loses ${s.attritionPctPerHour.toFixed(1)}% strength per hour in ${world.provinces[s.province]?.name ?? s.province} (${s.season})`);
  }
  const seasons = [...new Set(p.steps.map((s) => s.season))];
  for (const s of seasons) if (s !== seasonNow) out.push(`${label(s)} begins on the way: marching speeds change`);
  const foreign = p.steps.filter((s) => state.provinces[s.province]?.owner !== army.owner).map((s) => world.provinces[s.province]?.name ?? s.province);
  if (foreign.length) out.push(`Leaves your land: ${foreign.join(", ")}`);
  return out;
}

/**
 * Tooltip block shown above the province summary while an own army is selected (PC).
 * @param {RoutePreview} r
 */
export function routeTooltipHtml(r) {
  const verb = r.type === "Redirect" ? "Redirect" : "Move";
  if (r.blocked) return `<div class="route-tip blocked">Can't march to ${esc(r.provinceName)}: ${esc(r.blocked)}</div>`;
  const warn = r.warnings.map((w) => `<br><span class="warn">⚠ ${esc(w)}</span>`).join("");
  return `<div class="route-tip"><strong class="route-verb">Right-click: ${verb} to ${esc(r.provinceName)}</strong>
<br>${roughHours(r.hours)} · ${r.steps.length} ${r.steps.length === 1 ? "step" : "steps"}${warn}</div>`;
}

/**
 * The route block inside the army section's Move / Redirect option (both layouts).
 * @param {RoutePreview} r
 */
export function routeDetailsHtml(r) {
  if (r.blocked || !r.steps.length) return "";
  const via = r.steps.slice(0, -1).map((s) => `${esc(s.name)} (${roughHours(s.hours)})`).join(" → ");
  const warn = r.warnings.map((w) => `<br><span class="warn">⚠ ${esc(w)}</span>`).join("");
  return `<br><span class="muted">${roughHours(r.hours)}${via ? ` · via ${via}` : ""}</span>${warn}`;
}
