// Orders of the court's agents (D-306, GDD §12a):
//   SendAgent {mission, target, building?}   scout a province, shadow an army, survey a realm; harm (D-307):
//                                        unrest, arson (of a building we can see) or spoiled stores in a province
//   RecallAgent {missionId}              the gold is gone, the agent is free again
//   SetCounterSpies {provinceId, on}     on watch in an own province, for gold every hour
// A mission ends when its time is up: one roll says whether it worked, another whether the agent was seen. The victim
// learns only of an agent that was seen, and of any damage, by events of its own without our name unless he was seen: an event goes whole to every realm it names (vision.js).

import { allied, atWar } from "../diplomacy.js";
import { realmIncome } from "../economy.js";
import { noteRuin } from "../buildings.js";
import { agentsOf, alertKey, burnable, espionageOf, guardPosts, mayTarget, missionOdds, missionPlace, missionVictim, newEspionage } from "../espionage.js";
import { UNREST } from "../morale.js";
import { MS_PER_HOUR } from "../time.js";
import { changeTrust } from "../trust.js";
import { realmUpkeep } from "../upkeep.js";
import { visibleState } from "../vision.js";
import { isMinor } from "../world.js";
import { reject } from "./validate.js";

const fallen = (state, realmId) => (state.realms[realmId].status === "active" ? null : reject("RealmFallen", "Your realm has fallen"));

/** The realm's own entry in a draft; saves from before D-306 and new games have none until it is needed. */
const affairs = (draft, realmId) => (draft.espionage[realmId] ??= newEspionage());

/** What harm needs beyond an enemy: a castle with stores, or a building we know of. */
function harmBlocked(state, order, ctx) {
  const { mission, target, building } = order.payload;
  const M = ctx.rules.data.espionage.missions[mission], p = state.provinces[target];
  if (M.foodPct && !(p.fortLevel > 0)) return reject("NoFort", "There is no castle whose stores could be spoiled");
  if (!M.levels) return building === undefined ? null : reject("UnknownBuilding", "Only a fire needs a building");
  // The same words whether it doesn't stand there or we can't know: a refusal must not tell more than the map does.
  const seen = state.viewer ? p : visibleState(ctx.rules, ctx.world, state, order.playerId).provinces[target];
  return building !== undefined && burnable(ctx.rules, seen).includes(building) ? null
    : reject("UnknownBuilding", seen.buildings ? "Nothing there that would burn: choose a building nobody works on" : "You don't know what stands there: send a scout first");
}

function validateSend(state, order, ctx) {
  const { mission, target } = order.payload;
  const { realmId } = ctx.player;
  const E = ctx.rules.data.espionage;
  if (!Object.hasOwn(E.missions, mission)) return reject("UnknownMission", `Unknown mission "${mission}"`);
  const M = E.missions[mission];
  const down = fallen(state, realmId);
  if (down) return down;
  const gone = reject("UnknownTarget", M.target === "army" ? "You can't see that army" : `Unknown target "${target}"`);
  if (!missionPlace(ctx.rules, state, mission, target)) return gone;
  const victim = missionVictim(ctx.rules, state, mission, target);
  // The same words whether the army doesn't exist or is hidden: a refusal must not tell more than the map does.
  if (M.target === "army" && (state.armies[target].role !== "field" || (!state.viewer && !visibleState(ctx.rules, ctx.world, state, order.playerId).armies[target]))) return gone;
  if (victim === realmId) return reject("OwnTarget", "That is yours already");
  if (allied(state, realmId, victim)) return reject("AlliedTarget", "Not against an ally: you share what you see already");
  if (M.target === "realm" && isMinor(target)) return reject("UnknownTarget", "Only realms keep books worth reading");
  if (!mayTarget(ctx.rules, state, realmId, mission, victim)) return reject("NotAnEnemy", isMinor(victim) ? "There is no use in that against independents" : "Only against realms you are at war with");
  const harm = M.against ? harmBlocked(state, order, ctx) : order.payload.building === undefined ? null : reject("UnknownBuilding", "Only a fire needs a building");
  if (harm) return harm;
  if (Object.values(espionageOf(state, realmId).missions).some((m) => m.mission === mission && m.target === target)) return reject("AlreadySent", "An agent of yours is at work on this already");
  const agents = agentsOf(ctx.rules, state, realmId);
  if (!agents.free) return reject("NoAgent", agents.lost ? `No agent is free: a new one is ready in ${Math.ceil((agents.nextAt - state.time) / MS_PER_HOUR)} h` : "All your agents are at work");
  return state.realms[realmId].resources.gold < M.gold ? reject("NotEnoughResources", `This costs ${M.gold} gold`) : null;
}

function applySend(draft, order, ctx) {
  const { mission, target, building } = order.payload;
  const { realmId } = ctx.player;
  const M = ctx.rules.data.espionage.missions[mission];
  draft.realms[realmId].resources.gold -= M.gold;
  const id = ctx.nextId("spy"), doneAt = draft.time + M.hours * MS_PER_HOUR;
  affairs(draft, realmId).missions[id] = { id, mission, target, ...(building ? { building } : {}), startedAt: draft.time, doneAt, scheduleId: ctx.schedule(doneAt, "MissionDone", { realm: realmId, missionId: id }) };
  ctx.emit("AgentSent", { realm: realmId, missionId: id, mission, target, provinceId: missionPlace(ctx.rules, draft, mission, target) });
}

const RECALL = {
  schema: { missionId: { type: "id" } },
  validate: (state, order, ctx) => (Object.hasOwn(espionageOf(state, ctx.player.realmId).missions, order.payload.missionId) ? null : reject("UnknownMission", "That agent is not at work")),
  apply(draft, order, ctx) {
    const { missions } = draft.espionage[ctx.player.realmId];
    ctx.cancel(missions[order.payload.missionId].scheduleId);
    delete missions[order.payload.missionId];
    ctx.emit("AgentRecalled", { realm: ctx.player.realmId, missionId: order.payload.missionId });
  },
};

function validateGuards(state, order, ctx) {
  const { provinceId: pid, on } = order.payload;
  const { realmId } = ctx.player;
  const { max } = ctx.rules.data.espionage.guards;
  const down = fallen(state, realmId);
  if (down) return down;
  if (!Object.hasOwn(state.provinces, pid)) return reject("UnknownProvince", `Unknown province "${pid}"`);
  if (state.provinces[pid].owner !== realmId) return reject("NotYourProvince", "Counter-spies only watch your own provinces");
  const posts = guardPosts(state, realmId);
  if (posts.includes(pid) === on) return reject("AlreadySet", on ? "Counter-spies are on watch here already" : "No counter-spies are on watch here");
  return on && posts.length >= max ? reject("TooManyGuards", `Counter-spies can watch ${max} provinces at most`) : null;
}

function applyGuards(draft, order, ctx) {
  const { provinceId: pid, on } = order.payload;
  const { realmId } = ctx.player;
  const posts = guardPosts(draft, realmId).filter((x) => x !== pid);
  affairs(draft, realmId).guards = on ? [...posts, pid].sort() : posts;
  ctx.emit("CounterSpiesSet", { realm: realmId, provinceId: pid, on });
}

/** What a survey brings home: the books of a realm as they stand now, a game hour each. */
function surveyOf(draft, ctx, target) {
  const { rules, world } = ctx;
  const round = (goods) => Object.fromEntries(Object.entries(goods).filter(([, n]) => n).map(([r, n]) => [r, Math.round(n * 10) / 10]));
  const trades = Object.values(draft.trades).filter((t) => t.from === target || t.to === target)
    .map((t) => (t.from === target ? { with: t.to, give: t.give, get: t.get } : { with: t.from, give: t.get, get: t.give }));
  return {
    realm: target, at: draft.time, stocks: round(draft.realms[target].resources), income: round(realmIncome(rules, world, draft)[target]),
    upkeep: round(realmUpkeep(rules, world, draft)[target]?.total ?? {}), trades: structuredClone(trades),
  };
}

/** The harm an agent does (D-307). @returns {object|null}  what the victim finds; null: nothing is left to harm */
function doHarm(draft, ctx, m) {
  const M = ctx.rules.data.espionage.missions[m.mission], p = draft.provinces[m.target];
  if (M.levels) {
    noteRuin(p, m.building, p.buildings[m.building]);
    const level = Math.max(0, p.buildings[m.building] - M.levels);
    if (level) p.buildings[m.building] = level;
    else delete p.buildings[m.building];
    return { building: m.building, level };
  }
  if (M.foodPct) {
    p.food *= 1 - M.foodPct;
    return { food: p.food };
  }
  const { min } = ctx.rules.data.economy.morale;
  p.morale = Math.max(min, p.morale + M.moraleAdd);
  p.penalties = [...p.penalties.filter((x) => x.source !== UNREST), { source: UNREST, pct: 0, until: draft.time + M.holdHours * MS_PER_HOUR }];
  return { morale: p.morale };
}

/** Is what the agent came for still there? */
function stillThere(draft, ctx, m, victim, realmId) {
  const M = ctx.rules.data.espionage.missions[m.mission];
  if (!mayTarget(ctx.rules, draft, realmId, m.mission, victim)) return false; // peace came first
  return M.levels ? burnable(ctx.rules, draft.provinces[m.target]).includes(m.building) : !M.foodPct || draft.provinces[m.target].fortLevel > 0;
}

function missionDone(draft, item, ctx) {
  const { realm: realmId, missionId } = item.payload;
  const court = draft.espionage[realmId], m = court?.missions[missionId];
  if (!m) return;
  delete court.missions[missionId];
  if (draft.realms[realmId].status !== "active") return;
  const E = ctx.rules.data.espionage, { mission, target } = m;
  const pid = missionPlace(ctx.rules, draft, mission, target), victim = missionVictim(ctx.rules, draft, mission, target);
  const facts = { realm: realmId, missionId, mission, target, provinceId: pid };
  // Beaten, at sea, taken by us, or a friend by now: he comes home.
  if (!pid || victim === realmId || allied(draft, realmId, victim) || !stillThere(draft, ctx, m, victim, realmId)) { ctx.emit("AgentReturned", facts); return; }
  const odds = missionOdds(ctx.rules, ctx.world, draft, realmId, mission, target);
  const roll = ctx.rng(`agent/${missionId}`);
  const worked = roll.next() * 100 < odds.works, seen = roll.next() * 100 < odds.seen;
  court.tried = Object.fromEntries([...Object.entries(court.tried).filter(([, at]) => draft.time - at < E.againHours * MS_PER_HOUR), ...[...new Set([alertKey(ctx.rules, mission, target), ...(seen ? [target, `harm/${target}`] : [])])].map((k) => [k, draft.time])]);
  court.away = court.away.filter((at) => at > draft.time);
  court.reveals = court.reveals.filter((r) => r.until > draft.time && !(worked && r.mission === mission && r.target === target));
  const { sightHours } = E.missions[mission];
  if (worked && sightHours) court.reveals.push({ mission, target, until: draft.time + sightHours * MS_PER_HOUR });
  const harm = worked && E.missions[mission].against ? doHarm(draft, ctx, m) : null;
  if (worked && !sightHours && !harm) court.reports[target] = surveyOf(draft, ctx, target);
  if (seen) court.away.push(draft.time + E.replaceHours * MS_PER_HOUR);
  // Where an army is that the agent lost stays unknown.
  ctx.emit("MissionEnded", { ...facts, provinceId: worked || E.missions[mission].target !== "army" ? pid : null, against: victim, worked, seen, ...harm });
  if (harm) ctx.emit("Sabotaged", { owner: victim, mission, provinceId: pid, ...harm });
  if (!seen) return;
  ctx.emit("AgentCaught", { owner: victim, sender: realmId, mission, provinceId: pid });
  if (!atWar(draft, realmId, victim) && typeof draft.realms[victim]?.trust === "number") changeTrust(draft, ctx, realmId, "spying");
}

export const ESPIONAGE_ORDERS = {
  SendAgent: { schema: { mission: { type: "id" }, target: { type: "id" }, building: { type: "id", optional: true } }, validate: validateSend, apply: applySend },
  RecallAgent: RECALL,
  SetCounterSpies: { schema: { provinceId: { type: "id" }, on: { type: "boolean" } }, validate: validateGuards, apply: applyGuards },
};
export const ESPIONAGE_SCHEDULED = { MissionDone: missionDone };
