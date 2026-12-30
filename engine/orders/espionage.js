// Orders of the court's agents (D-306, GDD §12a):
//   SendAgent {mission, target}          scout a province, shadow an army, survey a realm
//   RecallAgent {missionId}              the gold is gone, the agent is free again
//   SetCounterSpies {provinceId, on}     on watch in an own province, for gold every hour
// A mission ends when its time is up: one roll says whether it worked, another whether the agent was seen. The victim
// learns only of an agent that was seen, by an event of its own: an event goes whole to every realm it names (vision.js).

import { allied, atWar } from "../diplomacy.js";
import { realmIncome } from "../economy.js";
import { agentsOf, espionageOf, guardPosts, missionOdds, missionPlace, missionVictim, newEspionage } from "../espionage.js";
import { MS_PER_HOUR } from "../time.js";
import { changeTrust } from "../trust.js";
import { realmUpkeep } from "../upkeep.js";
import { visibleState } from "../vision.js";
import { isMinor } from "../world.js";
import { reject } from "./validate.js";

const fallen = (state, realmId) => (state.realms[realmId].status === "active" ? null : reject("RealmFallen", "Your realm has fallen"));

/** The realm's own entry in a draft; saves from before D-306 and new games have none until it is needed. */
const affairs = (draft, realmId) => (draft.espionage[realmId] ??= newEspionage());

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
  if (Object.values(espionageOf(state, realmId).missions).some((m) => m.mission === mission && m.target === target)) return reject("AlreadySent", "An agent of yours is at work on this already");
  const agents = agentsOf(ctx.rules, state, realmId);
  if (!agents.free) return reject("NoAgent", agents.lost ? `No agent is free: a new one is ready in ${Math.ceil((agents.nextAt - state.time) / MS_PER_HOUR)} h` : "All your agents are at work");
  return state.realms[realmId].resources.gold < M.gold ? reject("NotEnoughResources", `This costs ${M.gold} gold`) : null;
}

function applySend(draft, order, ctx) {
  const { mission, target } = order.payload;
  const { realmId } = ctx.player;
  const M = ctx.rules.data.espionage.missions[mission];
  draft.realms[realmId].resources.gold -= M.gold;
  const id = ctx.nextId("spy"), doneAt = draft.time + M.hours * MS_PER_HOUR;
  affairs(draft, realmId).missions[id] = { id, mission, target, startedAt: draft.time, doneAt, scheduleId: ctx.schedule(doneAt, "MissionDone", { realm: realmId, missionId: id }) };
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
  if (!pid || victim === realmId || allied(draft, realmId, victim)) { ctx.emit("AgentReturned", facts); return; }
  const odds = missionOdds(ctx.rules, ctx.world, draft, realmId, mission, target);
  const roll = ctx.rng(`agent/${missionId}`);
  const worked = roll.next() * 100 < odds.works, seen = roll.next() * 100 < odds.seen;
  court.tried = Object.fromEntries([...Object.entries(court.tried).filter(([, at]) => draft.time - at < E.againHours * MS_PER_HOUR), [target, draft.time]]);
  court.away = court.away.filter((at) => at > draft.time);
  court.reveals = court.reveals.filter((r) => r.until > draft.time && !(worked && r.mission === mission && r.target === target));
  const { sightHours } = E.missions[mission];
  if (worked && sightHours) court.reveals.push({ mission, target, until: draft.time + sightHours * MS_PER_HOUR });
  if (worked && !sightHours) court.reports[target] = surveyOf(draft, ctx, target);
  if (seen) court.away.push(draft.time + E.replaceHours * MS_PER_HOUR);
  // Where an army is that the agent lost stays unknown.
  ctx.emit("MissionEnded", { ...facts, provinceId: worked || E.missions[mission].target !== "army" ? pid : null, against: victim, worked, seen });
  if (!seen) return;
  ctx.emit("AgentCaught", { owner: victim, sender: realmId, mission, provinceId: pid });
  if (!atWar(draft, realmId, victim) && typeof draft.realms[victim]?.trust === "number") changeTrust(draft, ctx, realmId, "spying");
}

export const ESPIONAGE_ORDERS = {
  SendAgent: { schema: { mission: { type: "id" }, target: { type: "id" } }, validate: validateSend, apply: applySend },
  RecallAgent: RECALL,
  SetCounterSpies: { schema: { provinceId: { type: "id" }, on: { type: "boolean" } }, validate: validateGuards, apply: applyGuards },
};
export const ESPIONAGE_SCHEDULED = { MissionDone: missionDone };
