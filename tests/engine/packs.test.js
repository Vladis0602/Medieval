// Pack horses (D-298) on the tiny test map: West owns Westmarch and Greenwood, east Ironhold.
import { test } from "node:test";
import assert from "node:assert/strict";
import { armyLinkHours, armyLosses, buildWorld, createEngine, hours, days, realmUpkeep, visibleState } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { packs } from "../../bots/packs.js";
import { armyBarHtml, armyInfo } from "../../ui/panels/army.js";
import { MIGRATIONS } from "../../storage/migrations/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const W = "prov_westmarch", G = "prov_greenwood", A = "army_1";
const P = rules.terrain.packHorses;
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));

function setup(horses = 500, kind = "human") {
  const s = structuredClone(engine.createGame({ gameSeed: 5, players: [{ id: "player_1", realmId: "west", kind }] }));
  Object.assign(s.armies[A], { location: W, units: { men_at_arms: 4 } });
  delete s.armies.army_2;
  s.realms.west.resources.horses = horses;
  return s;
}
const give = (s, type, payload = {}, time = s.time) => engine.applyOrder(s, order("player_1", type, { armyId: A, ...payload }), time);
const ok = (...a) => { const r = give(...a); assert.ok(r.ok, `${a[1]}: ${r.reason}`); return r.state; };

test("an army with pack horses marches faster and needs less from the land", () => {
  const s = setup(), on = ok(s, "PackHorses");
  const link = (x) => armyLinkHours(rules, world, x, x.armies[A], W, G, "spring");
  assert.ok(near(link(on), link(s) / P.speed));
  const used = (x) => armyLosses(rules, world, x, x.armies[A], W, "spring").used;
  assert.ok(near(used(on), used(s) * P.supplyShare));
  assert.equal(give(on, "PackHorses").code, "AlreadyPacked");
  assert.equal(give(s, "StopPackHorses").code, "NotPacked");
  assert.equal(ok(on, "StopPackHorses").armies[A].pack, false);
  assert.equal(give(s, "PackHorses", { armyId: "army_99" }).code, "UnknownArmy");
});

test("they cost a horse per company a day, and go home when the realm has none left", () => {
  const s = setup();
  for (const p of Object.values(s.provinces)) p.owner = p.id === W ? "west" : "east"; // one province, to count its horses
  const on = ok(s, "PackHorses"), perHour = realmUpkeep(rules, world, on).west.total.horses;
  assert.ok(near(perHour * 24, 4 * P.horsesPerCompanyPerDay));
  const after = (x) => engine.advanceTo(x, x.time + hours(24)).realms.west.resources.horses;
  assert.ok(near(after(s) - after(on), 4 * P.horsesPerCompanyPerDay, 1e-3));
  assert.equal(give(setup(3), "PackHorses").code, "NotEnoughResources");
  const poor = structuredClone(on);
  poor.realms.west.resources.horses = 0;
  world.provinceIds.forEach((id) => { poor.provinces[id].morale = 0; });
  const spent = engine.advanceTo(poor, poor.time + hours(2));
  assert.equal(spent.armies[A].pack, false);
  assert.equal(spent.realms.west.upkeepUnpaid, false, "no soldier is unpaid for it");
  assert.deepEqual(spent.events.filter((e) => e.type === "PackHorsesSpent").map((e) => e.payload), [{ realm: "west", armies: [A] }]);
});

test("switched on under way the rest of the road is timed anew; many small steps give the same", () => {
  const s = ok(setup(), "Move", { provinceId: G }), eta = s.armies[A].move.leg.endAt, half = Math.round(eta / 2);
  const on = ok(s, "PackHorses", {}, half);
  assert.ok(Math.abs(on.armies[A].move.leg.endAt - (half + (eta - half) / P.speed)) <= 2);
  let small = on;
  for (let i = 0; i < 40; i++) small = engine.advanceTo(small, small.time + hours(1));
  assert.deepEqual(engine.advanceTo(on, on.time + hours(40)), small);
});

test("a company split off keeps its horses; other realms can't see them", () => {
  const on = ok(setup(), "PackHorses"), split = ok(on, "Split", { units: { men_at_arms: 1 } });
  assert.ok(Object.values(split.armies).filter((a) => a.owner === "west" && a.role === "field").every((a) => a.pack));
  const e = structuredClone(on);
  e.players.player_2 = { ...e.players.player_1, id: "player_2", realmId: "east" };
  const seen = visibleState(rules, world, e, "player_2").armies[A];
  assert.ok(!seen || seen.units || seen.pack === null);
});

test("bots take them for armies that march, and send them home when they rest", () => {
  const think = (s) => createBots(engine, { behaviours: [packs] }).think(s, "player_1");
  const s = setup(500, "bot");
  assert.deepEqual(think(s), [], "at rest and fed: none");
  const going = ok(s, "Move", { provinceId: G });
  assert.deepEqual(think(going).map((t) => [t.type, t.payload.armyId]), [["PackHorses", A]]);
  const poor = structuredClone(going);
  poor.realms.west.resources.horses = rules.data.bots.global.packs.keep;
  assert.deepEqual(think(poor), [], "those kept for cavalry stay");
  assert.deepEqual(think(ok(s, "PackHorses")).map((t) => t.type), ["StopPackHorses"]);
});

test("the army bar has a switch that tells what they do and cost", () => {
  const html = (s) => armyBarHtml(armyInfo(A, null, { world, engine, state: engine.visibleState(s, "player_1"), playerId: "player_1" }), {});
  assert.match(html(setup()), /data-command="pack" aria-pressed="false"[\s\S]*15% faster, eats 25% less[\s\S]*Pack horses[\s\S]*4 horses a day/);
  assert.match(html(ok(setup(), "PackHorses")), /data-command="pack" aria-pressed="true"/);
});

test("v30 → v31: no army of an older save has any, those at sea neither", () => {
  const old = { schemaVersion: 30, armies: { a: { id: "a" } }, voyages: { b: { id: "b", army: { id: "b" } } } };
  assert.deepEqual(MIGRATIONS[30](old), { schemaVersion: 31, armies: { a: { id: "a", pack: false } }, voyages: { b: { id: "b", army: { id: "b", pack: false } } } });
  assert.ok(!("pack" in old.armies.a));
  assert.equal(days(1), hours(24));
});
