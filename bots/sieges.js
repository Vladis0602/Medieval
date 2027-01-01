// How a bot fights its sieges (M11, GDD §14, §18, D-149). A blockade always wins in the end, but every
// hour costs strength and time. So, for each castle it besieges, every hour:
//   Storm    if the forecast (the real combat code) says the assault costs no more than waiting would.
//   Bombard  as soon as the siege has an engine: the garrison starves on all the same.
//   Engines  built on site while each saves enough hours, if the breach makes the assault worth it.
// Against a strong castle the price of the first engine is saved on the way there (bots/siegeTrain.js, D-338).
// It owns a Siege Workshop once it is at war or besieges a strong castle: engines need the know-how.
// As the besieged it sallies out when that costs the besiegers more than the garrison, or breaks them,
// and for a last blow when the castle is about to fall.
// Relief is a matter for the field armies (general.js). A behaviour of bots/index.js.

import { realmCost, realmHours } from "../engine/greatWorks.js";
import { warsOf } from "../engine/diplomacy.js";
import { battleIn } from "../engine/battles.js";
import { occupationStatus } from "../engine/capture.js";
import { forecastAssault, forecastSally } from "../engine/forecast.js";
import { siegeStatus, engineDamagePerHour } from "../engine/siege.js";
import { siteCost, siteCrew, siteEngines, siteHours, missingKnowHow, worksOf } from "../engine/siegeworks.js";
import { armyLosses } from "../engine/supply.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { outfit } from "./barracks.js";
import { relieved } from "./caution.js";
import { seasonNow } from "./intel.js";
import { incomeOf, upkeepOf } from "./ledger.js";
import { fillChest, reserve } from "./siegeTrain.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function sieges(bot) {
  const { rules, world, state, realmId } = bot;
  const out = [];
  const mine = [];
  for (const pid of world.provinceIds) {
    if (!state.provinces[pid].occupation || battleIn(state, pid)) continue;
    const siege = siegeStatus(rules, world, state, pid);
    if (!siege) continue;
    if (state.provinces[pid].owner === realmId) out.push(...sally(bot, pid));
    else if (siege.armies.some((id) => state.armies[id].owner === realmId && state.armies[id].units)) mine.push({ pid, siege });
  }
  for (const s of mine) out.push(...besiege(bot, s.pid, s.siege));
  fillChest(bot);
  return [...out, ...workshop(bot, mine)];
}

/** One castle: storm, bombard or build, in that order. */
function besiege(bot, pid, siege) {
  const { rules, world, state, realmId, allowed, busy } = bot;
  const name = world.provinces[pid].name;
  const armies = siege.armies.map((id) => state.armies[id]).filter((a) => a.owner === realmId && !busy.has(a.id));
  if (!armies.length) return [];
  const [{ id: armyId }] = armies;
  const wait = waiting(bot, pid, armies);
  const now = verdict(bot, forecastAssault(rules, world, state, armyId), wait.hours, wait.loss);
  if (now.good && allowed("Assault", { armyId })) {
    for (const a of armies) busy.add(a.id);
    return [{ type: "Assault", payload: { armyId }, why: `Storm ${name}: it costs us about ${Math.round(now.cost * 100)}% of our strength, against ${Math.round(wait.hours)} more hours of siege` }];
  }
  const out = [];
  if (siege.stance === "blockade" && allowed("SiegeStance", { armyId, stance: "bombard" })) {
    out.push({ type: "SiegeStance", payload: { armyId, stance: "bombard" }, why: `Our engines batter the walls of ${name} while the garrison starves` });
  }
  return [...out, ...engines(bot, pid, siege, armies, wait)];
}

/** How long starving them out still takes, and the share of our strength an hour of it costs. */
function waiting({ rules, world, state, ...bot }, pid, armies) {
  const hours = (occupationStatus(rules, world, state, pid).captureAt - state.time) / MS_PER_HOUR;
  const season = seasonNow({ rules, world, state, ...bot });
  const loss = Math.max(...armies.map((a) => armyLosses(rules, world, state, a, pid, season).pctPerHour)) / 100;
  return { hours, loss };
}

/** Is an assault worth it? What it costs against losses and time while waiting; never more than a bold bot accepts. */
function verdict({ rules, weights }, forecast, hours, loss) {
  const S = rules.data.bots.global.sieges;
  if (forecast?.winner !== "attacker") return { good: false, cost: 1 };
  const cost = 1 - forecast.attacker.strengthEnd;
  const waitCost = 1 - (1 - Math.min(1, loss + S.hourWorth)) ** hours;
  return { good: cost <= Math.min(waitCost, S.maxCost + S.maxCostPerRisk * weights.riskTolerance), cost };
}

/** Order one more engine if it shortens the siege by minSavedHours, and the breach opens the way for an assault. */
function engines(bot, pid, siege, armies, wait) {
  const { rules, world, state, realmId, allowed, purse } = bot;
  const { minSavedHours } = rules.data.bots.global.sieges;
  const keepGold = reserve(bot, pid);
  if (siege.breached || !(siege.hp > 0)) return [];
  const { terrain } = world.provinces[pid];
  const { ok, engineer } = siteCrew(rules, state, armies);
  if (!ok) return [];
  const p = state.provinces[pid];
  const breached = { ...state, provinces: { ...state.provinces, [pid]: { ...p, fortHp: 0 } } };
  if (!verdict(bot, forecastAssault(rules, world, breached, armies[0].id), wait.hours, wait.loss).good) return [];
  const rate = (unit) => engineDamagePerHour(rules, { [unit]: 1 }, siege.fortLevel, terrain);
  const hoursFor = (unit) => realmHours(rules, world, state, realmId, "force", siteHours(rules, unit, terrain, engineer));
  const jobs = worksOf(p, realmId);
  let ready = 0;
  const coming = jobs.map((j) => {
    ready = (j.finishAt === null ? ready + hoursFor(j.unit) : Math.max(0, (j.finishAt - state.time) / MS_PER_HOUR));
    return { at: ready, rate: rate(j.unit) };
  });
  const before = Math.min(wait.hours, breachHours(siege.hp, siege.perHour, coming));
  const options = siteEngines(rules.units, world.realms[realmId].culture).filter((u) => !missingKnowHow(rules, state, realmId, u)).map((unit) => {
    const at = ready + hoursFor(unit);
    const saved = before - breachHours(siege.hp, siege.perHour, [...coming, { at, rate: rate(unit) }]);
    return { unit, saved, cost: realmCost(rules, world, state, realmId, "force", siteCost(rules, unit, terrain)) };
  }).filter((x) => x.saved >= minSavedHours).sort((a, b) => b.saved / b.cost.gold - a.saved / a.cost.gold);
  for (const { unit, saved, cost } of options) {
    const payload = { armyId: armies[0].id, unit };
    if (!purse.covers(cost, keepGold)) {
      // Worth saving for, if the gold comes in while the engine still helps: nobody else gets to spend it.
      const income = (incomeOf(bot).gold ?? 0) - (upkeepOf(bot)?.total.gold ?? 0);
      const others = Object.fromEntries(Object.entries(cost).filter(([r]) => r !== "gold"));
      if (purse.covers(others) && income > 0 && (cost.gold + keepGold - purse.left("gold")) / income <= saved - minSavedHours) { purse.pay(cost); return []; }
      continue;
    }
    if (!allowed("BuildEngine", payload)) continue;
    purse.pay(cost);
    return [{ type: "BuildEngine", payload, why: `${rules.units[unit].name} for the siege of ${world.provinces[pid].name}: it breaches the walls about ${Math.round(saved)} h sooner than we would have the castle` }];
  }
  return [];
}

/** Hours until the walls fall, with `perHour` now and more engines coming ({at, rate}, by time). */
export function breachHours(hp, perHour, coming) {
  let t = 0;
  let rate = perHour;
  for (const e of coming) {
    if (rate > 0 && hp <= rate * (e.at - t)) break;
    hp -= rate * (e.at - t);
    t = e.at;
    rate += e.rate;
  }
  return rate > 0 ? t + hp / rate : Infinity;
}

/** The besieged garrison's one round: worth it if the besiegers break, or lose more than it does, or when all is lost anyway. */
function sally(bot, pid) {
  const { rules, world, state, realmId, weights, allowed } = bot;
  const S = rules.data.bots.global.sieges;
  if (!allowed("Sally", { provinceId: pid })) return [];
  const f = forecastSally(rules, world, state, pid);
  if (!f) return [];
  const falls = (occupationStatus(rules, world, state, pid).captureAt - state.time) / MS_PER_HOUR;
  const help = relieved(bot, pid);
  if (falls <= S.lastStandHours && !help) return [{ type: "Sally", payload: { provinceId: pid }, why: `${world.provinces[pid].name} falls within ${Math.ceil(falls)} h and no help is coming: a last blow` }];
  if (!(f.besiegersBroke || (f.attacker.strengthEnd >= S.sallyMinLeft && f.defender.lostValue >= f.attacker.lostValue * (S.sallyGain - S.sallyGainPerRisk * weights.riskTolerance)))) return [];
  return [{ type: "Sally", payload: { provinceId: pid }, why: f.besiegersBroke ? `The garrison of ${world.provinces[pid].name} can break the siege` : `The garrison of ${world.provinces[pid].name} hurts the besiegers more than they hurt it` }];
}

/** The know-how for engines, once there is a castle to batter. */
function workshop(bot, mine) {
  const { rules, world, state, realmId } = bot;
  const { workshopFromFort } = rules.data.bots.global.sieges;
  const war = warsOf(state, realmId).length > 0;
  if (state.realms[realmId].upkeepUnpaid || !(war || mine.some((s) => s.siege.fortLevel >= workshopFromFort))) return [];
  const list = siteEngines(rules.units, world.realms[realmId].culture);
  if (list.some((u) => !missingKnowHow(rules, state, realmId, u))) return [];
  const [unit] = list.sort((a, b) => rules.units[a].value - rules.units[b].value);
  return unit ? outfit(bot, unit, rules.units[unit].name) : [];
}
