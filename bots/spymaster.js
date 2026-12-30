// Agents (D-306): in a war with a major realm a bot scouts what it means to attack and has a strong army nobody
// can count followed, one agent a day at most; its capital gets counter-spies. Numbers: bot_personalities.json spymaster.
// Sabotage (D-307): spoiled stores where it besieges, unrest in land the enemy has just conquered, else a fire in the
// dearest building it can see near its border.
// What an agent finds enters its view, so every other behaviour uses it. A behaviour of bots/index.js.

import { warsOf } from "../engine/diplomacy.js";
import { workCost } from "../engine/buildings.js";
import { burnable, guardPosts, missionOdds } from "../engine/espionage.js";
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
  const good = (mission, target, building) => {
    const odds = missionOdds(rules, world, state, realmId, mission, target);
    const { gold, against } = rules.data.espionage.missions[mission];
    const { minWorks, maxSeen, keepGold } = against ? S.sabotage : S;
    return odds && odds.works >= minWorks && odds.seen <= maxSeen && purse.left("gold") >= gold + keepGold && allowed("SendAgent", { mission, target, ...(building ? { building } : {}) });
  };
  const send = (mission, target, why, building) => {
    purse.pay({ gold: rules.data.espionage.missions[mission].gold });
    return [...out, { type: "SendAgent", payload: { mission, target, ...(building ? { building } : {}) }, why }];
  };
  const known = (pid) => ["own", "full"].includes(state.sight[pid]);
  const siege = world.provinceIds.filter((pid) => state.provinces[pid].occupation?.realm === realmId && known(pid) && state.provinces[pid].food >= S.sabotage.minFoodDays)
    .sort((a, b) => state.provinces[b].food - state.provinces[a].food || (a < b ? -1 : 1)).find((pid) => good("spoil", pid));
  if (siege) return send("spoil", siege, `An agent spoils the stores of ${world.provinces[siege].name}: it will starve sooner`);
  const near = [...new Set(own.flatMap((pid) => around(world, pid)))];
  const dark = near.filter((pid) => foes.has(state.provinces[pid].owner) && !["own", "full"].includes(state.sight[pid]))
    .sort((a, b) => state.provinces[a].fortLevel - state.provinces[b].fortLevel || (a < b ? -1 : 1)).find((pid) => good("scout", pid));
  if (dark) return send("scout", dark, `A scout to ${world.provinces[dark].name}: we don't know who holds it`);
  const { belowMorale } = rules.data.economy.morale.revolt, { moraleAdd } = rules.data.espionage.missions.unrest;
  const enemy = near.filter((pid) => foes.has(state.provinces[pid].owner) && known(pid));
  const sore = enemy.filter((pid) => state.provinces[pid].conquest?.until > state.time && state.provinces[pid].morale + moraleAdd < belowMorale)
    .sort((a, b) => state.provinces[a].morale - state.provinces[b].morale || (a < b ? -1 : 1)).find((pid) => good("unrest", pid));
  if (sore) return send("unrest", sore, `An agent stirs up ${world.provinces[sore].name}: just conquered, it may break away`);
  let ring = new Set(near);
  for (let i = 1; i < S.shadowRings; i++) ring = new Set([...ring].flatMap((pid) => around(world, pid)));
  const host = Object.values(state.armies).filter((a) => foes.has(a.owner) && a.role === "field" && !a.units && ring.has(armyProvince(a, state.time)))
    .sort((a, b) => power(rules, b) - power(rules, a) || (a.id < b.id ? -1 : 1)).find((a) => good("shadow", a.id));
  if (host) return send("shadow", host.id, `An agent follows the army of ${world.realms[host.owner].name}: we can't count it from here`);
  const worth = ({ pid, building }) => Object.values(workCost(rules, world.provinces[pid], state.provinces[pid], building, state.provinces[pid].buildings[building])).reduce((s, n) => s + n, 0);
  const fire = enemy.flatMap((pid) => burnable(rules, state.provinces[pid]).map((building) => ({ pid, building })))
    .sort((a, b) => worth(b) - worth(a) || (a.pid < b.pid ? -1 : 1)).find((x) => good("arson", x.pid, x.building));
  return fire ? send("arson", fire.pid, `An agent sets fire to the ${rules.data.buildings.buildings[fire.building].name} in ${world.provinces[fire.pid].name}`, fire.building) : out;
}
