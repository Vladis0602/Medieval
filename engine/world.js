// The static world of a match: one map (geography) plus one scenario (who owns what at the start).
// Both are plain JSON files under map/<mapId>/, loaded by the host and passed in here, so the
// engine does no I/O. buildWorld checks that the two fit together and with the rules, then
// returns a frozen object the engine reads during the match. Nothing here is map-specific: any
// map with any number of provinces and realms works (CLAUDE.md, multi-map rules).
//
// Deeper design checks (asymmetry, building payback, polygons) stay in tools/validate_map.py;
// this file checks what the engine relies on to run safely.

import { pairKey } from "./diplomacy.js";
import { buildSeas, coastOf, checkSeas, homePortOf, portsOf } from "./sea.js";
import { isId } from "./state.js";
import { climateZone } from "./terrain.js";

/** Owner ids with this prefix are independent minors (D-004), not playable realms. */
export const MINOR_PREFIX = "minor_";
/** Owner of provinces that broke away in a revolt (D-132): a minor on every map, not in realmIds. */
export const REBELS = `${MINOR_PREFIX}rebels`;
/** Is this owner an independent land, not a realm? */
export const isMinor = (ownerId) => ownerId.startsWith(MINOR_PREFIX);

/**
 * @typedef {object} Neighbor
 * @property {string} id    neighbouring province id
 * @property {string} link  "land" | "pass" | "strait" (any link kind in terrain.json)
 * @property {number} km    real distance between the seats
 */

/**
 * @typedef {object} MapProvince  static geography of one province
 * @property {string} id
 * @property {string} name
 * @property {string|null} seat   the seat town (the city marker on the map)
 * @property {string} terrain
 * @property {string} climate     explicit in map.json, or derived from the latitude (engine/terrain.js)
 * @property {string} resource
 * @property {string[]} features
 * @property {string} culture
 * @property {number} lat
 * @property {number} lon
 * @property {Neighbor[]} neighbors
 * @property {Record<string, number>} coast  sea zone → km of its coast road (engine/coasts.js); empty inland and on maps without shores
 * @property {Record<string, string>} ports  sea zone → the zone its port is named by: one port can serve several seas (D-253)
 * @property {string|null} homePort  the port nearest to the city, by the zone that names it; null without one (D-291)
 * @property {boolean} capital     a realm's capital in the scenario (VP stay with the province)
 * @property {boolean} stronghold  listed as a stronghold in the scenario
 * @property {number} vp           victory points for holding it (fixed by the scenario)
 */

/**
 * @typedef {object} RealmInfo  static facts about a realm (they never change during a match)
 * @property {string} id
 * @property {string} name
 * @property {boolean} minor
 * @property {string|null} culture
 * @property {string|null} color
 * @property {boolean} playable
 * @property {string|null} botPersonality
 * @property {string|null} difficulty
 * @property {number} baseMorale  morale target before culture, distance and buildings (scenario
 *   startMorale, else defaults.startMorale; minors use the default)
 * @property {Record<string, number>} moraleOverrides  province id → lasting morale base while this
 *   realm owns it, in place of base, culture and distance (scenario moraleOverrides, D-085)
 */

/**
 * @typedef {object} World
 * @property {string} mapId
 * @property {string} scenarioId
 * @property {string[]} provinceIds              in map file order
 * @property {Record<string, MapProvince>} provinces
 * @property {{zones: Record<string, import("./sea.js").SeaZone>, ofProvince: Record<string, string[]>}} seas  sea zones, and which ones a province lies on (engine/sea.js)
 * @property {string[]} realmIds                 major realms (scenario order), then minors (map order)
 * @property {Record<string, RealmInfo>} realms
 * @property {number} vpTotal                     victory points of the whole map (fixed)
 * @property {number} majors                      how many major realms the scenario has
 * @property {number} largestStart                provinces of the major realm that starts with the most
 * @property {any} scenario                      the scenario file as loaded (victory, diplomacy…)
 */

function deepFreeze(obj) {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

const keysOf = (obj) => Object.keys(obj ?? {}).filter((k) => k !== "notes");
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** The vocabularies the data files define (terrain, resources, links, buildings, units). */
function vocabulary(rules) {
  const t = rules.terrain;
  return {
    terrains: new Set(t.terrains),
    resources: new Set(keysOf(t.production.base)),
    features: new Set(keysOf(t.features)),
    links: new Set(keysOf(t.seasons.linkMovement)),
    climates: new Set(t.climate.zones.map((z) => z.id)),
    buildings: rules.data.buildings.buildings,
    workKinds: rules.data.greatWorks.kinds,
    units: rules.units,
    traits: rules.data.traits.traits,
    maxTraits: rules.data.traits.maxPerCharacter,
    martial: rules.data.traits.martial,
    nameCultures: new Set(keysOf(rules.data.names.cultures)),
    maxFort: rules.fortLevels.length,
    strongholdMinFortLevel: rules.buildings.victoryPoints.strongholdMinFortLevel,
  };
}

function checkMap(map, voc, err) {
  if (!isObj(map)) return err("map: not an object");
  if (!isId(map.id)) err("map: missing or bad id");
  if (!Array.isArray(map.provinces) || map.provinces.length === 0) return err("map: no provinces");
  const byId = {};
  for (const p of map.provinces) {
    if (!isObj(p) || !isId(p.id)) { err("map: a province has a missing or bad id"); continue; }
    if (byId[p.id]) err(`map: duplicate province id ${p.id}`);
    byId[p.id] = p;
  }
  for (const p of Object.values(byId)) {
    const tag = `map ${p.id}`;
    if (typeof p.name !== "string" || !p.name) err(`${tag}: missing name`);
    if (!voc.terrains.has(p.terrain)) err(`${tag}: unknown terrain ${p.terrain}`);
    if (!voc.resources.has(p.resource)) err(`${tag}: unknown resource ${p.resource}`);
    if (!Array.isArray(p.features ?? [])) err(`${tag}: features must be a list`);
    for (const f of p.features ?? []) if (!voc.features.has(f)) err(`${tag}: unknown feature ${f}`);
    if (typeof p.culture !== "string" || !p.culture) err(`${tag}: missing culture`);
    if (p.climate !== undefined && !voc.climates.has(p.climate)) err(`${tag}: unknown climate ${p.climate}`);
    if (!isNum(p.lat) || !isNum(p.lon)) err(`${tag}: lat/lon must be numbers`);
    checkNeighbors(p, byId, voc, err);
  }
  return byId;
}

function checkNeighbors(p, byId, voc, err) {
  const tag = `map ${p.id}`;
  // An island may have no neighbour at all: armies reach it on hired ships (D-198, D-236).
  if (!Array.isArray(p.neighbors) || (p.neighbors.length === 0 && !p.features?.includes("coastal"))) return err(`${tag}: no neighbors`);
  const seen = new Set();
  for (const n of p.neighbors) {
    const q = byId[n?.id];
    if (!q) { err(`${tag}: unknown neighbor ${n?.id}`); continue; }
    if (q === p) err(`${tag}: neighbor of itself`);
    if (seen.has(n.id)) err(`${tag}: duplicate neighbor ${n.id}`);
    seen.add(n.id);
    if (!voc.links.has(n.link)) err(`${tag}: unknown link kind ${n.link}`);
    if (!isNum(n.km) || n.km <= 0) err(`${tag}: link to ${n.id} needs a positive km`);
    const back = (q.neighbors ?? []).find((x) => x?.id === p.id);
    if (!back) err(`${tag} -> ${n.id}: link not mirrored`);
    else if (back.link !== n.link || back.km !== n.km) err(`${tag} <-> ${n.id}: link kind or km differ`);
  }
}

function checkUnits(list, voc, tag, err) {
  if (!Array.isArray(list)) return err(`${tag}: must be a list of {unit, count}`);
  for (const u of list) {
    if (!voc.units[u?.unit]) err(`${tag}: unknown unit ${u?.unit}`);
    if (!isNum(u?.count) || u.count <= 0) err(`${tag}: ${u?.unit} needs a positive count`);
  }
}

function checkResources(res, voc, tag, err) {
  if (res === undefined) return;
  if (!isObj(res)) return err(`${tag}: must be an object`);
  for (const [k, v] of Object.entries(res)) {
    if (!voc.resources.has(k)) err(`${tag}: unknown resource ${k}`);
    if (!isNum(v) || v < 0) err(`${tag}: ${k} must be a number ≥ 0`);
  }
}

function checkMorale(v, tag, err) {
  if (v !== undefined && (!isNum(v) || v < 0 || v > 100)) err(`${tag}: morale must be 0–100`);
}

function checkCharacter(c, role, culture, voc, tag, err) {
  if (!isObj(c)) return err(`${tag}: not an object`);
  if (!c.generated && (typeof c.name !== "string" || !c.name)) err(`${tag}: needs a name (or generated: true)`);
  if (!isNum(c.martial)) err(`${tag}: martial must be a number`);
  else if (c.martial < voc.martial.min || c.martial > voc.martial.max) err(`${tag}: martial must be ${voc.martial.min}–${voc.martial.max}`);
  if (c.generated && !voc.nameCultures.has(c.culture ?? culture)) err(`${tag}: no names for culture ${c.culture ?? culture}`);
  if (c.age !== undefined && !isNum(c.age)) err(`${tag}: age must be a number`);
  if (!Array.isArray(c.traits ?? [])) return err(`${tag}: traits must be a list`);
  if ((c.traits ?? []).length > voc.maxTraits) err(`${tag}: more than ${voc.maxTraits} traits`);
  for (const t of c.traits ?? []) {
    if (!voc.traits[t]) err(`${tag}: unknown trait ${t}`);
    else if (voc.traits[t].rulerOnly && role !== "ruler") err(`${tag}: trait ${t} is for rulers only`);
  }
}

function checkDefaults(d, voc, err) {
  if (!isObj(d)) return err("scenario: defaults missing");
  checkResources(d.startResources, voc, "scenario defaults.startResources", err);
  checkMorale(d.startMorale, "scenario defaults.startMorale", err);
  if (!isNum(d.startMorale)) err("scenario: defaults.startMorale missing");
  checkUnits(d.startArmy ?? [], voc, "scenario defaults.startArmy", err);
  const { notes, ...capital } = d.startBuildings?.capital ?? {};
  checkStartBuildings(capital, voc, "scenario defaults.startBuildings", err);
}

function checkStartBuildings(list, voc, tag, err) {
  for (const [bid, lvl] of Object.entries(list ?? {})) {
    const b = Object.hasOwn(voc.buildings, bid) ? voc.buildings[bid] : null;
    if (!b) err(`${tag}: unknown building ${bid}`);
    else if (!Number.isInteger(lvl) || lvl < 1 || lvl > b.maxLevel) err(`${tag}: ${bid} level ${lvl} out of range`);
  }
}

function checkRealms(s, voc, err) {
  if (!Array.isArray(s.realms) || s.realms.length === 0) { err("scenario: no realms"); return {}; }
  const realms = {};
  for (const r of s.realms) {
    if (!isObj(r) || !isId(r.id)) { err("scenario: a realm has a missing or bad id"); continue; }
    const tag = `scenario realm ${r.id}`;
    if (realms[r.id]) err(`scenario: duplicate realm id ${r.id}`);
    if (r.id.startsWith(MINOR_PREFIX)) err(`${tag}: realm ids must not start with ${MINOR_PREFIX}`);
    realms[r.id] = r;
    if (typeof r.name !== "string" || !r.name) err(`${tag}: missing name`);
    checkCharacter(r.ruler, "ruler", r.culture, voc, `${tag} ruler`, err);
    if (!Array.isArray(r.commanders)) err(`${tag}: commanders must be a list`);
    (r.commanders ?? []).forEach((c, i) => checkCharacter(c, "commander", r.culture, voc, `${tag} commander ${i + 1}`, err));
    checkResources(r.startResources, voc, `${tag} startResources`, err);
    checkMorale(r.startMorale, `${tag} startMorale`, err);
    checkUnits(r.startArmy ?? [], voc, `${tag} startArmy`, err); // in place of the scenario's default
    checkUnits(r.startArmyExtra ?? [], voc, `${tag} startArmyExtra`, err);
    checkStartBuildings(r.startBuildings?.capital, voc, `${tag} startBuildings`, err);
    const g = r.greatWork;
    if (g !== undefined && (!Object.hasOwn(voc.workKinds, g?.kind) || typeof g.name !== "string" || !g.name || !["string", "undefined"].includes(typeof g.text))) err(`${tag}: greatWork needs a known kind and a name`);
  }
  return realms;
}

function checkScenarioProvinces(s, byId, realms, voc, err) {
  const sp = isObj(s.provinces) ? s.provinces : (err("scenario: provinces missing"), {});
  for (const pid of Object.keys(byId)) if (!sp[pid]) err(`scenario: no owner for ${pid}`);
  const capitals = {};
  for (const [pid, st] of Object.entries(sp)) {
    const tag = `scenario ${pid}`;
    if (!byId[pid]) { err(`${tag}: not on the map`); continue; }
    const minor = typeof st?.owner === "string" && st.owner.startsWith(MINOR_PREFIX) && isId(st.owner);
    if (!realms[st?.owner] && !minor) err(`${tag}: unknown owner ${st?.owner}`);
    const lvl = st?.fortLevel ?? 0;
    if (!Number.isInteger(lvl) || lvl < 0 || lvl > voc.maxFort) err(`${tag}: fortLevel must be 0–${voc.maxFort}`);
    if (st?.stronghold !== undefined && typeof st.stronghold !== "boolean") err(`${tag}: stronghold must be true or false`);
    if (st?.stronghold && lvl < voc.strongholdMinFortLevel) {
      err(`${tag}: a stronghold must start with a fort of level ${voc.strongholdMinFortLevel}+ (has ${lvl})`);
    }
    if (st?.capital) {
      if (minor) err(`${tag}: a minor cannot have a capital`);
      (capitals[st.owner] ??= []).push(pid);
    }
  }
  for (const rid of Object.keys(realms)) {
    const n = capitals[rid]?.length ?? 0;
    if (n !== 1) err(`scenario realm ${rid}: needs exactly 1 capital, has ${n}`);
  }
  for (const r of Object.values(realms)) {
    for (const [pid, v] of Object.entries(r.moraleOverrides ?? {})) {
      if (sp[pid]?.owner !== r.id) err(`scenario realm ${r.id}: morale override on ${pid}, which it doesn't own`);
      checkMorale(v, `scenario realm ${r.id} moraleOverrides.${pid}`, err);
    }
  }
}

function checkMinorsAndDiplomacy(s, realms, voc, err) {
  for (const [key, list] of Object.entries(s.minors?.garrisons ?? {})) {
    if (key !== "default" && !String(s.provinces?.[key]?.owner ?? "").startsWith(MINOR_PREFIX)) {
      err(`scenario minors.garrisons: ${key} is not a minor's province`);
    }
    checkUnits(list, voc, `scenario minors.garrisons.${key}`, err);
  }
  const owners = new Set(Object.values(s.provinces ?? {}).map((p) => p?.owner));
  for (const [id, name] of Object.entries(s.minors?.names ?? {})) {
    if (id === "notes") continue;
    if (!id.startsWith(MINOR_PREFIX) || !owners.has(id)) err(`scenario minors.names: ${id} is not a minor of this scenario`);
    if (typeof name !== "string" || !name) err(`scenario minors.names: ${id} needs a name`);
  }
  if (!Array.isArray(s.startingWars ?? [])) err("scenario: startingWars must be a list");
  const pairs = new Set();
  for (const w of s.startingWars ?? []) {
    if (!realms[w?.a] || !realms[w?.b] || w.a === w.b) { err(`scenario startingWars: bad pair ${w?.a} / ${w?.b}`); continue; }
    const key = [w.a, w.b].sort().join("|");
    if (pairs.has(key)) err(`scenario startingWars: ${w.a} / ${w.b} listed twice`);
    pairs.add(key);
  }
  checkAlliances(s, realms, pairs, err);
}

/** The most realms one alliance may have: the scenario's choice, else a third of the realms, at least 2 (GDD §18a). */
const allianceLimit = (s) => s.diplomacy?.maxAllianceSize ?? Math.max(2, Math.floor((s.realms?.length ?? 0) / 3));

function checkAlliances(s, realms, wars, err) {
  const max = allianceLimit(s);
  if (!Number.isInteger(max) || max < 2) err("scenario diplomacy.maxAllianceSize must be a whole number ≥ 2");
  for (const x of s.diplomacy?.affinities ?? []) {
    if (!realms[x?.a] || !realms[x?.b] || x.a === x.b || !Number.isFinite(x.value)) err(`scenario diplomacy.affinities: bad entry ${x?.a} / ${x?.b}`);
  }
  const list = s.diplomacy?.startingAlliances ?? [];
  if (!Array.isArray(list)) return err("scenario diplomacy.startingAlliances must be a list");
  const taken = new Set();
  for (const x of list) {
    const members = Array.isArray(x?.members) ? x.members : [];
    const at = `scenario diplomacy.startingAlliances ${members.join(" + ")}`;
    if (members.length < 2 || members.length > max) err(`${at}: needs 2 to ${max} members`);
    for (const [i, m] of members.entries()) {
      if (!realms[m]) err(`${at}: unknown realm ${m}`);
      if (taken.has(m)) err(`${at}: ${m} is already in an alliance`);
      taken.add(m);
      for (const n of members.slice(i + 1)) if (wars.has([m, n].sort().join("|"))) err(`${at}: ${m} and ${n} start at war`);
    }
  }
}

/** A scenario may only name personalities that exist. */
function checkPersonalities(rules, s, err) {
  for (const r of s.realms ?? []) {
    if (r?.botPersonality != null && r.botPersonality !== "default" && !Object.hasOwn(rules.data.bots.personalities, r.botPersonality)) err(`scenario realm ${r.id}: unknown botPersonality ${r.botPersonality}`);
  }
}

function checkVictory(s, err) {
  const pts = s.victory?.points;
  if (!isObj(pts)) return err("scenario victory.points missing");
  for (const k of ["capital", "stronghold", "province"]) {
    if (!Number.isInteger(pts[k]) || pts[k] < 0) err(`scenario victory.points.${k} must be a whole number ≥ 0`);
  }
  const { earlyWinShare, matchYears, alliance = {} } = s.victory;
  for (const [k, v] of Object.entries({ earlyWinShare, "alliance.earlyWinShare": alliance.earlyWinShare, "alliance.memberMinShare": alliance.memberMinShare })) {
    if (!(v > 0 && v <= 1)) err(`scenario victory.${k} must be a share above 0, at most 1`);
  }
  if (!(alliance.minAgeDays >= 0)) err("scenario victory.alliance.minAgeDays must be a number ≥ 0");
  if (!Number.isInteger(matchYears) || matchYears < 1) err("scenario victory.matchYears must be a whole number ≥ 1");
}

/** Victory points of a province: every province + capital + stronghold (fixed by the scenario). */
function provinceVp(s, pid) {
  const pts = s.victory.points;
  const st = s.provinces[pid];
  return pts.province + (st.capital ? pts.capital : 0) + (st.stronghold ? pts.stronghold : 0);
}

/** What a realm can build as its Great Work, and where (D-310): its own from the scenario, else the default kind. */
function greatWorkOf({ kinds, defaultKind }, s, r) {
  const provinceId = Object.keys(s.provinces).find((pid) => s.provinces[pid].owner === r.id && s.provinces[pid].capital);
  const kind = r.greatWork?.kind ?? defaultKind;
  return { provinceId, kind, name: r.greatWork?.name ?? kinds[kind].name, text: r.greatWork?.text ?? "" };
}

function realmInfo(rules, s, byId) {
  const realms = {};
  for (const r of s.realms) {
    realms[r.id] = {
      id: r.id, name: r.name, minor: false, culture: r.culture ?? null, color: r.color ?? null,
      playable: r.playable === true, botPersonality: r.botPersonality ?? null, difficulty: r.difficulty ?? null,
      baseMorale: r.startMorale ?? s.defaults.startMorale,
      greatWork: greatWorkOf(rules.data.greatWorks, s, r),
      moraleOverrides: { ...r.moraleOverrides },
    };
  }
  const minorProvinces = {};
  for (const pid of Object.keys(byId)) {
    const owner = s.provinces[pid].owner;
    if (owner.startsWith(MINOR_PREFIX)) (minorProvinces[owner] ??= []).push(pid);
  }
  for (const [id, pids] of Object.entries(minorProvinces)) {
    if (id === REBELS) throw new Error(`buildWorld: the owner id ${REBELS} is reserved`);
    realms[id] = {
      id, name: s.minors?.names?.[id] ?? pids.map((pid) => byId[pid].name).join(" & "), minor: true, culture: byId[pids[0]].culture,
      color: null, playable: false, botPersonality: null, difficulty: null, baseMorale: s.defaults.startMorale,
      moraleOverrides: {},
    };
  }
  return realms;
}

/**
 * Check a map and a scenario against each other and the rules, and build the frozen world.
 * Throws one Error listing every problem found.
 * @param {import("./rules.js").Rules} rules
 * @param {any} mapData       parsed map/<mapId>/map.json
 * @param {any} scenarioData  parsed map/<mapId>/scenario-<id>.json
 * @returns {World}
 */
export function buildWorld(rules, mapData, scenarioData) {
  const errors = [];
  const err = (msg) => { errors.push(msg); };
  const voc = vocabulary(rules);
  const byId = checkMap(mapData, voc, err) ?? {};
  if (isObj(mapData)) checkSeas(rules, mapData, byId, err);
  const s = scenarioData;
  if (!isObj(s)) err("scenario: not an object");
  else {
    if (!isId(s.id)) err("scenario: missing or bad id");
    if (s.mapId !== mapData?.id) err(`scenario: mapId ${s.mapId} is not the map's id ${mapData?.id}`);
    checkDefaults(s.defaults, voc, err);
    const realms = checkRealms(s, voc, err);
    checkScenarioProvinces(s, byId, realms, voc, err);
    checkMinorsAndDiplomacy(s, realms, voc, err);
    checkVictory(s, err);
    checkPersonalities(rules, s, err);
  }
  if (errors.length) throw new Error(`buildWorld: ${errors.length} problem(s):\n- ${errors.join("\n- ")}`);

  const provinces = {};
  for (const p of mapData.provinces) {
    provinces[p.id] = {
      id: p.id, name: p.name, seat: p.seat ?? null, terrain: p.terrain, climate: climateZone(rules.terrain, p),
      resource: p.resource, features: [...(p.features ?? [])],
      culture: p.culture, lat: p.lat, lon: p.lon,
      neighbors: p.neighbors.map((n) => ({ id: n.id, link: n.link, km: n.km })),
      coast: coastOf(mapData.seas, p.id),
      ports: portsOf(mapData.seas, p.id),
      homePort: homePortOf(mapData.seas, p.id),
      capital: s.provinces[p.id].capital === true,
      stronghold: s.provinces[p.id].stronghold === true,
      vp: provinceVp(s, p.id),
    };
  }
  const realms = realmInfo(rules, s, provinces);
  return deepFreeze({
    mapId: mapData.id,
    scenarioId: s.id,
    provinceIds: mapData.provinces.map((p) => p.id),
    provinces,
    seas: buildSeas(mapData.seas),
    // The lines on the map, for where things are (engine/places.js, D-334).
    lines: structuredClone({ land: [...mapData.provinces.map((p) => ({ id: p.id, rings: p.polygon ?? [] })), ...Object.values(mapData.background?.offMap ?? {}).map((rings) => ({ id: null, rings }))], ways: mapData.ways ?? {}, shores: mapData.seas?.shores ?? {}, lanes: (mapData.seas?.links ?? []).map(({ a, b, via }) => ({ a, b, via: via ?? [] })) }),
    realmIds: Object.keys(realms),
    realms: {
      ...realms,
      [REBELS]: { id: REBELS, name: "Rebels", minor: true, culture: null, color: null, playable: false, botPersonality: null, difficulty: null, baseMorale: s.defaults.startMorale, moraleOverrides: {} },
    },
    maxAllianceSize: allianceLimit(s),
    affinities: Object.fromEntries((s.diplomacy?.affinities ?? []).map((x) => [pairKey(x.a, x.b), x.value])),
    vpTotal: mapData.provinces.reduce((sum, p) => sum + provinces[p.id].vp, 0),
    majors: Object.values(realms).filter((r) => !r.minor).length,
    largestStart: Math.max(...s.realms.map((r) => Object.values(s.provinces).filter((p) => p.owner === r.id).length)),
    scenario: structuredClone(s),
  });
}
