// Battle resolution (GDD §10). Pure functions over plain-JSON battle objects. Every number comes
// from the rules (units.json combat, terrain.json, buildings.json forts). This code reproduces
// tools/combat_sim.py exactly: same formulas, same order of operations, same random draws
// (two per phase: attacker first, then defender), so a parity test can compare them battle by
// battle. Side "a" is the attacker, side "b" the defender (the side that was in the province first).

const PHASES = ["ranged", "melee", "siege"];

/**
 * @typedef {object} SideSetup
 * @property {Record<string, number>} units  company counts by unit id (continuous; 0.4 = a company at 40%)
 * @property {number|null} [martial]  commander's martial; null or missing = no commander
 * @property {number} [morale]        0–1 damage multiplier (default 1)
 * @property {Record<string, number>} [effects]  what the commander's traits do in battle (engine/characters.js battleEffects)
 * @property {Record<string, number>} [veterans]  average rank of the companies of a kind, 0 to 3 (engine/veterans.js)
 * @property {number} [retreatAt]     HP share below which this side retreats (default from data); units that
 *   hold out longer lower it (retreatShare)
 */

/**
 * @typedef {object} BattleSetup
 * @property {SideSetup} attacker
 * @property {SideSetup} defender
 * @property {string} terrain        terrain id of the province
 * @property {boolean} [river]       the province has a river (defender bonus)
 * @property {number} [fortLevel]    0–4; the defender holds the fort
 * @property {boolean} [breached]    the fort walls are breached (no wall penalty for attackers)
 */

/** Rng-like source of floats in [0, 1); null = randomness off (multiplier 1, used by the forecast). */
/** @typedef {{next: () => number} | null} RandomSource */

function hasAny(unit, tags) {
  return tags.some((t) => unit.tags.includes(t));
}

function getUnit(rules, id) {
  const u = Object.hasOwn(rules.units, id) ? rules.units[id] : null;
  if (!u) throw new Error(`combat: unknown unit "${id}"`);
  return u;
}

function makeSide(rules, setup) {
  const units = {};
  for (const [id, n] of Object.entries(setup.units ?? {})) {
    getUnit(rules, id);
    if (!Number.isFinite(n) || n < 0) throw new Error(`combat: bad count ${n} for "${id}"`);
    units[id] = n;
  }
  return {
    units,
    start: { ...units },
    hp0: sideHp(rules, units),
    ...commandOf(rules, setup),
  };
}

/** What a side's commander brings: martial, morale, the traits' effects and when he retreats. */
function commandOf(rules, setup) {
  return {
    martial: setup.martial ?? null,
    morale: setup.morale ?? 1,
    effects: { ...setup.effects },
    retreatAt: setup.retreatAt ?? rules.combat.retreatAtHpShare,
    ...(Object.keys(setup.veterans ?? {}).length && { veterans: { ...setup.veterans } }),
  };
}

/** Total HP of a side. */
function sideHp(rules, units) {
  let hp = 0;
  for (const [id, n] of Object.entries(units)) hp += n * getUnit(rules, id).hp;
  return hp;
}

/**
 * HP share below which a side retreats: its commander's (or the usual one), lowered by units that hold out
 * longer (`retreatShareMultiplier`) by their part of everything that has fought on this side (D-232).
 * @param {import("./rules.js").Rules} rules
 * @param {{start: Record<string, number>, hp0: number, retreatAt: number}} side
 */
export function retreatShare(rules, side) {
  let less = 0;
  for (const [id, n] of Object.entries(side.start)) {
    const u = getUnit(rules, id);
    if (u.retreatShareMultiplier !== undefined && side.hp0 > 0) less += (n * u.hp / side.hp0) * (1 - u.retreatShareMultiplier);
  }
  return side.retreatAt * (1 - less);
}

/** Share (by count) of a side's units having a tag. */
export function shareWithTag(rules, units, tag) {
  let tot = 0;
  for (const n of Object.values(units)) tot += n;
  let s = 0;
  for (const [id, n] of Object.entries(units)) if (getUnit(rules, id).tags.includes(tag)) s += n;
  return tot ? s / tot : 0;
}

/**
 * Damage multiplier from the commander: ±martialPctPerPointFromFive per point from 5;
 * no commander = −noCommanderPenalty.
 * @param {any} combat  rules.combat
 * @param {number|null} martial
 */
export function commanderMultiplier(combat, martial) {
  if (martial === null || martial === undefined) return 1 - combat.noCommanderPenalty;
  return 1 + combat.martialPctPerPointFromFive * (martial - 5);
}

/** Extra damage of a unit in a phase from its commander's traits, as a share (0.1 = +10%); they add up. */
function traitDamage(u, phase, fx) {
  return (fx.damagePct ?? 0) + (fx.vengeancePct ?? 0) + (fx.ownLandDamagePct ?? 0) + (phase === "melee" ? fx.meleeDamagePct ?? 0 : 0) +
    (u.tags.includes("Cav") ? fx.cavalryDamagePct ?? 0 : 0) + (u.tags.includes("Levy") ? fx.levyDamagePct ?? 0 : 0);
}

/**
 * How much of a cavalry charge gets through to a side, 0 to 1: its spearmen take off a part, the more the bigger
 * their share (by count); from spearChargeStopShare on nothing is left. Also read by the battle forecast.
 * @param {import("./rules.js").Rules} rules
 * @param {Record<string, number>} units  the side that is charged
 */
export function chargeLeft(rules, units) {
  return Math.max(0, 1 - shareWithTag(rules, units, "Spear") / rules.combat.spearChargeStopShare);
}

/** Attack value and armour type a unit uses in a phase, or null if it doesn't fight in it. */
function attackFor(u, phase, round, charge, terrain, rules) {
  const ranged = u.tags.includes("Ranged");
  const siege = u.tags.includes("Siege");
  if (phase === "ranged") {
    if (!ranged && !(round === 1 && u.javelinRound1Pierce)) return null;
    if (siege) return null;
    const atk = ranged ? u.pierce : u.javelinRound1Pierce;
    return atk > 0 ? { atk, armor: "pierceArmor" } : null;
  }
  if (phase === "melee") {
    if (siege || !(u.melee > 0)) return null;
    return { atk: u.melee + u.charge * rules.terrain.charge[terrain] * charge, armor: "meleeArmor" };
  }
  if (!siege) return null;
  const atk = ranged ? u.pierce : u.melee;
  return atk > 0 ? { atk, armor: ranged ? "pierceArmor" : "meleeArmor" } : null;
}

/**
 * Damage dealt by one side to each unit type of the other in one phase (before the defender divisor).
 * Damage is split by count; screening lowers the weight of ranged units and engines in melee.
 * inBorderFort: the side that is hit holds one (some units are better armoured there, D-232).
 * ranks, theirs: the experience of both sides, if any (D-302).
 */
function phaseHits(rules, att, def, phase, round, terrain, mult, defArmorAdd, fx, inBorderFort = false, ranks = {}, theirs = {}) {
  const X = rules.combat.experience;
  const out = {};
  let totDef = 0;
  for (const n of Object.values(def)) totDef += n;
  if (totDef <= 0) return out;
  const screen = rules.combat.screen;
  const screened = phase === "melee" && screensBackLine(rules, def);
  const weight = (id) => (screened && hasAny(getUnit(rules, id), ["Ranged", "Siege"]) ? def[id] * screen.weight : def[id]);
  let totW = 0;
  for (const id of Object.keys(def)) totW += weight(id);
  const charge = round === 1 ? chargeLeft(rules, def) : 0;
  for (const id of Object.keys(def)) out[id] = 0;
  for (const [aid, n] of Object.entries(att)) {
    if (n <= 0) continue;
    const u = getUnit(rules, aid);
    const a = attackFor(u, phase, round, charge, terrain, rules);
    if (!a) continue;
    const tmult = terrainMultiplier(rules, aid, terrain);
    const boost = (1 + traitDamage(u, phase, fx)) * (1 + X.damagePctPerRank * (ranks[aid] ?? 0));
    for (const [did, dn] of Object.entries(def)) {
      if (dn <= 0) continue;
      const t = getUnit(rules, did);
      const armor = t[a.armor] + defArmorAdd + (inBorderFort ? t.borderFortArmorBonus ?? 0 : 0);
      let bonus = 0;
      for (const [tag, v] of Object.entries(u.bonus)) if (t.tags.includes(tag)) bonus += v;
      const hit = Math.max(rules.combat.minHit, a.atk - armor) + bonus;
      out[did] += (n * hit * (weight(did) / totW) * tmult * mult * boost) / (1 + X.defencePctPerRank * (theirs[did] ?? 0));
    }
  }
  return out;
}

/**
 * Does a side's melee line screen its Ranged and Siege units in the melee phase (enough melee units
 * by count)? Also read by the battle forecast (engine/forecast.js).
 * @param {import("./rules.js").Rules} rules
 * @param {Record<string, number>} units
 */
export function screensBackLine(rules, units) {
  let tot = 0;
  let melee = 0;
  for (const [id, n] of Object.entries(units)) {
    tot += n;
    if (!hasAny(getUnit(rules, id), ["Ranged", "Siege"])) melee += n;
  }
  return tot > 0 && melee / tot >= rules.combat.screen.minMeleeShare;
}

/**
 * Damage multiplier of a unit type on a terrain (its class's terrain row × any unique override).
 * @param {import("./rules.js").Rules} rules
 * @param {string} unitId
 * @param {string} terrain
 */
export function terrainMultiplier(rules, unitId, terrain) {
  const u = getUnit(rules, unitId);
  return rules.terrain.combat[u.terrainClass][terrain] * (u.terrainDamage?.[terrain] ?? 1.0);
}

/**
 * Divisor on damage the defender takes from the battlefield: the terrain's defender bonus, plus a
 * river's, times the fort's (0 = none).
 * @param {import("./rules.js").Rules} rules
 * @param {string} terrain
 * @param {boolean} river
 */
export function defenderTerrainBonus(rules, terrain, river) {
  return rules.terrain.defenderBonus[terrain] + (river ? rules.terrain.features.river.defenderBonusAdd : 0);
}

/** Apply damage to a side's units: continuous strength, never below zero. Returns damage taken. */
function applyDamage(rules, units, dmg, divisor) {
  let taken = 0;
  for (const [id, v] of Object.entries(dmg)) {
    const hp = getUnit(rules, id).hp;
    const before = units[id] * hp;
    const hpTotal = Math.max(0.0, before - v / divisor);
    units[id] = hpTotal / hp;
    taken += before - hpTotal;
  }
  return taken;
}

function fortLevelDef(rules, level) {
  const lv = rules.fortLevels.find((l) => l.level === level);
  if (!lv) throw new Error(`combat: unknown fort level ${level}`);
  return lv;
}

/**
 * Start a battle. Returns a plain-JSON battle object; fightRound advances it one round.
 * @param {import("./rules.js").Rules} rules
 * @param {BattleSetup} setup
 */
export function createBattle(rules, setup) {
  const { terrain, river = false, fortLevel = 0, breached = false } = setup;
  if (!rules.terrain.terrains.includes(terrain)) {
    throw new Error(`combat: unknown terrain "${terrain}"`);
  }
  if (!Number.isInteger(fortLevel) || fortLevel < 0) throw new Error(`combat: bad fort level ${fortLevel}`);
  if (fortLevel > 0) fortLevelDef(rules, fortLevel);
  return {
    terrain, river, fortLevel, breached,
    round: 0,
    sides: { a: makeSide(rules, setup.attacker), b: makeSide(rules, setup.defender) },
    rounds: [],
    over: false,
    winner: null,
  };
}

/** Multipliers that depend only on the battlefield: defender divisor, garrison armour, walls. */
export function battlefield(rules, battle) {
  const c = rules.combat;
  let fortDef = 1.0;
  let fortArmor = 0;
  if (battle.fortLevel) {
    fortDef = 1 + fortLevelDef(rules, battle.fortLevel).defenderBonus;
    fortArmor = c.fort.defenderArmorPerLevel * battle.fortLevel;
  }
  const wall = battle.fortLevel && !battle.breached ? c.fortWallMultiplier2 ** (battle.fortLevel / 2) : 1.0;
  return { defDiv: defenderTerrainBonus(rules, battle.terrain, battle.river) * fortDef, fortDef, fortArmor, wall };
}

/**
 * Fight one round (one game hour): ranged, melee and siege phases, both sides at once.
 * @param {import("./rules.js").Rules} rules
 * @param {object} battle   from createBattle (not changed)
 * @param {RandomSource} random
 * @returns {object} the battle after this round
 */
export function fightRound(rules, battle, random) {
  if (battle.over) return battle;
  const b = structuredClone(battle);
  const c = rules.combat;
  const [lo, hi] = c.randomRange;
  const r = () => (random ? lo + (hi - lo) * random.next() : 1.0);
  const { defDiv, fortArmor, wall } = battlefield(rules, b);
  const A = b.sides.a;
  const B = b.sides.b;
  const round = b.round + 1;
  const cmA = commanderMultiplier(c, A.martial);
  const cmB = commanderMultiplier(c, B.martial);
  const dealt = { a: 0, b: 0 };
  const chargeA = round === 1 && chargeLeft(rules, B.units) > 0;
  const chargeB = round === 1 && chargeLeft(rules, A.units) > 0;
  for (const phase of PHASES) {
    const mA = c.combatScale * cmA * r() * wall * A.morale * (1 + (A.effects.ashorePct ?? 0)) * (1 + (B.effects.damageTakenPct ?? 0)) * (1 / (1 + (B.effects.borderFortBonus ?? 0)));
    const mB = c.combatScale * cmB * r() * B.morale * (1 + (B.effects.ashorePct ?? 0)) * (1 + (A.effects.damageTakenPct ?? 0));
    // While the walls stand, the attacker's engines hit them (engine/siege.js), not the garrison (GDD §10).
    const dA = phase === "siege" && b.fortLevel && !b.breached ? {} : phaseHits(rules, A.units, B.units, phase, round, b.terrain, mA, fortArmor, A.effects, Boolean(B.effects.borderFortBonus), A.veterans, B.veterans);
    const dB = phaseHits(rules, B.units, A.units, phase, round, b.terrain, mB, 0, B.effects, false, B.veterans, A.veterans);
    dealt.a += applyDamage(rules, B.units, dA, defDiv);
    dealt.b += applyDamage(rules, A.units, dB, 1.0);
  }
  b.round = round;
  const hpA = sideHp(rules, A.units);
  const hpB = sideHp(rules, B.units);
  const outA = hpA < retreatShare(rules, A) * A.hp0;
  const outB = hpB < retreatShare(rules, B) * B.hp0;
  b.rounds.push({
    round,
    charge: { a: chargeA, b: chargeB },
    dealt,
    hpShare: { a: A.hp0 ? hpA / A.hp0 : 0, b: B.hp0 ? hpB / B.hp0 : 0 },
    units: { a: { ...A.units }, b: { ...B.units } },
  });
  if (outA || outB) {
    b.over = true;
    b.winner = outA && outB ? null : outA ? "b" : "a";
  }
  return b;
}

/** Value of the companies a side has lost so far. */
export function lostValue(rules, side) {
  let v = 0;
  for (const [id, start] of Object.entries(side.start)) v += (start - side.units[id]) * getUnit(rules, id).value;
  return v;
}

/**
 * Summary of a battle: winner, rounds, value lost per side and the attacker's cost efficiency
 * (defender value destroyed ÷ attacker value lost).
 * @param {import("./rules.js").Rules} rules
 * @param {object} battle
 */
export function battleSummary(rules, battle) {
  const lostA = lostValue(rules, battle.sides.a);
  const lostB = lostValue(rules, battle.sides.b);
  return {
    winner: battle.winner,
    over: battle.over,
    rounds: battle.round,
    lostValue: { a: lostA, b: lostB },
    efficiency: lostA > 0 ? lostB / lostA : Infinity,
  };
}

/**
 * Fight a whole battle until one side retreats or maxRounds pass.
 * @param {import("./rules.js").Rules} rules
 * @param {BattleSetup} setup
 * @param {{randomForRound?: (round: number) => RandomSource, maxRounds?: number}} [opts]
 *   randomForRound: random source for each round (default: randomness off)
 */
export function simulateBattle(rules, setup, { randomForRound = () => null, maxRounds = 60 } = {}) {
  let battle = createBattle(rules, setup);
  while (!battle.over && battle.round < maxRounds) battle = fightRound(rules, battle, randomForRound(battle.round + 1));
  return battle;
}

/**
 * Payload of the BattleResolved event (GDD §10, §19), with per-round data for reports.
 * @param {import("./rules.js").Rules} rules
 * @param {object} battle   a finished battle
 * @param {object} [context]  ids the caller adds (battleId, provinceId, army ids…)
 */
export function battleResolvedPayload(rules, battle, context = {}) {
  const s = battleSummary(rules, battle);
  return {
    ...context,
    terrain: battle.terrain,
    river: battle.river,
    fortLevel: battle.fortLevel,
    breached: battle.breached,
    winner: s.winner,
    rounds: battle.rounds,
    start: { a: { ...battle.sides.a.start }, b: { ...battle.sides.b.start } },
    end: { a: { ...battle.sides.a.units }, b: { ...battle.sides.b.units } },
    lostValue: s.lostValue,
  };
}

/**
 * Fort HP at a level on a terrain (hilltop and mountain castles are tougher).
 * @param {import("./rules.js").Rules} rules
 */
export function fortHp(rules, level, terrain) {
  return rules.combat.fort.hpPerLevel * level * rules.terrain.forts.hpMultiplier[terrain];
}

/**
 * Damage one company deals to a fort's walls per game hour. Siege engines use their Fort bonus
 * (rams × the terrain ram multiplier); other units hit far weaker at high fort levels.
 * COMBAT_SCALE does not apply to fort damage.
 * @param {import("./rules.js").Rules} rules
 * @param {string} unitId
 * @param {number} level
 * @param {string} terrain
 */
export function fortDamagePerHour(rules, unitId, level, terrain) {
  const fc = rules.combat.fort;
  const u = getUnit(rules, unitId);
  const armor = fc.armorPerLevel * level;
  if (u.tags.includes("Siege")) {
    const ranged = u.tags.includes("Ranged");
    let per = Math.max(rules.combat.minHit, (ranged ? u.pierce : u.melee) - armor) + (u.bonus.Fort ?? 0);
    if (!ranged) per *= rules.terrain.forts.ramDamageMultiplier[terrain];
    return per;
  }
  return (Math.max(rules.combat.minHit, u.melee - armor) + (u.bonus.Fort ?? 0)) * fc.nonSiegeDamageByLevel[level - 1];
}

/**
 * Game hours for `count` companies of a unit to breach a fort (bring its HP to 0).
 * @param {import("./rules.js").Rules} rules
 */
export function hoursToBreach(rules, unitId, count, level, terrain) {
  return fortHp(rules, level, terrain) / (fortDamagePerHour(rules, unitId, level, terrain) * count);
}

/**
 * Add companies to one side of a battle under way (reinforcements). They count from now on:
 * the side's starting strength grows with them, so its retreat threshold stays a share of
 * everything that has fought.
 * @param {import("./rules.js").Rules} rules
 * @param {object} battle   from createBattle (not changed)
 * @param {"a"|"b"} key
 * @param {Record<string, number>} units
 * @returns {object} the battle with the companies added
 */
export function reinforceSide(rules, battle, key, units) {
  const b = structuredClone(battle);
  const side = b.sides[key];
  for (const [id, n] of Object.entries(units)) {
    if (!Number.isFinite(n) || n <= 0) continue;
    side.units[id] = (side.units[id] ?? 0) + n;
    side.start[id] = (side.start[id] ?? 0) + n;
    side.hp0 += n * getUnit(rules, id).hp;
  }
  return b;
}

/**
 * Give a side of a battle under way another commander (a better one has joined).
 * @param {import("./rules.js").Rules} rules
 * @param {object} battle   not changed
 * @param {"a"|"b"} key
 * @param {SideSetup} setup  its units don't count
 */
export function setCommand(rules, battle, key, setup) {
  const { veterans: _, ...side } = battle.sides[key]; // counted anew: none, if all of them are gone
  return { ...battle, sides: { ...battle.sides, [key]: { ...side, ...commandOf(rules, setup) } } };
}
