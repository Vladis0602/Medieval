// Not walking into a lost battle (D-272). Every battle in a city is fought in the open, also beside its garrison: walls
// only help a garrison that is alone (GDD §10). So an army that would lose has no business there, and leaves the
// walls to the garrison. General.js asks here before it sends an army anywhere, turns back those on their way into
// a stronger enemy, and gives the armies at home the order to slip away from one.

import { allied, atWar } from "../engine/diplomacy.js";
import { forecastBattle } from "../engine/forecast.js";
import { fortPoint } from "../engine/borderForts.js";
import { planMove } from "../engine/movement.js";
import { canonPoint } from "../engine/roads.js";
import { armyProvince } from "../engine/supply.js";
import { around, isMinor, power, sum } from "./intel.js";

/** The city an army on the march reaches next, or null. */
const nextCity = (army) => (army.move?.leg ? { 0: army.move.leg.a, 1: army.move.leg.b }[army.move.leg.toFrac] ?? null : null);

/** Armies of realms at war with us that stand in a province or reach its city next, by a time, as far as the bot sees. @param {number} [by] */
export function foesAt({ state, realmId }, pid, by = Infinity) {
  return Object.values(state.armies).filter((a) => a.role === "field" && !isMinor(a.owner) && atWar(state, realmId, a.owner)
    && ((nextCity(a) === pid && a.move.leg.endAt <= by) || (!a.move && armyProvince(a, state.time) === pid)));
}

/** Would this army lose in that city, against the enemies there and those about to arrive by a time? @param {number} [by] */
export function outmatched(bot, army, pid, by = Infinity) {
  const { rules, world, state, realmId } = bot;
  const foes = foesAt(bot, pid, by);
  if (!foes.length) return false;
  if (foes.some((a) => !a.units)) { // only their rough size is known
    const ours = Object.values(state.armies).filter((a) => a.id !== army.id && a.owner === realmId && a.location === pid && !a.move && !a.road);
    return foes.reduce((s, a) => s + power(rules, a), 0) > [army, ...ours].reduce((s, a) => s + power(rules, a), 0);
  }
  const there = Object.fromEntries(foes.filter((a) => a.move).map((a) => [a.id, { ...a, location: pid, move: null, road: null }]));
  const f = forecastBattle(rules, world, { ...state, armies: { ...state.armies, ...there, [army.id]: army } }, army.id, { province: pid });
  return f?.winner !== undefined && f.winner !== f.mine;
}

/**
 * The first city on a way where the army would lose, or null. Where it only passes through, those who stand there count,
 * and in the city it reaches first (`firstAt`) those who are there before it.
 * @param {string[]} path  up to where it will stay
 */
export function trapOn(bot, army, path, firstAt = 0) {
  const stops = path.filter((pid, i) => pid !== path[i + 1] && (army.move || army.road || pid !== army.location));
  return stops.find((pid, i) => outmatched(bot, army, pid, i === stops.length - 1 ? Infinity : i === 0 ? firstAt : 0)) ?? null;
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

/** Our nearest province next to where an army is or is going that it can reach without losing a battle, or null. */
export function wayOut(bot, army) {
  const { rules, world, state, realmId } = bot;
  const next = nextCity(army);
  const near = new Set([army.location, next].filter(Boolean).flatMap((pid) => around(world, pid)));
  const [best] = [...near].filter((pid) => state.provinces[pid].owner === realmId && (army.move || pid !== army.location))
    .map((pid) => ({ pid, plan: planMove(rules, world, state, army, state.time, { province: pid }) }))
    .filter(({ pid, plan }) => plan && !trapOn(bot, army, [...plan.path, pid]))
    .sort((a, b) => a.plan.arriveAt - b.plan.arriveAt || (a.pid < b.pid ? -1 : 1));
  return best?.pid ?? null;
}

/** Armies on the march into a battle they would lose turn back. @returns {import("./index.js").Thought[]} */
export function turnBack(bot, armies) {
  const { world, allowed } = bot;
  const out = [];
  for (const a of armies) {
    if (!a.move || a.move.retreat) continue;
    const { leg, path, point } = a.move;
    const way = [nextCity(a), ...path].filter(Boolean);
    const trap = point ? null : trapOn(bot, a, way, leg?.endAt);
    const to = trap && wayOut(bot, a);
    const payload = to && { armyId: a.id, provinceId: to };
    if (payload && a.move.dest !== to && allowed("Redirect", payload)) out.push({ type: "Redirect", payload, why: `The enemy at ${world.provinces[trap].name} is too strong for us: turn off to ${world.provinces[to].name}` });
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
