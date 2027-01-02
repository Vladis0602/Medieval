// Route preview for a march (M5, GDD §21, D-095): before the player confirms a Move or Redirect,
// show the route, how long it takes and what to watch out for. PC: hovering a province with an
// own army selected (tooltip + line on the map), right-click confirms. Mobile: tapping the target
// (the army bar's confirm card + line on the map), Move confirms. Shared by both layouts.
//
// Everything comes from the engine: whether the order would be accepted (engine.checkOrder) and
// the route with arrival times, seasons and losses to hunger and weather (previewMove, D-117). A target is a province, or a point on a road to stop at (D-097).

import { icon } from "../parts/icons.js";
import { canonPoint, isSea, enemyLand, forcedCost, hostile, previewMove, seasonAt, samePoint, pointSide, fortsOnWay, stopProvinces, stormHours } from "../../engine/index.js";
import { forecastInfo, forecastHtml, cachedForecast } from "./forecast.js";
import { targetPayload, roadKey } from "../map/roads.js";
import { endName, roadName } from "../parts/roadNames.js";
import { borderFortName, fortText } from "../parts/borderForts.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "../html.js";
import { ADD_HINT } from "../parts/aimBar.js";
import { formatGameTime, plural } from "../format.js";
import { lossesThere, lossText } from "./losses.js";
import { lastSeenIn } from "./sight.js";

/** How long it takes and when that is, the same for armies, ships and groups: "15 h · arrives Day 15 · 15:02". */
export const arrivalText = (hours, eta) => `${roughHours(hours)} · arrives ${formatGameTime(eta)}`;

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

/** The stops of a way the player draws himself (D-275, D-299), and the button for more. @param {any[]|null} via  the stops before the last one; null: none set yet @param {boolean} [adding] */
export const routeStopsHtml = (via, adding = false) => `<p class="route-stops muted">${via ? `${icon("flag")} Your own way: ${plural(via.length + 1, "stop", "stops")}. ` : ""}<button type="button" class="btn btn-secondary" data-add-stop aria-pressed="${adding}" data-hint="${ADD_HINT}">Add stop</button>${
  via ? ` <button type="button" class="btn btn-secondary" data-drop-stop>Take back the last</button>` : ""}</p>`;

/** "about 5%" or "under 1%". */
export const strengthPct = (pct) => (pct < 1 ? "under 1%" : `about ${Math.round(pct)}%`);

/**
 * @typedef {object} RoutePreview
 * @property {"Move"|"Redirect"} type
 * @property {string} provinceId      the target province (a road point's: the side it is on)
 * @property {string} provinceName    "Westmarch", or "the road from Westmarch to Greenwood"
 * @property {{a: string, b: string, f: number}|null} road   a road target, or null
 * @property {string} fort            the border fort at a road target, or ""
 * @property {{point: any, name: string}|null} [barred]  the first hostile manned border fort on the way (D-208)
 * @property {string} sideName        the target province's name; null on a shore, which has no other side
 * @property {string} target          the Move button's data-target: a province id, or "road:" + roadKey
 * @property {string|null} blocked   the engine's reason the order would be refused
 * @property {string[]} path          provinces from where the route starts to the destination
 * @property {number|null} hours      march length from now
 * @property {{province: string, name: string, hours: number}[]} steps   each province entered, hours from now
 * @property {string[]} warnings
 * @property {string[]} [notes]       those of them that only explain: the tooltip leaves them out
 * @property {number} [eta]           the time of arrival, in game ms
 * @property {number} [startAt]       when it is at path[0]
 * @property {number[]} [times]       when at each later city, and at the road point
 * @property {string[]} [via]         the stops the player set (D-275)
 * @property {boolean} [ask]          it leads through hostile land and nobody said so: the player confirms it
 * @property {number} [forcedPct]     what a forced march there costs, in % of its strength (D-177)
 * @property {ReturnType<typeof forecastInfo>} [forecast]  the battle forecast when hostile troops are there (D-101)
 */

/**
 * Preview of marching `armyId` to a target, or null when there is nothing to preview (not the
 * player's army, or the army already stands there or is already going there).
 * @param {string} armyId
 * @param {string|{province?: string, road?: {a: string, b: string, f: number}}|null} target  a province id, or {province} / {road}
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @param {{again?: boolean}} [o]  again: also when it is on its way there already
 * @returns {RoutePreview|null}
 */
export function routePreviewInfo(armyId, target, { world, engine, state, playerId }, { again = false } = {}) {
  const t = typeof target === "string" ? { province: target } : target;
  const a = state.armies?.[armyId];
  const realmId = state.players?.[playerId]?.realmId;
  const road = t?.road ?? null;
  const provinceId = road ? pointSide(road) : t?.province;
  if (!a || !provinceId || a.owner !== realmId || !world.provinces[provinceId]) return null;
  if (!t.via?.length && !((again || t.via) && a.move) && alreadyThere(a, road, provinceId)) return null;
  const now = state.time;
  const type = a.move ? "Redirect" : "Move";
  const name = (pid) => world.provinces[pid]?.name ?? pid;
  const via = t.via?.length ? { via: t.via } : {};
  const payload = { armyId, ...targetPayload({ ...(road ? { road } : { province: provinceId }), ...via }) };
  const problem = engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: now, type, payload }); // null = accepted
  const base = {
    type, provinceId, road, target: road ? `road:${roadKey(road)}` : provinceId,
    fort: fortText(engine.rules, world, state, road),
    provinceName: road && fortText(engine.rules, world, state, road) ? `the ${fortText(engine.rules, world, state, road)}` : road ? roadName(world, road) : name(provinceId),
    sideName: road && isSea(world, canonPoint(road).b) ? null : name(provinceId),
    blocked: problem ? problem.reason : null, path: [], point: null, hours: null, steps: [], warnings: [], ...via,
  };
  if (problem) return base;
  const engineTarget = { ...(road ? { province: road.a, toward: road.b, frac: road.f } : { province: provinceId }), ...via };
  const p = previewMove(engine.rules, world, state, a, now, engineTarget);
  if (!p) return { ...base, blocked: "No route" };
  const steps = p.steps.map((s) => ({ province: s.province, name: name(s.province), hours: (s.arriveAt - now) / MS_PER_HOUR }));
  if (road) steps.push({ province: provinceId, name: base.provinceName, hours: (p.arriveAt - now) / MS_PER_HOUR });
  // Where the line on the map ends: the road point (for a city target, the last city).
  // A manned border fort on the way is fought for first.
  const [bar] = fortsOnWay(state, a, p.path, road, (x, y) => hostile(state, x, y));
  const barred = bar ? { point: bar.point, name: `${borderFortName(engine.rules, bar.level)} on the road from ${name(bar.provinceId)} to ${endName(world, bar.to)}`, hours: stormHours(engine.rules, state, bar.level) } : null;
  const forecast = forecastInfo(cachedForecast(engine.rules, world, state, armyId, bar ? { province: pointSide(bar.point), road: bar.point } : { province: provinceId, road }), { world, state, rules: engine.rules, raiding: Boolean(a.raiding) });
  const lost = lastSeenIn(provinceId, { world, view: state }).filter((s) => hostile(state, realmId, s.owner))
    .map((s) => `Last seen there ${s.ago}: ${s.size} of ${s.ownerName}`);
  const forcedPct = forcedCost(engine.rules, world, state, a, now, p);
  const { soon } = lossesThere(a, provinceId, p.arriveAt, { world, engine, state });
  const bars = barred ? [`The ${barred.name} is manned and bars the way: ${roughHours(barred.hours)} to prepare the storm, then a battle`] : [];
  // Nobody told it to go through hostile land, but the road leads nowhere else (D-275).
  const told = new Set((t.via ?? []).flatMap(stopProvinces));
  const through = p.hostile ? [...new Set(p.path.slice(1))].filter((pid) => enemyLand(state, realmId, pid) && !told.has(pid)).map(name) : [];
  if (through.length) bars.unshift(`The only way by land goes through enemy land: ${through.join(", ")}`);
  const notes = routeNotes(engine.rules, world, state, a, p, seasonAt(engine.rules.terrain, now, world.scenario.startSeason));
  return { ...base, notes, ask: through.length > 0, eta: p.arriveAt, startAt: p.startAt, times: [...p.steps.map((s) => s.arriveAt), ...(road ? [p.arriveAt] : [])], forcedPct, barred, path: p.path, point: road, hours: (p.arriveAt - now) / MS_PER_HOUR, steps, warnings: [...bars, ...lost, ...hungerOnWay(world, p), ...notes, ...(soon ? [soon] : [])], forecast };
}

/** Is the army already at (or on its way to) the target? */
function alreadyThere(a, road, provinceId) {
  if (road) return (!a.move && samePoint(a.road, road)) || samePoint(goingTo(a), road);
  if (a.move) return !goingTo(a) && a.move.dest === provinceId;
  return !a.road && a.location === provinceId;
}

/** The road point a moving army is marching to, or null (it marches to a city). */
function goingTo(army) {
  const m = army.move;
  if (!m) return null;
  if (m.point) return m.point;
  const leg = m.leg;
  return !m.path.length && leg && leg.toFrac > 0 && leg.toFrac < 1 ? { a: leg.a, b: leg.b, f: leg.toFrac } : null;
}

/** Strength lost to hunger and weather in each province entered. */
const hungerOnWay = (world, p) => p.steps.map((s) => lossText(s.losses, `in ${world.provinces[s.province]?.name ?? s.province} (${s.season})`)).filter(Boolean);

/** Good to know, and in the time of arrival already: a season change on the way, leaving the realm's own land, slower going. */
function routeNotes(rules, world, state, army, p, seasonNow) {
  const out = [];
  const seasons = [...new Set(p.steps.map((s) => s.season))];
  for (const s of seasons) if (s !== seasonNow) out.push(`${label(s)} begins on the way: marching speeds change`);
  const foreign = p.steps.filter((s) => state.provinces[s.province]?.owner !== army.owner).map((s) => world.provinces[s.province]?.name ?? s.province);
  if (foreign.length) out.push(`Leaves your land: ${foreign.join(", ")}`);
  if (p.steps.some((s) => enemyLand(state, army.owner, s.province))) out.push(`Marches ${Math.round((1 - rules.terrain.movement.enemyLand) * 100)}% slower in enemy land (already counted)`);
  return out;
}

/**
 * Tooltip block shown above the province summary while an own army is selected (PC).
 * @param {RoutePreview} r
 */
export function routeTooltipHtml(r) {
  const forced = r.forcedPct > 0 ? `<br><span class="warn">${icon("warning")} Forced march: costs ${strengthPct(r.forcedPct)} of its strength</span>` : ""; // the bar says it beside its switch
  const verb = r.type === "Redirect" ? "Redirect" : "Move";
  if (r.blocked) return `<div class="route-tip blocked">Can't march to ${esc(r.provinceName)}: ${esc(r.blocked)}</div>`;
  const warn = r.warnings.filter((w) => !r.notes?.includes(w)).map((w) => `<br><span class="warn">${icon("warning")} ${esc(w)}</span>`).join("");
  const when = r.eta === undefined ? roughHours(r.hours) : arrivalText(r.hours, r.eta);
  if (r.road) {
    return `<div class="route-tip"><strong class="route-verb">Right-click: ${r.fort ? "Man" : `${verb} and hold`} ${esc(r.provinceName)}</strong>
<br>${when}${r.sideName ? `<br>Stops on ${esc(r.sideName)}'s side of the border` : ""}${forced}${warn}${forecastHtml(r.forecast)}</div>`;
  }
  return `<div class="route-tip"><strong class="route-verb">Right-click: ${verb} to ${esc(r.provinceName)}</strong>
<br>${when}${forced}${warn}${forecastHtml(r.forecast)}</div>`;
}

/**
 * The route block in the army bar's confirm card (both layouts).
 * @param {RoutePreview} r
 */
export function routeDetailsHtml(r) {
  if (r.blocked || !r.steps.length) return "";
  const via = r.steps.slice(0, -1).map((s) => `${esc(s.name)} (${roughHours(s.hours)})`).join(" → ");
  const warn = r.warnings.map((w) => `<br><span class="warn">${icon("warning")} ${esc(w)}</span>`).join("");
  return `<br><span class="muted">${r.eta === undefined ? roughHours(r.hours) : arrivalText(r.hours, r.eta)}${via ? ` · via ${via}` : ""}</span>${warn}${forecastHtml(r.forecast, { full: true })}`;
}
