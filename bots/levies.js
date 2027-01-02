// When a bot raises its levies and when it sends them home (M11, GDD §12, §18, D-147). Raised
// levies cost their province a good part of its output, most of all at harvest: they are called when
// an enemy army comes near, in Autumn and Winter (or without gold) only once it is in the land, and
// go home when it has left. At war with a neighbour in Spring and Summer, a share of the provinces
// that grows with aggression sends its levies on campaign too (general.js leads them), and in the
// match's last Winter as well: there is no harvest left to spare them for (D-331).
// A behaviour of bots/index.js.

import { missingBuilding, realmRoster } from "../engine/recruitment.js";
import { levyCost, readyLevies } from "../engine/levies.js";
import { disbandPlan } from "../engine/orders/levies.js";
import { raisedLevies } from "../engine/raised.js";
import { armyProvince } from "../engine/supply.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { inTime, resting } from "./campaign.js";
import { around, campaigning, seasonNow, sum, threatsTo, tradePerHour } from "./intel.js";
import { incomeOf, upkeepOf } from "./ledger.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function levies(bot) {
  const { levies: { onlyIfInvaded }, war } = bot.rules.data.bots.global;
  const rest = resting(bot, onlyIfInvaded);
  const poor = runsOut(bot, "gold");
  // Better to face an enemy with fewer than to let every soldier go hungry.
  if (bot.state.realms[bot.realmId].upkeepUnpaid && runsOut(bot, "grain")) return sendHome(bot, "We can't feed our levies any longer");
  const threats = threatsTo(bot).filter((t) => t.inside || !(poor || rest));
  if (threats.length) return raise(bot, threats);
  if (!poor && campaigning(bot)) return inTime(bot, war.daysAhead * 24) ? muster(bot) : []; // too late to call more
  return sendHome(bot, rest ? `It is ${seasonNow(bot)} and no enemy is in our land` : poor ? "The treasury is nearly empty and no enemy is in our land" : "No enemy is near");
}

/** What the realm earns of a resource per hour, trade included, less what it spends; levies still mustering will eat too. */
function netPerHour(bot, r) {
  const { rules, state, realmId } = bot;
  const net = (incomeOf(bot)[r] ?? 0) - (upkeepOf(bot)?.total[r] ?? 0) + tradePerHour(state, realmId, r);
  if (r !== "grain") return net;
  const coming = Object.values(state.provinces).filter((p) => p.owner === realmId).reduce((s, p) => s + p.muster.reduce((n, j) => n + sum(j.units), 0), 0);
  return net - coming * rules.data.units.economy.upkeep.levyGrainPerHour;
}

/** Does the realm spend more of a resource than it earns, with less in store than that takes in reserveHours? */
function runsOut(bot, r) {
  return bot.state.realms[bot.realmId].resources[r] < -netPerHour(bot, r) * bot.rules.data.bots.global.levies.reserveHours;
}

/** How many more levy companies the grain in store feeds for reserveHours, after what is being used up already. */
function canFeed(bot) {
  const { reserveHours } = bot.rules.data.bots.global.levies;
  const spare = bot.state.realms[bot.realmId].resources.grain + Math.min(0, netPerHour(bot, "grain")) * reserveHours;
  return Math.max(0, Math.floor(spare / (bot.rules.data.units.economy.upkeep.levyGrainPerHour * reserveHours)));
}

/** Call up levies around each threat, cheapest provinces first, until there are enough to meet it. */
function raise(bot, threats) {
  const { rules, world, state, realmId, allowed } = bot;
  const { match } = rules.data.bots.global.levies;
  let fed = canFeed(bot);
  const called = {};
  const out = [];
  for (const t of threats) {
    const near = around(world, t.at).filter((pid) => state.provinces[pid].owner === realmId);
    let short = Math.ceil(t.companies * match - defenders(state, realmId, near) - near.reduce((s, pid) => s + (called[pid] ?? 0), 0));
    const price = (pid) => sum(levyCost(rules, world, state, pid).lost) / readyLevies(state.provinces[pid]);
    const ready = near.filter((pid) => !called[pid] && readyLevies(state.provinces[pid]) > 0).sort((a, b) => price(a) - price(b));
    for (const pid of ready) {
      // One company costs the province as much as all of them: call everyone.
      const n = Math.min(readyLevies(state.provinces[pid]), fed);
      if (short <= 0 || n <= 0) break;
      const payload = { provinceId: pid, units: mix(bot, pid, n) };
      if (!allowed("RaiseLevies", payload)) continue;
      called[pid] = n;
      short -= n;
      fed -= n;
      out.push({ type: "RaiseLevies", payload, why: `About ${Math.round(t.companies)} companies of ${world.realms[t.owner].name} are in ${world.provinces[t.at].name}: call up ${n} from ${world.provinces[pid].name}` });
    }
  }
  return out;
}

/** Levies for our own campaign: the cheapest provinces, until enough of them have theirs in the field. */
function muster(bot) {
  const { rules, world, state, realmId, weights, allowed } = bot;
  const { campaignShare } = rules.data.bots.global.levies;
  const own = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const raised = raisedLevies(state);
  let left = Math.round(own.length * campaignShare * weights.aggression) - own.filter((pid) => raised[pid] > 0).length;
  let fed = canFeed(bot);
  const price = (pid) => sum(levyCost(rules, world, state, pid).lost) / readyLevies(state.provinces[pid]);
  const out = [];
  for (const pid of own.filter((x) => !(raised[x] > 0) && readyLevies(state.provinces[x]) > 0).sort((a, b) => price(a) - price(b))) {
    const n = Math.min(readyLevies(state.provinces[pid]), fed);
    if (left <= 0 || n <= 0) break;
    const payload = { provinceId: pid, units: mix(bot, pid, n) };
    if (!allowed("RaiseLevies", payload)) continue;
    left -= 1;
    fed -= n;
    out.push({ type: "RaiseLevies", payload, why: `We are at war and the season is good: ${n} from ${world.provinces[pid].name} join the campaign` });
  }
  return out;
}

/** The realm's companies in these provinces: field armies, and levies mustering. */
function defenders(state, realmId, pids) {
  const armies = Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field" && pids.includes(armyProvince(a, state.time)));
  return armies.reduce((s, a) => s + sum(a.units), 0) + pids.reduce((s, pid) => s + state.provinces[pid].muster.reduce((n, j) => n + sum(j.units), 0), 0);
}

/** Levies of every kind the province can raise, in equal parts; spearmen take the odd one. */
function mix({ rules, world, state, realmId }, pid, n) {
  const kinds = realmRoster(rules.units, world.realms[realmId].culture, "levy").filter((u) => !missingBuilding(rules.buildings, u, state.provinces[pid].buildings));
  const units = {};
  for (let i = 0; i < n; i++) units[kinds[i % kinds.length]] = (units[kinds[i % kinds.length]] ?? 0) + 1;
  return units;
}

/**
 * Levies called from a province go home. Asked once a day, so that an enemy moving in
 * and out of sight doesn't call them up and send them home by the hour.
 */
function sendHome({ rules, world, state, realmId, allowed, busy }, reason) {
  const { sendHomeEveryHours, maxLost } = rules.data.bots.global.levies;
  const hour = Math.floor(state.time / MS_PER_HOUR) % sendHomeEveryHours;
  if (hour > 1) return []; // the second hour is for those split off in the first
  const out = [];
  for (const a of Object.values(state.armies)) {
    if (a.owner !== realmId || a.role !== "field" || !Object.keys(a.homes ?? {}).length || !allowed("Disband", { armyId: a.id })) continue;
    const plan = Object.values(disbandPlan(rules, world, state, a));
    const lost = plan.reduce((s, x) => s + x.back - x.kept, 0);
    const called = calledUp(a);
    if (lost <= maxLost) {
      busy.add(a.id);
      out.push({ type: "Disband", payload: { armyId: a.id }, why: `${reason}: the levies go home to work the land` });
    } else if (hour === 0 && sum(called) > 0 && allowed("Split", { armyId: a.id, units: called })) {
      busy.add(a.id);
      out.push({ type: "Split", payload: { armyId: a.id, units: called }, why: `${Math.round(lost)} levies of this army have no place to go back to: only the others are sent home` });
    }
  }
  return out;
}

/** The whole companies in an army that come from the realm's provinces now. */
function calledUp(army) {
  const units = {};
  for (const home of Object.values(army.homes)) for (const [u, n] of Object.entries(home)) units[u] = (units[u] ?? 0) + n;
  return Object.fromEntries(Object.entries(units).map(([u, n]) => [u, Math.floor(n + 1e-6)]).filter(([, n]) => n > 0));
}
