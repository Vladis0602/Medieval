// Crossing the sea (stage 4 of the naval layer, D-198): the way of an army over water, next to its way by
// land (routePreview.js), and what an army does that boards or sails. crossingInfo() and wayInfo() gather
// the facts from the engine, the *Html functions word them; all pure. Shared by both layouts.

import { armyAnywhere, planMove, canEnter, atWar, comeAshore, boardingMs, fleetsIn, heldShore, hunters, landingHours, openShore, planCrossing, planVoyage, shipCount, sunkShare, voyageZone } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { seaWay } from "../../engine/voyages.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { shipsIn } from "../map/fleets.js";
import { cachedForecast, forecastHtml, forecastInfo } from "./forecast.js";
import { refusal } from "./refusal.js";
import { lossesThere } from "./losses.js";
import { arrivalText, roughHours, routeDetailsHtml, routePreviewInfo, routeTooltipHtml } from "./routePreview.js";

/** With a road there too, ships are proposed only if they take at most this share of its time: they cost gold. */
const SEA_WORTH = 0.75;

const seaName = (world, z) => world.seas.zones[z]?.name ?? z;

/**
 * An army's way to a coast by ship: a crossing from land, or another landing for one at sea.
 * `via`: the stops of its way to the ships (D-299). Null when there is nothing to show: no coast, not the player's army, or on its way there already.
 */
export function crossingInfo(armyId, provinceId, ctx, via = undefined) {
  const { world, engine, state, playerId } = ctx;
  const { rules } = engine;
  const me = state.players?.[playerId]?.realmId;
  const a = armyAnywhere(state, armyId);
  if (!a || a.owner !== me || a.role !== "field" || !world.seas?.ofProvince?.[provinceId]) return null;
  const v = state.voyages?.[armyId];
  if ((!via || v) && (v ? v.dest : state.embarks?.[armyId]?.dest) === provinceId) return null;
  const type = v ? "RedirectVoyage" : "Embark";
  const problem = refusal(type, { armyId, provinceId, ...(!v && via?.length && { via }) }, ctx);
  if (problem?.code === "AlreadyThere") return null;
  const name = world.provinces[provinceId].name;
  const base = { sea: true, type, provinceId, provinceName: name, sideName: name, target: provinceId, road: null, point: null, blocked: problem?.reason ?? null, code: problem?.code ?? null, path: [], zones: [], back: false, hours: null, steps: [], warnings: [], ...(via && { via }) };
  const plan = problem?.code === "NotEnoughResources" || !problem ? (v ? planVoyage(rules, world, state, v, provinceId) : planCrossing(rules, world, state, a, provinceId, { via })) : null;
  if (!plan) return base;
  const shore = openShore(rules, state, me, provinceId);
  // The zones it still comes to; for one at sea also the one it is in.
  const zones = v ? [v.leg && !world.seas.zones[v.leg.to] ? v.at : v.leg?.to ?? v.at, ...plan.path] : plan.path;
  const forecast = forecastInfo(cachedForecast(rules, world, state, armyId, { province: provinceId, road: null, landing: shore, sea: [...new Set(zones)].at(-1) }), { world, state, rules });
  const hours = (t) => (t - state.time) / MS_PER_HOUR;
  return {
    ...base, zones: [...new Set(zones)], back: v ? plan.back > 0 : false, line: [...plan.path, provinceId], shore, held: heldShore(world, state, me, provinceId, zones.at(-1)) !== null, landing: landingHours(rules, world, state, a, provinceId, zones.at(-1)), forecast,
    path: plan.march?.path ?? [], port: v ? "" : world.provinces[plan.port].name, portId: v ? null : plan.port, march: plan.march ? hours(plan.boardAt) : 0, boarding: boardingMs(rules, state) / MS_PER_HOUR,
    supply: Object.values(lossesThere(a, provinceId, v ? state.time + plan.hours * MS_PER_HOUR : plan.arriveAt, ctx)).filter(Boolean),
    ashore: shore ? ashoreFacts(rules, world, state, me, provinceId) : null,
    hours: v ? plan.hours : hours(plan.arriveAt), eta: v ? state.time + plan.hours * MS_PER_HOUR : plan.arriveAt, cost: v ? 0 : plan.cost, danger: dangerOn(new Set(zones), v ? v.at : plan.port, a, ctx),
  };
}

/** How badly it fights after a landing, and for how long. */
function ashoreFacts(rules, world, state, me, pid) {
  const { damage, until } = comeAshore(rules, world, state, me, pid);
  return { damage, hours: (until - state.time) / MS_PER_HOUR };
}

/** Hostile fleets known on the way, what they would do, and who sails along. */
function dangerOn(zones, start, army, { world, engine, state }) {
  const escort = fleetsIn(state, start).filter((f) => f.owner === army.owner && f.task === "escort").reduce((s, f) => s + shipsIn(f.ships, f.lost), 0);
  const foes = [...zones].map((z) => ({ z, fleets: hunters(state, z, army.owner) })).filter((x) => x.fleets.length);
  const worst = foes.sort((x, y) => sunkShare(engine.rules, y.fleets) - sunkShare(engine.rules, x.fleets))[0];
  return {
    escort, unseen: [...zones].filter((z) => state.seaSeen && !state.seaSeen.includes(z)).map((z) => seaName(world, z)),
    foes: foes.map(({ z, fleets }) => ({ sea: seaName(world, z), ships: Math.round(fleets.reduce((s, f) => s + shipCount(f.ships), 0)) || 1, who: [...new Set(fleets.map((f) => world.realms[f.owner]?.name ?? f.owner))].join(" and ") })),
    sunk: worst ? sunkShare(engine.rules, worst.fleets) : 0,
  };
}

/**
 * How an army gets to a target: by land, or by ship if there is no road or the sea is much quicker.
 * `by` is the player's own choice. The other way is told in `other`, if there is one.
 * @param {"land"|"sea"|null} [by]
 */
export function wayInfo(armyId, target, ctx, by = null) {
  if (ctx.state.voyages?.[armyId]) return target?.province ? crossingInfo(armyId, target.province, ctx) : null;
  const land = routePreviewInfo(armyId, target, ctx);
  const sea = target?.province ? crossingInfo(armyId, target.province, ctx, target.via) : null;
  // Who chose the ship is never sent by land instead: he is told why not (D-296).
  if (by === "sea" && land && (!sea || sea.hours === null)) return sea ? { ...sea, provinceName: land.provinceName } : { ...land, blocked: "Ships can only land on a coast" };
  if (!sea) return land;
  // A Port that is missing is worth telling only where no road leads either; land at peace stays closed by sea too.
  if (sea.hours === null) return land && (!land.blocked || sea.code !== "NoPort") ? land : land ? { ...sea, provinceName: land.provinceName } : null;
  if (!land) return by === "sea" ? sea : null; // it is there, or on its way by road
  if (land.blocked) return sea;
  // Stops over land mean a way by land, unless the last one is the Port it would sail from.
  const last = target.via?.at(-1);
  const quick = !sea.blocked && (last === undefined || last === sea.portId || land.ask) && (land.ask || (!sea.danger.foes.length && sea.hours <= land.hours * SEA_WORTH)); // and rather by ship than through hostile land
  const [way, other] = (by ? by === "sea" : quick) ? [sea, land] : [land, sea];
  return { ...way, by: way === sea ? "sea" : "land", other: { by: way === sea ? "land" : "sea", hours: other.hours } };
}

const list = (names) => new Intl.ListFormat("en").format(names);

/** What waits on the way. */
function dangerHtml(d) {
  const warn = (text) => `<br><span class="warn">${icon("warning")} ${esc(text)}</span>`;
  const unseen = d.unseen.length ? `<br><span class="muted">You can't see who is in the ${esc(list(d.unseen))}.</span>` : "";
  const escort = d.escort ? `<br>${icon("anchor")} ${d.escort} ${d.escort === 1 ? "ship sails" : "ships sail"} along as escort` : "";
  if (!d.foes.length) return escort + unseen;
  const who = list(d.foes.map((f) => `${f.ships} ${f.ships === 1 ? "ship" : "ships"} of ${f.who} in the ${f.sea}`));
  return `${escort}${warn(`Hostile fleets on the way: ${who}. ${d.escort ? "If your escort loses, they" : "They"} sink about ${Math.round(d.sunk * 100)}% of the army and turn it back`)}${unseen}`;
}

/** When it arrives and what happens on the way, for the tooltip and the card. */
function crossingHtml(r, full) {
  const stages = [r.march > 0 && `march to ${esc(r.port)} ${roughHours(r.march)}`, r.type === "Embark" && `board ${r.march > 0 ? "" : `in ${esc(r.port)} `}${roughHours(r.boarding)}`,
    `sail ${roughHours(Math.max(0, r.hours - r.march - (r.type === "Embark" ? r.boarding : 0) - r.landing))}`, `land ${roughHours(r.landing)}`].filter(Boolean).join(" → ");
  const price = r.cost ? ` · ${icon("gold")} ${r.cost} for the ships` : "";
  const fights = ["battle", "unknown"].includes(r.forecast?.kind);
  const shore = r.shore && (full || fights) ? `<br><span class="muted">Open shore, no Port: landing is slow${fights ? `, and your army fights at ${Math.round(r.ashore.damage * 100)}% until it is in order again, ${roughHours(r.ashore.hours)} after it lands` : ""}.</span>` : "";
  const met = r.held ? `<br><span class="warn">${icon("warning")} They hold the shore there: the battle is fought before you reach the city</span>` : "";
  return `${arrivalText(r.hours, r.eta)}${price}<br><span class="muted">${stages}</span>${shore}${met}${dangerHtml(r.danger)}${(r.supply ?? []).map((w) => `<br><span class="warn">${icon("warning")} ${esc(w)}</span>`).join("")}${forecastHtml(r.forecast, { full })}`;
}

/** Tooltip block over a province with an own army selected (PC). */
export function wayTooltipHtml(r) {
  if (!r.sea) return routeTooltipHtml(r) + otherHtml(r);
  if (r.blocked) return `<div class="route-tip blocked">Can't ${r.type === "Embark" ? "cross" : "sail"} to ${esc(r.provinceName)}: ${esc(r.blocked)}</div>`;
  return `<div class="route-tip"><strong class="route-verb">Right-click: ${r.type === "Embark" ? "cross the sea to" : "land in"} ${esc(r.provinceName)}</strong><br>${crossingHtml(r, false)}</div>${otherHtml(r)}`;
}

/** "By ship: 20 h", when the tooltip tells of the road. */
const otherHtml = (r) => (r.other && !r.blocked ? `<p class="tip-note muted">${r.other.by === "sea" ? "By ship" : "By land"}: ${roughHours(r.other.hours)}. Choose with Move (M).</p>` : "");

/** The same in the army bar's card. */
export const wayDetailsHtml = (r) => (r.sea ? (r.hours === null ? "" : crossingHtml(r, true)) : routeDetailsHtml(r));

/** The two ways as buttons, if there are two. */
export function waySwitchHtml(r) {
  if (!r?.other) return "";
  const btn = (by, glyph, text) => `<button type="button" class="btn btn-secondary" data-by="${by}" aria-pressed="${r.by === by}">${icon(glyph)} ${text} <span class="muted">${roughHours(r.by === by ? r.hours : r.other.hours)}</span></button>`;
  return `<div class="army-choice" role="group" aria-label="By land or by sea">${btn("land", "road", "By land")}${btn("sea", "ship", "By ship")}</div>`;
}

/**
 * The voyage before an army of the player's that marches to its ships or boards them: the Port, the seas and the
 * coast it lands on, and when it arrives. Null for one without such an order, or when the way is closed now.
 * @returns {{port: string, line: string[], etaAt: number|null}|null}
 */
export function voyageAhead(a, { world, engine, state }) {
  const { rules } = engine, e = state.embarks?.[a.id];
  const way = e && canEnter(state, a.owner, e.dest) ? seaWay(rules, world, state, a, e.port, e.dest) : null;
  if (!way) return null;
  const inPort = a.move ? planMove(rules, world, state, a, state.time, { province: e.port })?.arriveAt ?? null : state.time;
  const sails = e.boardedAt ?? (inPort === null ? null : inPort + boardingMs(rules, state));
  return { port: e.port, line: [...way.path, e.dest], etaAt: sails === null ? null : sails + (way.hours + way.land) * MS_PER_HOUR };
}

/** What an army does that is ordered to cross, or at sea: {text, etaAt}, or null for one on dry land. */
export function crossingStatus(a, { world, engine, state, playerId }) {
  const { rules } = engine;
  const name = (pid) => world.provinces[pid]?.name ?? pid;
  const v = state.voyages?.[a.id];
  if (v) {
    const zone = seaName(world, voyageZone(world, v, state.time));
    if (!v.dest) return { text: `At sea in the ${zone}`, etaAt: null };
    const lands = v.leg?.to === v.dest;
    const etaAt = lands ? v.leg.arriveAt : v.leg ? state.time + (planVoyage(rules, world, state, v, v.dest)?.hours ?? 0) * MS_PER_HOUR : null;
    return { text: v.retreat ? `Turning back to ${name(v.dest)}` : !v.leg ? `Waiting in the ${zone} while the escort fights` : `${lands ? "Landing in" : "Sailing to"} ${name(v.dest)}`, etaAt };
  }
  const e = state.embarks?.[a.id];
  if (!e || a.owner !== state.players?.[playerId]?.realmId) return null;
  const etaAt = voyageAhead(a, { world, engine, state })?.etaAt ?? null;
  return a.move ? { text: `Marching to the Port of ${name(e.port)}, then by ship to ${name(e.dest)}`, etaAt }
    : { text: `Boarding in ${name(e.port)} for ${name(e.dest)}${e.boardedAt ? `, sails in ${roughHours((e.boardedAt - state.time) / MS_PER_HOUR)}` : ""}`, etaAt };
}

/** Hostile armies seen at sea off the realm's coasts: [{id, zone, name}]. */
export function landingThreats({ world, state, playerId }) {
  const me = state.players[playerId].realmId;
  return Object.values(state.voyages ?? {}).filter((v) => atWar(state, me, v.owner)).map((v) => ({ id: v.id, zone: voyageZone(world, v, state.time), name: world.realms[v.owner]?.name ?? v.owner }))
    .filter((t) => world.seas.zones[t.zone]?.coasts.some((pid) => state.provinces[pid].owner === me));
}
