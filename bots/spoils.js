// What a bot does with a province it has just taken (M11, GDD §7, D-151): occupy, pillage or raze.
// Each choice is worth its loot, less what it ruins, as far as the bot expects to keep the province,
// plus what it denies an enemy who takes it back. A plunderer loves loot more and minds ruins less;
// razing costs trust, which an honourable bot minds. Occupying is the default and needs no order;
// land that was the realm's from the start is always occupied.
// A behaviour of bots/index.js.

import { atWar } from "../engine/diplomacy.js";
import { captureOutcome } from "../engine/capture.js";
import { baseProduction } from "../engine/economy.js";
import { levelCost } from "../engine/buildings.js";
import { FORT_ID, fortLevelCost } from "../engine/forts.js";
import { around, isMinor, ownArmies, power, threatsTo } from "./intel.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function spoils(bot) {
  const { rules, world, state, realmId, allowed } = bot;
  const out = [];
  for (const pid of world.provinceIds) {
    const p = state.provinces[pid];
    if (p.owner !== realmId || !p.captureChoice || p.captureChoice.realm !== realmId) continue;
    if (world.scenario.provinces?.[pid]?.owner === realmId) continue; // our own people
    const keep = chanceToKeep(bot, pid);
    const [best] = Object.keys(rules.buildings.capture.options).map((option) => ({ option, gain: gainOf(bot, pid, option, keep) })).sort((a, b) => b.gain - a.gain);
    const payload = { provinceId: pid, option: best.option };
    if (best.gain <= 0 || !allowed("CaptureChoice", payload)) continue;
    out.push({ type: "CaptureChoice", payload, why: `${best.option === "raze" ? "Raze" : "Pillage"} ${world.provinces[pid].name}: we have about a ${Math.round(keep * 100)}% chance of keeping it, and the loot is worth more to us than what it ruins` });
  }
  return out;
}

/** How likely the bot thinks it is to keep a province: its armies nearby against the enemies', with some it can't see. */
function chanceToKeep(bot, pid) {
  const { rules, world, state, realmId } = bot;
  const near = new Set(around(world, pid));
  const mine = ownArmies(bot).filter((a) => near.has(a.location)).reduce((s, a) => s + power(rules, a), 0);
  const seen = threatsTo(bot).filter((t) => near.has(t.at)).reduce((s, t) => s + t.power, 0);
  const exposed = world.provinces[pid].neighbors.some((n) => { const o = state.provinces[n.id].owner; return !isMinor(o) && atWar(state, realmId, o); });
  const against = seen + (exposed ? rules.data.bots.global.spoils.unseenPower : 0);
  return against > 0 ? mine / (mine + against) : 1;
}

/** What an option is worth in gold, against occupying (0). */
function gainOf({ rules, world, state, realmId, weights }, pid, option, keep) {
  const S = rules.data.bots.global.spoils;
  const { notes, ...price } = rules.data.economy.resourceValue;
  const value = (goods) => Object.entries(goods).reduce((s, [r, v]) => s + v * (price[r] ?? 0), 0);
  const geo = world.provinces[pid];
  const p = state.provinces[pid];
  const o = captureOutcome(rules, geo, p, option);
  let ruined = 0;
  for (const [id, level] of Object.entries(p.buildings)) {
    for (let l = (o.buildings[id] ?? 0) + 1; l <= level; l++) ruined += value(levelCost(rules.buildings, rules.terrain, id, l, geo));
  }
  if (o.fortLevel < p.fortLevel) ruined += value(fortLevelCost(rules.buildings, rules.terrain, p.fortLevel, geo));
  const lost = ruined + value(baseProduction(rules.terrain, geo)) * o.penaltyPct * o.penaltyHours + (p.morale - o.morale) * S.moralePoint;
  const need = state.realms[realmId].upkeepUnpaid ? S.brokeLoot : 1;
  return value(o.loot) * need * (0.5 + weights.plunder) - lost * keep * (1 - weights.plunder / 2)
    + ruined * (1 - keep) * S.denied + o.trustChange * S.trustPoint * weights.honor;
}
