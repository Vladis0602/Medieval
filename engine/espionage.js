// Espionage (D-306, GDD §12a): agents a realm sends from its court to learn what the fog hides, and counter-spies
// who guard its own provinces. Pure reads; the orders are in engine/orders/espionage.js, all numbers in
// espionage.json. What an agent reveals enters the view in engine/vision.js.
//
// A realm's affairs are state.espionage[realmId], known to nobody else:
//   missions {id: {id, mission, target, startedAt, doneAt, scheduleId}}   agents at work
//   away     [game ms when a lost agent is replaced]
//   reveals  [{mission, target, until}]    provinces and armies seen through an agent
//   reports  {realmId: report}             the last survey of each realm
//   tried    {target: game ms of our last mission against it}   "harm/<target>": of our last sabotage there
//   guards   [province ids]                counter-spies on watch

import { allied, atWar } from "./diplomacy.js";
import { armyProvince } from "./supply.js";
import { MS_PER_HOUR } from "./time.js";
import { isMinor } from "./world.js";

/** A realm without agents abroad. */
export const newEspionage = () => ({ missions: {}, away: [], reveals: [], reports: {}, tried: {}, guards: [] });
const NONE = Object.freeze({ missions: Object.freeze({}), away: Object.freeze([]), reveals: Object.freeze([]), reports: Object.freeze({}), tried: Object.freeze({}), guards: Object.freeze([]) });

/** What a realm's court has going on (for reading only). */
export const espionageOf = (state, realmId) => state.espionage?.[realmId] ?? NONE;

/** The agents of a realm: how many there are, are at work, wait for a successor, and can be sent. */
export function agentsOf(rules, state, realmId) {
  const { missions, away } = espionageOf(state, realmId);
  const total = rules.data.espionage.agents, busy = Object.keys(missions).length;
  const lost = away.filter((at) => at > state.time);
  return { total, busy, lost: lost.length, nextAt: lost.length ? Math.min(...lost) : null, free: Math.max(0, total - busy - lost.length) };
}

/** Provinces (mission "scout") or armies ("shadow") a realm sees through its agents now. @returns {Set<string>} */
export function revealed(state, realmId, mission) {
  return new Set(espionageOf(state, realmId).reveals.filter((r) => r.mission === mission && r.until > state.time).map((r) => r.target));
}

/** Provinces where a realm's counter-spies are on watch: its own, while it pays its upkeep. */
export function guardedProvinces(state, realmId) {
  return state.realms[realmId]?.upkeepUnpaid ? [] : guardPosts(state, realmId);
}

/** Provinces it pays counter-spies for. */
export const guardPosts = (state, realmId) => espionageOf(state, realmId).guards.filter((pid) => state.provinces[pid].owner === realmId);

/** Where a mission takes place, or null when its target is gone (or out of the viewer's sight). */
export function missionPlace(rules, state, mission, target) {
  const kind = rules.data.espionage.missions[mission].target;
  if (kind === "province") return Object.hasOwn(state.provinces, target) ? target : null;
  if (kind === "realm") return (Object.hasOwn(state.realms, target) && state.realms[target].status === "active" && state.realms[target].capital) || null;
  const army = Object.hasOwn(state.armies, target) ? state.armies[target] : null;
  return army ? armyProvince(army, state.time) : null;
}

/** Whom a mission is aimed at. */
export function missionVictim(rules, state, mission, target) {
  const kind = rules.data.espionage.missions[mission].target;
  return kind === "province" ? state.provinces[target]?.owner ?? null : kind === "realm" ? target : state.armies[target]?.owner ?? null;
}

/** May this mission be sent against that owner? Harm is done only to enemies and, for some, independents (D-307). */
export function mayTarget(rules, state, realmId, mission, victim) {
  const { against } = rules.data.espionage.missions[mission];
  return !against || against.includes(isMinor(victim) ? "independent" : atWar(state, realmId, victim) ? "enemy" : "");
}

/** Buildings of a province an agent can set on fire: none that is being worked on, nor one that another there still needs. */
export function burnable(rules, p) {
  const defs = rules.buildings.buildings;
  return Object.keys(p.buildings ?? {}).filter((b) => p.buildings[b] > 0 && defs[b] && !(p.construction ?? []).some((j) => j.building === b)
    && !(p.buildings[b] === 1 && Object.keys(p.buildings).some((x) => p.buildings[x] > 0 && defs[x]?.placement?.requiresBuilding === b))).sort();
}

/** Under what name a mission is remembered: a scout nobody saw puts nobody on guard against sabotage. */
export const alertKey = (rules, mission, target) => (rules.data.espionage.missions[mission].against ? `harm/${target}` : target);

/**
 * The chances of a mission, in percent, and what makes them up. From a player's view it counts only what he
 * can see: `unknown` names what may still change them. The engine rolls with the real state.
 * @param {import("./rules.js").Rules} rules
 * @param {import("./world.js").World} world
 * @param {any} state  the real state, or a player's view
 * @param {string} realmId  who sends the agent
 * @param {string} mission
 * @param {string} target
 * @returns {{works: number, seen: number, parts: {id: string, works: number, seen: number, text: string}[], unknown: string[]}|null}
 */
export function missionOdds(rules, world, state, realmId, mission, target) {
  const E = rules.data.espionage, M = E.missions[mission];
  const pid = missionPlace(rules, state, mission, target);
  if (!pid) return null;
  const p = state.provinces[pid], owner = missionVictim(rules, state, mission, target), view = Boolean(state.viewer);
  const parts = [];
  const add = (id, times = 1) => parts.push({ id, works: E.odds[id].works * times, seen: E.odds[id].seen * times, text: E.odds[id].text });
  if (!view && guardedProvinces(state, p.owner).includes(pid)) add("guards");
  if (state.realms[p.owner]?.capital === pid) add("capital");
  if (p.fortLevel > 0) add("fortLevel", p.fortLevel);
  // The army that is shadowed doesn't hide itself; others of the same land do.
  if (Object.values(state.armies).some((a) => a.id !== target && a.owner === p.owner && a.role === "field" && !a.move && a.location === pid)) add("army");
  if (p.morale !== null && p.morale < E.odds.unrest.belowMorale) add("unrest");
  if (world.provinces[pid].culture === world.realms[realmId].culture) add("culture");
  const last = espionageOf(state, realmId).tried[alertKey(rules, mission, target)];
  if (last !== undefined && state.time - last < E.againHours * MS_PER_HOUR) add("again");
  const chance = (k) => Math.min(E.maxPct, Math.max(E.minPct, M[k] + parts.reduce((s, x) => s + x[k], 0)));
  const unknown = view ? [E.odds.guards.text, ...(p.morale === null ? [E.odds.unrest.text] : []), ...(["own", "full"].includes(state.sight?.[pid]) ? [] : [E.odds.army.text])] : [];
  return { works: chance("works"), seen: chance("seen"), parts, unknown: owner && allied(state, realmId, owner) ? [] : unknown };
}

/** Gold an hour for a realm's counter-spies. */
export const guardUpkeep = (rules, state, realmId) => guardPosts(state, realmId).length * rules.data.espionage.guards.goldPerHour;
