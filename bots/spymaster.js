// Agents (D-306): in a war with a major realm a bot scouts what it means to attack and has a strong army nobody
// can count followed, one agent a day at most; its capital gets counter-spies. Numbers: bot_personalities.json spymaster.
// What an agent finds enters its view, so every other behaviour uses it. A behaviour of bots/index.js.

import { warsOf } from "../engine/diplomacy.js";
import { guardPosts, missionOdds } from "../engine/espionage.js";
import { armyProvince } from "../engine/supply.js";
import { around, isMinor, itsHour, power } from "./intel.js";
import { incomeOf, upkeepOf } from "./ledger.js";

/** Counter-spies at the capital in war, nowhere in peace. @returns {import("./index.js").Thought[]} */
function watch(bot, atWar) {
  const { world, state, realmId, allowed } = bot;
  const { guardIncome } = bot.rules.data.bots.global.spymaster;
  const { capital } = state.realms[realmId], posts = guardPosts(state, realmId);
  const net = (incomeOf(bot).gold ?? 0) - (upkeepOf(bot)?.total.gold ?? 0);
  const out = posts.filter((pid) => pid !== capital || !atWar || net < 0)
    .map((pid) => ({ type: "SetCounterSpies", payload: { provinceId: pid, on: false }, why: `Counter-spies in ${world.provinces[pid].name}: no longer needed, or too dear` }));
  if (atWar && capital && !posts.includes(capital) && net >= guardIncome && allowed("SetCounterSpies", { provinceId: capital, on: true })) {
    out.push({ type: "SetCounterSpies", payload: { provinceId: capital, on: true }, why: "Counter-spies in our capital: the enemy will want to know what we have" });
  }
  return out;
}

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function spymaster(bot) {
  const { rules, world, state, realmId, allowed, purse } = bot;
  if (!itsHour(bot)) return [];
  const S = rules.data.bots.global.spymaster;
  const foes = new Set(warsOf(state, realmId).filter((r) => !isMinor(r)));
  const out = watch(bot, foes.size > 0);
  if (!foes.size) return out;
  const own = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const good = (mission, target) => {
    const odds = missionOdds(rules, world, state, realmId, mission, target);
    const { gold } = rules.data.espionage.missions[mission];
    return odds && odds.works >= S.minWorks && odds.seen <= S.maxSeen && purse.left("gold") >= gold + S.keepGold && allowed("SendAgent", { mission, target });
  };
  const send = (mission, target, why) => {
    purse.pay({ gold: rules.data.espionage.missions[mission].gold });
    return [...out, { type: "SendAgent", payload: { mission, target }, why }];
  };
  const near = [...new Set(own.flatMap((pid) => around(world, pid)))];
  const dark = near.filter((pid) => foes.has(state.provinces[pid].owner) && !["own", "full"].includes(state.sight[pid]))
    .sort((a, b) => state.provinces[a].fortLevel - state.provinces[b].fortLevel || (a < b ? -1 : 1)).find((pid) => good("scout", pid));
  if (dark) return send("scout", dark, `A scout to ${world.provinces[dark].name}: we don't know who holds it`);
  let ring = new Set(near);
  for (let i = 1; i < S.shadowRings; i++) ring = new Set([...ring].flatMap((pid) => around(world, pid)));
  const host = Object.values(state.armies).filter((a) => foes.has(a.owner) && a.role === "field" && !a.units && ring.has(armyProvince(a, state.time)))
    .sort((a, b) => power(rules, b) - power(rules, a) || (a.id < b.id ? -1 : 1)).find((a) => good("shadow", a.id));
  return host ? send("shadow", host.id, `An agent follows the army of ${world.realms[host.owner].name}: we can't count it from here`) : out;
}
