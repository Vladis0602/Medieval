// Not walking into a lost battle (D-272). Every battle in a city is fought in the open, also beside its garrison: walls
// only help a garrison that is alone (GDD §10). So an army that would lose has no business there, and leaves the
// walls to the garrison. General.js asks here before it sends an army anywhere, turns back those on their way into
// a stronger enemy, by land and by sea, and gives the armies at home the order to slip away from one.
// Armies meet on the roads too (D-331): an enemy coming the other way counts like one in the town ahead.

import { allied, atWar } from "../engine/diplomacy.js";
import { forecastBattle } from "../engine/forecast.js";
import { fortPoint } from "../engine/borderForts.js";
import { armyStarts, nearestHome, planMove } from "../engine/movement.js";
import { canonPoint, legFraction, pointSide, samePoint, trackOn } from "../engine/roads.js";
import { armyProvince } from "../engine/supply.js";
import { nearestShore } from "../engine/voyages.js";
import { around, isMinor, power, sum } from "./intel.js";

/** The city an army on the march reaches next, or null. */
const nextCity = (army) => (army.move?.leg ? { 0: army.move.leg.a, 1: army.move.leg.b }[army.move.leg.toFrac] ?? null : null);

/** Armies of realms at war with us that stand in a province or reach its city next, by a time, as far as the bot sees. @param {number} [by] */
export function foesAt({ state, realmId }, pid, by = Infinity) {
  return Object.values(state.armies).filter((a) => a.role === "field" && !isMinor(a.owner) && atWar(state, realmId, a.owner)
    && ((nextCity(a) === pid && a.move.leg.endAt <= by) || (!a.move && armyProvince(a, state.time) === pid)));
}

/** Would this army lose against these enemies, in a city or at a point of a road? @param {{province: string, road?: any}} place */
function loses({ rules, world, state, realmId }, army, foes, place) {
  if (!foes.length) return false;
  const { province: pid, road = null } = place;
  if (foes.some((a) => !a.units)) { // only their rough size is known
    const ours = Object.values(state.armies).filter((a) => a.id !== army.id && a.owner === realmId && a.role === "field" && !a.move && (road ? samePoint(a.road, road) : a.location === pid && !a.road));
    return foes.reduce((s, a) => s + power(rules, a), 0) > [army, ...ours].reduce((s, a) => s + power(rules, a), 0);
  }
  const there = Object.fromEntries(foes.filter((a) => a.move).map((a) => [a.id, { ...a, location: pid, move: null, road }]));
  const f = forecastBattle(rules, world, { ...state, armies: { ...state.armies, ...there, [army.id]: army } }, army.id, place);
  return f?.winner !== undefined && f.winner !== f.mine;
}

/** Would this army lose in that city, against the enemies there and those about to arrive by a time? @param {number} [by] */
export const outmatched = (bot, army, pid, by = Infinity) => loses(bot, army, foesAt(bot, pid, by), { province: pid });

/** Would it lose on the road to the city it reaches next, against enemies who come the other way (D-331)? */
function beatenOnRoad(bot, army, to) {
  const { state, realmId } = bot;
  const on = army.move?.leg ?? army.road;
  const from = on ? (on.a === to ? on.b : on.a) : army.location;
  if (from === to) return false;
  const [lo, hi] = from < to ? [from, to] : [to, from];
  const at = on ? canonPoint({ a: on.a, b: on.b, f: army.move?.leg ? legFraction(army.move.leg, state.time) : on.f }).f : from === lo ? 0 : 1;
  const ahead = (x) => (to === hi ? x > at : x < at);
  const foes = Object.values(state.armies).filter((a) => {
    if (a.role !== "field" || !a.move?.leg || isMinor(a.owner) || !atWar(state, realmId, a.owner)) return false;
    const track = trackOn(a, lo, hi, state.time);
    return track && nextCity(a) === from && ahead(track.x);
  });
  if (!foes.length) return false;
  const { leg } = foes[0].move;
  const road = canonPoint({ a: leg.a, b: leg.b, f: legFraction(leg, state.time) });
  // One that is about to leave its city is met just outside it.
  if (!(road.f > 0 && road.f < 1)) return loses(bot, army, foes, { province: to });
  return loses(bot, army, foes, { province: pointSide(road), road });
}

/**
 * The first city on a way where the army would lose, or null. Where it only passes through, those who stand there count,
 * and in the city it reaches first (`firstAt`) those who are there before it, or come to meet it on the road.
 * @param {string[]} path  up to where it will stay
 */
export function trapOn(bot, army, path, firstAt = 0) {
  const stops = path.filter((pid, i) => pid !== path[i + 1] && (army.move || army.road || pid !== army.location));
  return stops.find((pid, i) => (i === 0 && beatenOnRoad(bot, army, pid)) || outmatched(bot, army, pid, i === stops.length - 1 ? Infinity : i === 0 ? firstAt : 0)) ?? null;
}

/** Does an army get to a border fort before the enemies who are on that road, and past none who beats it on the way? */
export function reachesFort(bot, army, { pid, to }) {
  const { rules, world, state } = bot;
  const p = fortPoint(state, pid, to);
  const plan = p && planMove(rules, world, state, army, state.time, { province: pid, toward: to, frac: p.f });
  if (!plan || plan.path.some((c) => (army.move || army.road || c !== army.location) && outmatched(bot, army, c, 0))) return false;
  const fort = canonPoint(p);
  return !foesAt(bot, pid).some(({ move }) => {
    if (!move?.leg || ![to, pid].includes(move.leg.a) || ![to, pid].includes(move.leg.b)) return false;
    const { leg } = move, at = canonPoint({ a: leg.a, b: leg.b, f: leg.fromFrac }).f, end = canonPoint({ a: leg.a, b: leg.b, f: leg.toFrac }).f;
    const share = (fort.f - at) / (end - at || 1);
    return share < 0 || leg.startAt + share * (leg.endAt - leg.startAt) <= plan.arriveAt;
  });
}

/** Our nearest province next to where an army is or is going that it can reach without losing a battle, or null. Abroad, with none next to it, our nearest. */
export function wayOut(bot, army) {
  const { rules, world, state, realmId } = bot;
  const next = nextCity(army);
  const near = new Set([army.location, next].filter(Boolean).flatMap((pid) => around(world, pid)));
  const [best] = [...near].filter((pid) => state.provinces[pid].owner === realmId && (army.move || pid !== army.location))
    .map((pid) => ({ pid, plan: planMove(rules, world, state, army, state.time, { province: pid }) }))
    .filter(({ pid, plan }) => plan && !trapOn(bot, army, [...plan.path, pid]))
    .sort((a, b) => a.plan.arriveAt - b.plan.arriveAt || (a.pid < b.pid ? -1 : 1));
  if (best || !army.move) return best?.pid ?? null;
  const home = nearestHome(rules, world, state, army, armyStarts(rules, world, state, army, state.time));
  return home && !trapOn(bot, army, [...home.path, home.dest]) ? home.dest : null;
}

/** On the way to a fort of ours: the city where it would lose, or the fort's own if the enemy is there first (D-331). Null if the way is safe. */
function fortTrap(bot, army, way, leg) {
  const { point, dest } = army.move;
  const to = point.a === dest ? point.b : point.a;
  const trap = way.find((pid, i) => pid !== to && bot.world.provinces[pid] && outmatched(bot, army, pid, i === 0 && pid !== dest ? leg?.endAt : 0));
  return trap ?? (bot.state.provinces[dest]?.owner === bot.realmId && !reachesFort(bot, army, { pid: dest, to }) ? dest : null);
}

/** Armies at sea that would be beaten where they land sail to a coast of ours instead (D-331). @returns {import("./index.js").Thought[]} */
export function turnShips(bot) {
  const { rules, world, state, realmId, allowed } = bot;
  const out = [];
  for (const v of Object.values(state.voyages ?? {})) {
    if (v.owner !== realmId || v.retreat || !atWar(state, realmId, state.provinces[v.dest].owner) || !outmatched(bot, { ...v.army, id: v.id, owner: realmId, move: null, road: null, location: null }, v.dest)) continue;
    const shore = nearestShore(rules, world, state, v.army, v.at);
    const payload = shore && shore.dest !== v.dest && { armyId: v.id, provinceId: shore.dest };
    if (payload && allowed("RedirectVoyage", payload)) out.push({ type: "RedirectVoyage", payload, why: `The enemy at ${world.provinces[v.dest].name} is too strong for us to land: sail to ${world.provinces[shore.dest].name}` });
  }
  return out;
}

/** Armies on the march into a battle they would lose turn back. @returns {import("./index.js").Thought[]} */
export function turnBack(bot, armies) {
  const { world, allowed } = bot;
  const out = [];
  for (const a of armies) {
    if (!a.move || a.move.retreat) continue;
    const { leg, path, point } = a.move;
    const way = [nextCity(a), ...path].filter(Boolean);
    const trap = point ? fortTrap(bot, a, way, leg) : trapOn(bot, a, way, leg?.endAt);
    const to = trap && wayOut(bot, a);
    const payload = to && { armyId: a.id, provinceId: to };
    if (payload && a.move.dest !== to && allowed("Redirect", payload)) out.push({ type: "Redirect", payload, why: `The enemy at ${world.provinces[trap].name}, or on the way there, is too strong for us: turn off to ${world.provinces[to].name}` });
  }
  return out;
}

/** Armies in our cities with an enemy near are told to slip away if he is too strong: the garrison holds the walls alone. @returns {import("./index.js").Thought[]} */
export function readyToLeave(bot, armies) {
  const { world, state, realmId, allowed } = bot;
  const out = [];
  for (const a of armies) {
    if (a.move || a.road || a.standing || state.provinces[a.location].owner !== realmId) continue;
    if (!around(world, a.location).some((pid) => foesAt(bot, pid).length)) continue;
    const to = wayOut(bot, a);
    const payload = to && { armyId: a.id, kind: "RetreatIfStronger", provinceId: to };
    if (payload && allowed("SetStandingOrder", payload)) out.push({ type: "SetStandingOrder", payload, why: `If a stronger enemy comes to ${world.provinces[a.location].name}, leave the walls to the garrison and go to ${world.provinces[to].name}` });
  }
  return out;
}

/** Is an army of ours or of an ally in this war at a besieged city, or on its way there? */
export const relieved = ({ state, realmId }, pid) => Object.values(state.armies).some((a) => a.role === "field" && sum(a.units ?? { some: 1 }) > 0
  && (a.owner === realmId || (allied(state, a.owner, realmId) && atWar(state, a.owner, state.provinces[pid].occupation?.realm)))
  && (a.move ? a.move.dest === pid || nextCity(a) === pid : a.location === pid));
