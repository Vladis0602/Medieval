// Static rules: the parsed /engine/data files, checked and frozen. Rules are passed into the
// engine (createEngine) instead of being imported, so the engine does no I/O and runs unchanged
// in the browser, Node and Cloudflare Workers. Loading the JSON is the host's job.

import { minutes } from "./time.js";
import { resolveUnits } from "./units.js";
import { seaRules } from "./ships.js";

/**
 * @typedef {object} TimeRules
 * @property {number} economyTickMs   game ms between economy ticks
 * @property {number} combatRoundMs   game ms between combat rounds
 * @property {{multiplayer: number, singleplayerDefault: number, singleplayerFast: number, singleplayerFastest: number, debugMax: number}} gameSpeeds
 */

/**
 * @typedef {object} Rules
 * @property {TimeRules} time
 * @property {Record<string, import("./units.js").UnitDef>} units  core + unique units, resolved
 * @property {any} combat    units.json → combat
 * @property {any} sea       the same for battles at sea: ships and waters (engine/ships.js seaRules)
 * @property {any} terrain   terrain.json
 * @property {any} buildings  buildings.json
 * @property {any[]} fortLevels  buildings.json → fortifications.levels
 * @property {Record<string, any>} data  the raw data files, by name (e.g. data.time)
 */

/** Data files the engine needs, by name → path relative to /engine/data. */
export const RULE_FILES = Object.freeze({
  time: "time.json",
  units: "units.json",
  ships: "ships.json",
  terrain: "terrain.json",
  economy: "economy.json",
  buildings: "buildings.json",
  traits: "traits.json",
  bots: "bot_personalities.json",
  names: "names.json",
  diplomacy: "diplomacy.json",
  difficulty: "difficulty.json",
  espionage: "espionage.json",
  greatWorks: "great_works.json",
});

function positive(value, what) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`rules: ${what} must be a positive number, got ${value}`);
  }
  return value;
}

function deepFreeze(obj) {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

function buildTime(t) {
  const speeds = t.gameSpeeds ?? {};
  for (const k of ["defaultPace", "newGamePace"]) if (!Object.hasOwn(t.paces ?? {}, t[k])) throw new Error(`rules: time.json ${k} is not one of its paces`);
  for (const [id, l] of Object.entries(t.lengths ?? {})) if (!l.name || !l.text || !(Number.isInteger(l.years) && l.years >= 1)) throw new Error(`rules: time.json length ${id} is incomplete`);
  for (const [id, p] of Object.entries(t.paces)) {
    if (!p.name || !p.text) throw new Error(`rules: time.json pace ${id} is incomplete`);
    positive(p.marchSpeed, `time.paces.${id}.marchSpeed`);
    positive(p.buildTime, `time.paces.${id}.buildTime`);
  }
  return {
    economyTickMs: minutes(positive(t.economyTickMinutes, "time.economyTickMinutes")),
    combatRoundMs: minutes(positive(t.combatRoundMinutes, "time.combatRoundMinutes")),
    gameSpeeds: {
      multiplayer: positive(speeds.multiplayer, "time.gameSpeeds.multiplayer"),
      singleplayerDefault: positive(speeds.singleplayerDefault, "time.gameSpeeds.singleplayerDefault"),
      singleplayerFast: positive(speeds.singleplayerFast, "time.gameSpeeds.singleplayerFast"),
      singleplayerFastest: positive(speeds.singleplayerFastest, "time.gameSpeeds.singleplayerFastest"),
      debugMax: positive(speeds.debugMax, "time.gameSpeeds.debugMax"),
    },
  };
}

function checkCombat(c) {
  for (const k of ["combatScale", "retreatAtHpShare", "spearChargeStopShare", "noCommanderPenalty",
    "martialPctPerPointFromFive", "fortWallMultiplier2", "minHit", "maxRounds", "companyGoneBelow"]) {
    if (typeof c?.[k] !== "number") throw new Error(`rules: units.json combat.${k} is missing`);
  }
  if (!Array.isArray(c.randomRange) || c.randomRange.length !== 2) throw new Error("rules: combat.randomRange must be [min, max]");
  if (!Array.isArray(c.fort?.nonSiegeDamageByLevel)) throw new Error("rules: combat.fort.nonSiegeDamageByLevel is missing");
}

function checkCharacters({ traits: T, names, units }) {
  const A = T.appointment;
  if (!A?.cost || !(A.startSlots >= 0) || !(A.maxSlots >= A.startSlots) || !JSON.stringify(units.units).includes(`"${A.rideAs}"`)) throw new Error("rules: traits.json appointment is missing or bad");
  const g = T.generation;
  const range = (r) => Array.isArray(r) && r.length === 2 && r.every(Number.isInteger) && r[0] <= r[1];
  if (!range(g?.age) || !range(g.martial) || typeof g.secondTraitChance !== "number" || !(T.maxPerCharacter > 0) || !(T.martial?.max >= T.martial?.min)) throw new Error("rules: traits.json generation is missing or bad");
  const K = T.captivity;
  if (!["destroyed", "beaten"].every((k) => K?.[k]?.captured >= 0 && K[k].killed >= 0) || !(K.ransomGoldPerMartial > 0) || !(K.maxRansomMultiple >= 1) ||
    !["released", "executed", "vengeance"].every((k) => K[k]?.days > 0)) throw new Error("rules: traits.json captivity is missing or bad");
  const U = T.succession;
  if (!(U?.oldAge?.chancePerYear >= 0 && U.oldAge.max <= 1) || !(U.heir?.grownAge > 0 && U.heir.maxAge >= U.heir.grownAge) || !Number.isInteger(U.crisis?.days) || !(U.crisis.days > 0) ||
    !(U.revolt?.chancePerDay >= 0)) throw new Error("rules: traits.json succession is missing or bad");
  for (const [id, t] of Object.entries(T.traits ?? {})) {
    if (typeof t.name !== "string" || !t.effects) throw new Error(`rules: traits.json ${id} needs a name and effects`);
    for (const x of t.excludes ?? []) if (!T.traits[x]) throw new Error(`rules: traits.json ${id} excludes unknown trait ${x}`);
  }
  for (const [c, n] of Object.entries(names.cultures ?? {})) if (!n.given?.length || !n.bynames?.length) throw new Error(`rules: names.json ${c} needs given names and bynames`);
}

function checkDiplomacy(d) {
  for (const k of ["truceHours", "leaveNoticeHours", "newAllianceAfterHours", "proposalHours", "callHours", "expelVoteHours", "freshWarHours", "formerAllyHours"]) positive(d[k], `diplomacy.${k}`);
  const T = d.trust;
  if (!(T?.min <= T?.start && T.start <= T.max) || typeof T.perAffinity !== "number" || !Object.values(T.changes ?? {}).every(Number.isFinite)) throw new Error("rules: diplomacy.trust is missing or bad");
  if (!(d.oathBreaking?.days > 0) || typeof d.oathBreaking.moraleAdd !== "number") throw new Error("rules: diplomacy.oathBreaking is missing or bad");
}

/**
 * Check the raw data files and derive the values the engine uses. Throws on missing or bad data.
 * @param {Record<string, any>} data  parsed JSON files keyed like RULE_FILES
 * @returns {Rules}
 */
/** Every bot weight is a share from 0 to 1, and personalities set only weights that exist. */
function checkBots(b) {
  positive(b.global?.thinkEveryHours, "bot_personalities.global.thinkEveryHours");
  for (const [id, p] of [["defaults", b.defaults], ...Object.entries(b.personalities ?? {})]) {
    for (const [k, v] of Object.entries(p ?? {})) {
      if (!Object.hasOwn(b.defaults, k) || !(v >= 0 && v <= 1)) throw new Error(`rules: bot_personalities.json ${id}.${k} is unknown or not between 0 and 1`);
    }
  }
  for (const [c, id] of Object.entries(b.byCulture ?? {})) if (!Object.hasOwn(b.personalities, id)) throw new Error(`rules: bot_personalities.json byCulture.${c}: unknown personality "${id}"`);
  for (const s of b.stewards ?? []) if (!s.id || !s.name || !s.text || (s.personality !== "default" && !Object.hasOwn(b.personalities, s.personality))) throw new Error(`rules: bot_personalities.json steward "${s.id}" is incomplete or has an unknown personality`);
}

/** Taxes and the size a realm can rule with ease. */
function checkRealm({ taxes: X, morale: { size: S, war: W, army: A, conquest: C, revolt: R } }) {
  if (!Object.hasOwn(X?.levels ?? {}, X?.default) || !(X.changeHours >= 0)) throw new Error("rules: economy.json taxes is missing or bad");
  for (const [id, l] of Object.entries(X.levels)) if (!l.name || !(l.gold > 0) || !Number.isFinite(l.morale)) throw new Error(`rules: economy.json taxes.${id} is incomplete`);
  if (!(S?.fairShares > 0) || !(S.penaltyPerProvince <= 0) || !(S.maxPenalty <= 0)) throw new Error("rules: economy.json morale.size is missing or bad");
  if (!(W?.perWar <= 0) || !(W.maxPenalty <= 0)) throw new Error("rules: economy.json morale.war is missing or bad");
  if (!(A?.perCompany >= 0) || !(A.max >= 0)) throw new Error("rules: economy.json morale.army is missing or bad");
  for (const k of ["realm", "independent"]) if (!(C?.[k]?.startsAt >= 0) || !(C[k].moraleAdd <= 0) || !(C[k].days > 0)) throw new Error(`rules: economy.json morale.conquest.${k} is missing or bad`);
  if (!(R?.belowMorale >= 0) || !(R.chancePerDay >= 0 && R.chancePerDay <= 1) || !(R.guardCompanies > 0)) throw new Error("rules: economy.json morale.revolt is missing or bad");
}

function checkEspionage(e) {
  for (const k of ["agents", "replaceHours", "againHours"]) positive(e[k], `espionage.${k}`);
  if (!(e.minPct >= 0 && e.minPct < e.maxPct && e.maxPct <= 100)) throw new Error("rules: espionage.json minPct and maxPct are bad");
  for (const [id, m] of Object.entries(e.missions)) {
    if (!m.name || !m.text || !["province", "army", "realm"].includes(m.target) || !(m.gold > 0) || !(m.hours > 0) || !Number.isFinite(m.works) || !Number.isFinite(m.seen) || !(m.sightHours >= 0)) throw new Error(`rules: espionage.json mission ${id} is incomplete`);
    if (m.against && (m.target !== "province" || !m.against.length || m.against.some((x) => !["enemy", "independent"].includes(x)) || !(m.moraleAdd < 0 && m.holdHours >= 0) && !(m.levels > 0) && !(m.foodPct > 0 && m.foodPct <= 1))) throw new Error(`rules: espionage.json mission ${id} does no harm, or to nobody`);
  }
  for (const id of ["guards", "capital", "fortLevel", "army", "unrest", "culture", "again"]) if (!Number.isFinite(e.odds?.[id]?.works) || !Number.isFinite(e.odds[id].seen) || !e.odds[id].text) throw new Error(`rules: espionage.json odds.${id} is missing or bad`);
  if (!(e.guards?.goldPerHour >= 0) || !(e.guards.max >= 0)) throw new Error("rules: espionage.json guards is missing or bad");
}

const WORK_EFFECTS = ["moraleAdd", "goldPct", "supplyAdd", "marchHomePct", "fortUpkeepPct", "fortStrengthPct", "forceGoldPct", "forceTimePct", "buildCostPct", "buildTimePct", "recoveryPct", "armyGoldPct", "conquestDaysPct"];

function checkGreatWorks(g, resources) {
  for (const k of ["stages", "goldPerProvince", "goodsPerProvince", "minProvinces", "stageHours"]) positive(g[k], `great_works.${k}`);
  if (!g.goods?.length || g.goods.some((r) => r === "gold" || !Object.hasOwn(resources, r))) throw new Error("rules: great_works.json goods is missing or bad");
  if (!Object.hasOwn(g.kinds ?? {}, g.defaultKind)) throw new Error("rules: great_works.json defaultKind is not one of its kinds");
  for (const [id, k] of Object.entries(g.kinds)) {
    if (!k.name || !k.benefit || Object.entries(k.effects ?? {}).length === 0) throw new Error(`rules: great_works.json ${id} is incomplete`);
    for (const [e, v] of Object.entries(k.effects)) if (!WORK_EFFECTS.includes(e) || !Number.isFinite(v) || v <= -1) throw new Error(`rules: great_works.json ${id}.${e} is unknown or bad`);
  }
}

function checkDifficulty(d) {
  if (!Object.hasOwn(d.levels ?? {}, d.default)) throw new Error("rules: difficulty.json default is not one of its levels");
  for (const [id, l] of Object.entries(d.levels)) {
    if (!l.name || !(l.startResourcesPct > 0) || !Number.isFinite(l.startMoraleAdd)) throw new Error(`rules: difficulty.json ${id} is incomplete`);
  }
}

/** How far towns, forts and ships see, and what hides an army (D-334). */
function checkVision(V) {
  for (const k of ["town", "fort", "ships", "shore", "countShare", "lastSeenDays", "fallBackBefore"]) positive(V?.[k], `terrain.vision.${k}`);
  for (const k of ["highGround", "cover"]) {
    positive(V[k]?.factor, `terrain.vision.${k}.factor`);
    if (!Array.isArray(V[k].terrains)) throw new Error(`rules: terrain.vision.${k}.terrains is missing`);
  }
  if (!(V.perFortLevel >= 0) || !V.armySizes?.length) throw new Error("rules: terrain.json vision is missing or bad");
}

export function buildRules(data) {
  for (const name of Object.keys(RULE_FILES)) {
    if (!data || typeof data[name] !== "object" || data[name] === null) {
      throw new Error(`rules: data file "${name}" is missing`);
    }
  }
  const raw = structuredClone(data);
  checkCombat(raw.units.combat);
  positive(raw.terrain.movement?.enemyLand, "terrain.movement.enemyLand");
  positive(raw.terrain.forcedMarch?.speed, "terrain.forcedMarch.speed");
  positive(raw.terrain.forcedMarch.lossPctPerHour, "terrain.forcedMarch.lossPctPerHour");
  for (const k of ["speed", "supplyShare", "horsesPerCompanyPerDay"]) positive(raw.terrain.packHorses?.[k], `terrain.packHorses.${k}`);
  checkVision(raw.terrain.vision);
  checkRealm(raw.economy);
  checkCharacters(raw);
  checkDiplomacy(raw.diplomacy);
  checkBots(raw.bots);
  checkDifficulty(raw.difficulty);
  checkEspionage(raw.espionage);
  checkGreatWorks(raw.greatWorks, raw.economy.resourceValue);
  const units = resolveUnits(raw.units, raw.terrain, raw.economy);
  for (const [id, u] of Object.entries(units)) positive(u.sight, `units.${id}.sight`);
  const gu = raw.buildings.fortifications?.garrisonUnit;
  if (!units[gu]) throw new Error(`rules: buildings.json fortifications.garrisonUnit "${gu}" is not a unit`);
  const L = raw.economy.levies;
  if (!(L?.regenPerDay > 0) || !(L.manpowerPerCompany >= 0) || !L.regenSeason || !L.whileRaised?.productionPct || !L.whileRaised.seasonMultiplier || typeof L.whileRaised.morale !== "number") throw new Error("rules: economy.json levies is missing");
  const R = raw.economy.recovery;
  for (const k of ["pro", "levy"]) positive(R?.pctPerDay?.[k], `economy.recovery.pctPerDay.${k}`);
  positive(R.alliedMultiplier, "economy.recovery.alliedMultiplier");
  positive(raw.buildings.fortifications.newGarrisonAfterHours, "buildings.fortifications.newGarrisonAfterHours");
  const BF = raw.buildings.borderForts;
  if (!(BF?.position > 0 && BF.position < 0.5) || !Array.isArray(BF.links) || !BF.levels?.length) throw new Error("rules: buildings.json borderForts is missing or bad (position must be between 0 and 0.5)");
  BF.levels.forEach((l, i) => { for (const k of ["buildHours", "defenderBonus", "stormHours"]) positive(l[k], `buildings.borderForts.levels[${i}].${k}`); });
  for (const k of ["costPct", "timePct"]) positive(raw.buildings.construction?.repair?.[k], `buildings.construction.repair.${k}`);
  const T = raw.economy.trade;
  for (const k of ["caravanSpeedKmh", "seaSpeedKmh", "seaRouteDistanceFactor", "laneMinValuePerHour", "shipmentHours", "maxContractDays", "longContractDays", "maxContractsPerPair"]) positive(T?.[k], `economy.trade.${k}`);
  if (!(T.harbourToll >= 0 && T.harbourToll < 1)) throw new Error("rules: economy.trade.harbourToll must be a share from 0 to below 1");
  const sea = raw.terrain.seasons.sea;
  for (const table of ["speed", "loss"]) for (const [w, by] of Object.entries(sea?.[table] ?? { none: {} })) for (const season of raw.terrain.seasons.order) positive(by[season], `terrain.seasons.sea.${table}.${w}.${season}`);
  if (24 % T.shipmentHours || !Array.isArray(T.resources) || !(T.carriageLossCap < 1)) throw new Error("rules: economy.json trade is bad (shipmentHours must divide a day)");
  return deepFreeze({
    time: buildTime(raw.time),
    units,
    combat: raw.units.combat,
    sea: seaRules(raw),
    terrain: raw.terrain,
    buildings: raw.buildings,
    fortLevels: raw.buildings.fortifications.levels,
    data: raw,
  });
}
