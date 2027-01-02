// Balance targets with the real JS combat engine: the JS twin of run_all() in tools/combat_sim.py.
// Used by tools/simulator.html (browser) and the parity test (Node). Dev tooling, not game code.
//
// Randomness: "python" (default) uses a CPython-compatible Mersenne Twister, so seed s gives the
// same battle as combat_sim.py's random.Random(s), and every number matches the Python report.
// "engine" uses the game's own engine/rng.js streams instead (a robustness check: different
// seeds, same balance).

import { simulateBattle, battleSummary, hoursToBreach } from "../engine/combat.js";
import { borderFortDef } from "../engine/borderForts.js";
import { battleEffects } from "../engine/characters.js";
import { seed as engineSeed } from "../engine/rng.js";
import { PyRandom } from "./pyrandom.js";

/** Python's statistics.median. */
export function median(values) {
  const v = [...values].sort((x, y) => x - y);
  const n = v.length;
  if (n === 0) throw new Error("median of nothing");
  return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}

/** Equal-cost army: company counts for value shares of a budget. */
function makeArmy(rules, shares, budget) {
  const units = {};
  for (const [id, sh] of Object.entries(shares)) {
    const u = rules.units[id];
    if (!u) throw new Error(`balance: unknown unit "${id}"`);
    units[id] = (budget * sh) / u.value;
  }
  return units;
}

function randomSource(seedValue, rngKind) {
  if (seedValue === null) return () => null;
  const stream = rngKind === "engine" ? engineSeed(seedValue, "balance") : new PyRandom(seedValue);
  return () => stream; // one stream for the whole battle, as in combat_sim.py
}

/**
 * One equal-cost battle: A attacks, B defends.
 * @returns {{eff: number, rounds: number, lostA: number, lostB: number, winner: string|null}}
 */
export function battle(rules, targets, a, b, { terrain = "plains", fort = 0, martial = [5, 5], seed = null, budget, rng = "python", traits = [[], []], borderFort = 0, ranks = [{}, {}] } = {}) {
  const total = budget ?? targets.budget;
  const defends = battleEffects(rules, traits[1], true); // on its own land
  if (borderFort) defends.effects.borderFortBonus = borderFortDef(rules.buildings, borderFort).defenderBonus;
  const result = simulateBattle(rules, {
    attacker: { units: makeArmy(rules, a, total), martial: martial[0], ...battleEffects(rules, traits[0], false), veterans: ranks[0] },
    defender: { units: makeArmy(rules, b, total), martial: martial[1], ...defends, veterans: ranks[1] },
    terrain,
    fortLevel: fort,
  }, { randomForRound: randomSource(seed, rng) });
  const s = battleSummary(rules, result);
  return { eff: s.efficiency, rounds: s.rounds, lostA: s.lostValue.a, lostB: s.lostValue.b, winner: s.winner };
}

/** Median efficiency and rounds over seeds 0..n-1 (n = 0: one battle without randomness). */
function medianBattle(rules, targets, a, b, opts = {}) {
  const n = opts.seeds ?? targets.seeds;
  if (n === 0) return battle(rules, targets, a, b, { ...opts, seed: null });
  const rs = [];
  for (let s = 0; s < n; s++) rs.push(battle(rules, targets, a, b, { ...opts, seed: s }));
  return { eff: median(rs.map((x) => x.eff)), rounds: median(rs.map((x) => x.rounds)) };
}

/** Cost-efficiency matrix: row attacks column, median over seeds, on one terrain. */
export function efficiencyMatrix(rules, targets, unitIds, opts = {}) {
  const m = {};
  for (const a of unitIds) for (const b of unitIds) m[`${a}|${b}`] = medianBattle(rules, targets, { [a]: 1 }, { [b]: 1 }, opts).eff;
  return m;
}

const within = (v, min, max) => (min === undefined || v >= min) && (max === undefined || v <= max);

/** pass / too high / too low for a result with a value and min/max. */
export function status(r) {
  if (r.ok) return "pass";
  if (r.value === null || r.value === undefined) return "fail";
  const max = r.max ?? r.maxHours;
  return max !== undefined && r.value > max ? "too high" : "too low";
}

function runOther(rules, targets, o, mb, opts) {
  const core = targets.coreField;
  switch (o.type) {
    case "overall_strength": {
      const M = efficiencyMatrix(rules, targets, o.units, opts);
      const det = {};
      for (const a of o.units) {
        const logs = [...o.units.map((b) => Math.log(M[`${a}|${b}`])), ...o.units.map((b) => -Math.log(M[`${b}|${a}`]))];
        det[a] = Math.exp(logs.reduce((s, x) => s + x, 0) / logs.length);
      }
      return { value: null, detail: det, matrix: M, ok: Object.values(det).every((v) => o.min <= v && v <= o.max) };
    }
    case "mirror_rounds": {
      const rr = Object.fromEntries(o.units.map((k) => [k, mb({ [k]: 1 }, { [k]: 1 }).rounds]));
      const med = median(Object.values(rr));
      const ok = o.min <= med && med <= o.max &&
        Object.values(rr).every((v) => (o.eachMin ?? o.min) <= v && v <= (o.eachMax ?? o.max));
      return { value: med, detail: rr, ok };
    }
    case "fort_assault": {
      const v = 1 / mb(o.a, o.b, { fort: o.fortLevel }).eff;
      return { value: v, ok: v >= o.min };
    }
    case "commander": {
      const v = mb(o.units, o.units, { martial: [o.martialA, o.martialB] }).eff;
      return { value: v, ok: o.min <= v && v <= o.max };
    }
    case "veteran": {
      const detail = {};
      for (const [k, r] of Object.entries(o.ranks)) detail[k] = mb(o.units, o.units, { ranks: [Object.fromEntries(Object.keys(o.units).map((u) => [u, r])), {}] }).eff;
      const v = Object.values(detail);
      return { ...o, value: median(v), detail, ok: v.every((x) => within(x, o.min, o.max)) };
    }
    case "trait": {
      const det = {};
      for (const [t, { side, units }] of Object.entries(o.traits)) {
        const { eff } = mb(units, units, { traits: side === "a" ? [[t], []] : [[], [t]] });
        det[t] = side === "a" ? eff : 1 / eff;
      }
      return { value: median(Object.values(det)), detail: det, ok: Object.values(det).every((v) => o.min <= v && v <= o.max) };
    }
    case "siege_time": {
      const h = hoursToBreach(rules, o.engine, o.count, o.fortLevel, "plains");
      return { value: h, ok: o.minHours <= h && h <= o.maxHours };
    }
    case "siege_time_equal_cost": {
      const n = (o.count * rules.units[o.engine].value) / rules.units[o.alt].value;
      const h = hoursToBreach(rules, o.alt, n, o.fortLevel, "plains");
      return { value: h, ok: h >= o.minHours };
    }
    case "unique_vs_core": {
      const det = {};
      for (const [uid, u] of Object.entries(rules.units)) {
        if (!u.baseUnit) continue;
        const ratios = core.map((opp) => mb({ [uid]: 1 }, { [opp]: 1 }).eff / mb({ [u.baseUnit]: 1 }, { [opp]: 1 }).eff);
        det[uid] = { median: median(ratios), max: Math.max(...ratios), min: Math.min(...ratios) };
      }
      const ok = Object.values(det).every((d) => 1 - o.tolerance <= d.median && d.median <= 1 + o.tolerance);
      return { value: null, detail: det, ok };
    }
    default:
      throw new Error(`balance: unknown target type "${o.type}"`);
  }
}

/** Every target at sea (seaTargets): the JS twin of run_sea() in combat_sim.py. */
export function runSeaTargets(rules, targets, opts = {}) {
  const mb = (a, b, waters) => medianBattle(rules.sea, targets, a, b, { ...opts, terrain: waters });
  const eff = (a, b, waters) => mb({ [a]: 1 }, { [b]: 1 }, waters).eff;
  const allIn = (t, det) => Object.values(det).every((v) => t.min <= v && v <= t.max);
  const run = {
    matchup(t) { const value = mb(t.a, t.b, t.waters).eff; return { value, ok: within(value, t.min, t.max) }; },
    overall(t) {
      const mean = (list) => list.reduce((s, x) => s + x, 0) / list.length;
      const detail = Object.fromEntries(t.ships.map((a) => [a, Math.exp(mean([...t.ships.map((b) => Math.log(eff(a, b, t.waters))), ...t.ships.map((b) => -Math.log(eff(b, a, t.waters)))]))]));
      return { value: null, detail, ok: allIn(t, detail) && t.ships.every((s) => detail[s] <= detail[t.best]) };
    },
    mirror_rounds(t) {
      const detail = Object.fromEntries(t.ships.map((a) => [a, mb({ [a]: 1 }, { [a]: 1 }, t.waters).rounds]));
      return { value: median(Object.values(detail)), detail, ok: allIn(t, detail) };
    },
    unique(t) {
      const all = Object.values(rules.sea.units);
      const base = all.filter((u) => !u.baseUnit).map((u) => u.id);
      const detail = Object.fromEntries(all.filter((u) => u.baseUnit).map((u) => [u.id, median(base.map((o) => eff(u.id, o, t.waters) / eff(u.baseUnit, o, t.waters)))]));
      return { value: null, detail, ok: Object.values(detail).every((v) => Math.abs(v - 1) <= t.tolerance) };
    },
  };
  return targets.seaTargets.map((t) => ({ ...t, ...run[t.type](t) })).map((r) => ({ ...r, status: status(r) }));
}

/**
 * Run every target in balance_targets.json.
 * @param {import("../engine/rules.js").Rules} rules
 * @param {any} targets  balance_targets.json
 * @param {{seeds?: number, rng?: "python"|"engine"}} [opts]
 * @returns {object[]} one result per target: the target fields plus value, ok, status, detail
 */
export function runAllTargets(rules, targets, opts = {}) {
  const cache = new Map();
  const mb = (a, b, extra = {}) => {
    const key = JSON.stringify([a, b, extra]);
    if (!cache.has(key)) cache.set(key, medianBattle(rules, targets, a, b, { ...opts, ...extra }));
    return cache.get(key);
  };
  const res = [];
  for (const m of targets.matchups) {
    if (m.a === "mixed") {
      const effs = Object.fromEntries(targets.coreField.map((k) => [k, mb(targets.mixedArmy, { [k]: 1 }).eff]));
      const agg = median(Object.values(effs));
      res.push({ ...m, value: agg, detail: effs, ok: within(agg, m.min, m.max) && Math.min(...Object.values(effs)) >= m.floor });
    } else {
      const v = mb(m.a, m.b).eff;
      res.push({ ...m, value: v, ok: within(v, m.min, m.max) || (v === Infinity && m.max >= 999) });
    }
  }
  for (const t of targets.terrainTargets) {
    const v = mb(t.a, t.b, { terrain: t.terrain }).eff;
    res.push({ ...t, value: v, ok: v >= (t.min ?? -1) && v <= (t.max ?? 1e9) });
  }
  for (const o of targets.otherTargets) res.push({ ...o, ...runOther(rules, targets, o, mb, opts) });
  for (const r of res) r.status = status(r);
  return res;
}
