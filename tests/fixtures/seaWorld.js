// The tiny map with two seas and four realms, for tests of fleets: west in Westmarch and north in
// Greenwood lie on the open West Sea, east in Ironhold on the sheltered East Sea, independent Fenmoor on both.
// Nobody is at war; south has no coast.
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order, ally } from "../helpers.js";
import assert from "node:assert/strict";

export const WM = "prov_westmarch", GW = "prov_greenwood", FM = "prov_fenmoor", IH = "prov_ironhold", HC = "prov_highcrag";
export const W = "sea_west", E = "sea_east";
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
export const REALMS = ["west", "east", "north", "south"];

export const map = structuredClone(files.map);
for (const p of map.provinces) if ([WM, GW, FM, IH].includes(p.id)) p.features = [...new Set([...p.features, "coastal"])];
map.seas = {
  zones: [{ id: W, name: "West Sea", lat: 53, lon: 8, waters: "open", coasts: [WM, GW, FM] }, { id: E, name: "East Sea", lat: 53, lon: 12, waters: "sheltered", coasts: [IH, FM] }],
  links: [{ a: W, b: E, via: [[10, 53]] }],
};
// Every town has a coast road of 60 km to each of its seas (engine/coasts.js), which ends at the edge of its land.
const SHORE = { [WM]: [8, 51], [GW]: [9.6, 52], [FM]: { [W]: [9.4, 48.6], [E]: [10.4, 48.6] }, [IH]: [12, 52] };
map.seas.shores = Object.fromEntries(map.seas.zones.flatMap((z) => z.coasts.map((pid) => [`${pid}|${z.id}`, { at: SHORE[pid][z.id] ?? SHORE[pid], km: 60 }])));
const scenario = structuredClone(files.scenario);
const [west, east] = scenario.realms;
delete east.moraleOverrides;
scenario.realms.push({ ...structuredClone(west), id: "north", name: "Northern Realm" }, { ...structuredClone(east), id: "south", name: "Southern Realm" });
scenario.provinces[GW] = { owner: "north", fortLevel: 1, capital: true };
scenario.provinces[HC] = { owner: "south", fortLevel: 0, capital: true };
Object.assign(scenario, { startingWars: [], startSeason: "summer", diplomacy: { maxAllianceSize: 3, startingAlliances: [], affinities: [] } });
export { scenario };
export const world = buildWorld(rules, map, scenario);
export const engine = createEngine(rules, { world });

/** Every coastal realm has a Port and a Shipyard of level 2; full stores, no armies. */
export function setup({ allies = [], wars = [] } = {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: REALMS.map((r) => ({ id: `p_${r}`, realmId: r })) }));
  s.armies = {};
  if (allies.length) ally(s, ...allies);
  for (const [a, b] of wars) s.relations[[a, b].sort().join("|")] = { status: "war", since: 0, attacker: a };
  for (const [pid, p] of Object.entries(s.provinces)) p.buildings = [WM, GW, IH].includes(pid) ? { port: 1, shipyard: 2 } : {};
  for (const r of REALMS) s.realms[r].resources = { gold: 9000, grain: 9000, timber: 9000, iron: 9000, horses: 9000, manpower: 9000 };
  return s;
}
let n = 0;
/** Put a fleet somewhere, without the orders that lead there. */
export function fleet(s, owner, at, ships, task = "guard") {
  const id = `fleet_t${++n}`;
  s.fleets[id] = { id, owner, at, ships, lost: {}, task, move: null, prizes: null };
  return id;
}
export const send = (s, realm, type, payload = {}) => engine.applyOrder(s, order(`p_${realm}`, type, payload), s.time);
export const ok = (s, ...a) => { const r = send(s, ...a); assert.ok(r.ok, `${a[0]} ${a[1]}: ${r.code} ${r.reason}`); return structuredClone(r.state); };
export const no = (s, code, ...a) => { const r = send(s, ...a); assert.equal(r.code, code, `${a[0]} ${a[1]}: ${r.reason ?? "accepted"}`); };
export const later = (s, h) => structuredClone(engine.advanceTo(s, Math.round(s.time + h * 3_600_000)));
export const of = (s, type) => s.events.filter((e) => e.type === type).map((e) => e.payload);
