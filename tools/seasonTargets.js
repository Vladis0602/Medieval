// The levy cost and winter loss targets of GDD §22 (balance_targets.json "seasonTargets") with the
// real engine. Used by tools/simulator.html, tools/season_sim.js and the tests. Dev tooling, not
// game code. Results have the shape of runAllTargets() in balance.js, values in %.

import { createEngine, MS_PER_HOUR, readyLevies, realmIncome, realmRoster, unitRequirement, weatherAttrition } from "../engine/index.js";
import { median, status } from "./balance.js";

/** Hours between two looks at the income: production changes slowly, with morale. */
const SAMPLE_HOURS = 6;

const spread = (values) => ({ median: median(values), min: Math.min(...values), max: Math.max(...values) });

/** Every ready levy company of every realm is raised at once. */
function raiseAll(engine, world, state, realmIds) {
  const raised = {};
  let s = state;
  for (const realmId of realmIds) {
    const unit = realmRoster(engine.rules.units, world.realms[realmId].culture, "levy")
      .find((u) => Object.keys(unitRequirement(engine.rules.buildings, u).needs).length === 0);
    raised[realmId] = 0;
    for (const pid of world.provinceIds) {
      const n = s.provinces[pid].owner === realmId ? readyLevies(s.provinces[pid]) : 0;
      if (n < 1) continue;
      const r = engine.applyOrder(s, { orderId: `raise_${pid}`, playerId: `player_${realmId}`, issuedAt: s.time, type: "RaiseLevies", payload: { provinceId: pid, units: { [unit]: n } } }, s.time);
      if (!r.ok) throw new Error(`season targets: levies in ${pid} not raised: ${r.reason}`);
      s = r.state;
      raised[realmId] += n;
    }
  }
  return { state: s, raised };
}

/** What each realm produces over `hours`, before upkeep, in gold value, and the state after them. */
function earned(engine, world, state, realmIds, hours) {
  const value = engine.rules.data.economy.resourceValue;
  const sum = Object.fromEntries(realmIds.map((r) => [r, 0]));
  let s = state;
  for (let h = SAMPLE_HOURS / 2; h < hours; h += SAMPLE_HOURS) {
    s = engine.advanceTo(s, state.time + h * MS_PER_HOUR);
    const income = realmIncome(engine.rules, world, s);
    for (const r of realmIds) for (const [res, n] of Object.entries(income[r])) sum[r] += n * (value[res] ?? 0) * SAMPLE_HOURS;
  }
  return { sum, end: engine.advanceTo(s, state.time + hours * MS_PER_HOUR) };
}

/**
 * What it costs each realm to keep every levy raised for a whole season, in % of what it would have
 * produced: `lost` is production not made; `total` adds the grain the levies eat.
 * @param {{seasons?: number}} [opts]  only the first few seasons of the scenario
 * @returns {Record<string, Record<string, {lost: number, total: number}>>}  season → realm
 */
export function levySeasonCost(rules, world, { seasons = rules.terrain.seasons.order.length } = {}) {
  const engine = createEngine(rules, { world });
  const realmIds = world.realmIds.filter((r) => !world.realms[r].minor);
  let before = engine.createGame({ gameSeed: 1, players: realmIds.map((r) => ({ id: `player_${r}`, realmId: r })) });
  const { order, lengthDays } = rules.terrain.seasons;
  const first = order.indexOf(world.scenario.startSeason);
  const hours = lengthDays * 24;
  const out = {};
  for (let i = 0; i < seasons; i++) {
    const { state, raised } = raiseAll(engine, world, before, realmIds);
    const { sum: peace, end } = earned(engine, world, before, realmIds, hours);
    const { sum: levied } = earned(engine, world, state, realmIds, hours);
    before = end; // the next season follows the peaceful one
    out[order[(first + i) % order.length]] = Object.fromEntries(realmIds.map((r) => {
      const lost = peace[r] - levied[r];
      const eaten = raised[r] * rules.data.units.economy.upkeep.levyGrainPerHour * hours * rules.data.economy.resourceValue.grain;
      return [r, { lost: (100 * lost) / peace[r], total: (100 * (lost + eaten)) / peace[r] }];
    }));
  }
  return out;
}

/** % of its strength an army that is fed loses to the weather abroad over `forDays` days. */
export function weatherLoss(rules, { terrain, climate, season, forDays }) {
  const perHour = weatherAttrition(rules.terrain, { terrain, climate }, season, "light_infantry", false);
  return 100 * (1 - (1 - perHour / 100) ** (forDays * 24));
}

/**
 * Run every season target.
 * @param {import("../engine/rules.js").Rules} rules
 * @param {any} targets  balance_targets.json
 * @param {import("../engine/world.js").World} world  the scenario whose realms raise their levies
 */
export function runSeasonTargets(rules, targets, world) {
  const costs = levySeasonCost(rules, world);
  const results = targets.seasonTargets.map((t) => {
    if (t.type === "winter_loss") {
      const value = weatherLoss(rules, t);
      return { ...t, value, ok: value >= t.min && value <= t.max };
    }
    if (t.type !== "levy_cost") throw new Error(`season targets: unknown type "${t.type}"`);
    const of = (key) => Object.fromEntries(t.seasons.map((s) => [s, spread(Object.values(costs[s]).map((c) => c[key]))]));
    const detail = of("lost");
    const middle = (t.min + t.max) / 2;
    // The season furthest from the middle of the range speaks for all of them.
    const value = Object.values(detail).map((d) => d.median).sort((a, b) => Math.abs(b - middle) - Math.abs(a - middle))[0];
    return { ...t, value, detail, withGrain: of("total"), ok: value >= t.min && value <= t.max };
  });
  for (const r of results) r.status = status(r);
  return results;
}
