// The commander targets of GDD §22 (balance_targets.json "commanderTargets", D-134) played out in the
// real game: two armies, each put under a commander by order, meet in a plain; the attacker marches
// in. C1 and C2 in balance.js check the same numbers in the combat formulas alone. Used by
// tools/simulator.html, tools/season_sim.js and the tests. Dev tooling, not game code.

import { createEngine, MS_PER_HOUR, pairKey } from "../engine/index.js";
import { median, status } from "./balance.js";

const GIVE_UP_HOURS = 24 * 5;

/**
 * Where the armies meet: a plain of a realm with nothing that helps its defender (no river), and
 * the nearest plain beside it, where the attacker starts (a short march, so nobody goes hungry).
 */
function field(rules, world, state) {
  const plain = (id) => world.provinces[id].terrain === "plains";
  const open = (id) => plain(id) && !world.provinces[id].features.some((f) => rules.terrain.features[f].defenderBonusAdd);
  const pairs = world.provinceIds.filter((id) => open(id) && !world.realms[state.provinces[id].owner].minor)
    .flatMap((id) => world.provinces[id].neighbors.filter((n) => n.link === "land" && plain(n.id)).map((n) => ({ pid: id, from: n.id, km: n.km })));
  if (!pairs.length) throw new Error("commander targets: no open plain beside another on this map");
  return pairs.reduce((best, p) => (p.km < best.km ? p : best));
}

/**
 * The attacker's march, up to the moment before he arrives.
 * @param {any} engine
 * @param {import("../engine/world.js").World} world
 * @param {any} start  the state of a new game (not changed)
 * @param {{units: Record<string, number>, unitsB?: Record<string, number>, martialA: number, martialB: number}} t
 */
function march(engine, world, start, t) {
  let s = structuredClone(start);
  const { pid, from } = field(engine.rules, world, s);
  const defender = s.provinces[pid].owner;
  const attacker = world.realmIds.find((r) => r !== defender && !world.realms[r].minor);
  s.provinces[from].owner = attacker;
  for (const id of [pid, from]) Object.assign(s.provinces[id], { fortLevel: 0, fortHp: 0 });
  s.relations = { [pairKey(attacker, defender)]: { status: "war", since: 0 } };
  const armyOf = (realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");
  const a = { ...armyOf(attacker), location: from, units: { ...t.units }, homes: {} };
  const b = { ...armyOf(defender), location: pid, units: { ...(t.unitsB ?? t.units) }, homes: {} };
  s.armies = { [a.id]: a, [b.id]: b };
  const order = (realm, type, payload) => {
    const r = engine.applyOrder(s, { orderId: `${realm}_${type}`, playerId: `bot_${realm}`, issuedAt: s.time, type, payload }, s.time);
    if (!r.ok) throw new Error(`commander targets: ${type}: ${r.reason}`);
    s = r.state;
  };
  for (const [realm, army, martial] of [[attacker, a, t.martialA], [defender, b, t.martialB]]) {
    const c = Object.values(s.characters).find((x) => x.realmId === realm && x.role === "commander");
    s = { ...s, characters: { ...s.characters, [c.id]: { ...c, martial, traits: [], location: army.location } } };
    order(realm, "AssignCommander", { characterId: c.id, armyId: army.id });
  }
  order(attacker, "Move", { armyId: a.id, provinceId: pid });
  return engine.advanceTo(s, Math.floor(s.events.find((e) => e.type === "ArmyMoveOrdered").payload.etaAt) - 1);
}

/**
 * The battle after a march, with the luck of one seed.
 * @returns {{eff: number, won: boolean}}  value destroyed ÷ value lost by the attacker; did he win?
 */
function fight(engine, marched, gameSeed) {
  let s = { ...marched, gameSeed };
  for (let h = 2; h <= GIVE_UP_HOURS; h += 2) {
    s = engine.advanceTo(s, marched.time + h * MS_PER_HOUR);
    const end = s.events.find((e) => e.type === "BattleResolved")?.payload;
    if (end) return { eff: end.lostValue.b / end.lostValue.a, won: end.winner === "a" };
  }
  throw new Error("commander targets: the battle never ended");
}

/**
 * Run every commander target. "worth": how much better the attacker trades than the same army under
 * an average commander (so the wear of his march cancels out). "won": % of the battles he wins.
 * @param {import("../engine/rules.js").Rules} rules
 * @param {any} targets  balance_targets.json
 * @param {import("../engine/world.js").World} world
 */
export function runCommanderTargets(rules, targets, world) {
  const engine = createEngine(rules, { world });
  const start = engine.createGame({ gameSeed: 1, players: [] });
  const done = new Map(); // targets share battles
  const fights = (t) => {
    const key = JSON.stringify([t.units, t.unitsB, t.martialA, t.martialB, t.seeds]);
    if (!done.has(key)) {
      const marched = march(engine, world, start, t);
      done.set(key, Array.from({ length: t.seeds }, (_, i) => fight(engine, marched, i + 1)));
    }
    return done.get(key);
  };
  const trade = (t) => median(fights(t).map((x) => x.eff));
  return targets.commanderTargets.map((t) => {
    if (t.type !== "worth" && t.type !== "won") throw new Error(`commander targets: unknown type "${t.type}"`);
    const value = t.type === "worth" ? trade(t) / trade({ ...t, martialA: t.martialB }) : (100 * fights(t).filter((x) => x.won).length) / t.seeds;
    const r = { ...t, unit: t.type === "won" ? "%" : "×", value, ok: value >= t.min && value <= t.max };
    return { ...r, status: status(r) };
  });
}
