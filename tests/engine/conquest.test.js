// War, order and conquest in the people's morale, and revolts in conquered land (GDD §6, D-289).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, hours, moraleTarget, pairKey, revoltRisk, visibleState, warsOf } from "../../engine/index.js";
import { conquestMorale } from "../../engine/morale.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, order, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const map = structuredClone(files.map);
map.provinces.find((p) => p.id === "prov_highcrag").culture = "baltic"; // strangers to both realms
const world = buildWorld(rules, map, files.scenario);
const engine = createEngine(rules, { world });
const M = rules.data.economy.morale;
const [W, G, HC, I, F] = ["prov_westmarch", "prov_greenwood", "prov_highcrag", "prov_ironhold", "prov_fenmoor"];
const setup = (gameSeed = 3) => structuredClone(engine.createGame({ gameSeed, players: [{ id: "p1", realmId: "west" }, { id: "p2", realmId: "east" }] }));
const parts = (s, pid) => moraleTarget(rules, world, s, pid).parts;
const events = (s, type) => s.events.filter((e) => e.type === type);
const war = (s, on) => { if (on) s.relations[pairKey("west", "east")] = { status: "war", since: 0, attacker: "west" }; else delete s.relations[pairKey("west", "east")]; };

/** West's army has just taken Highcrag from east. */
function conquered(gameSeed) {
  const s = setup(gameSeed);
  war(s, true);
  s.armies.army_1.location = HC;
  delete s.armies.army_2;
  let at = s;
  while (!events(at, "ProvinceCaptured").length) { assert.ok(at.time < days(2)); at = engine.advanceTo(at, at.time + hours(1) / 6); }
  return structuredClone(at);
}

test("each war with a realm that stands weighs on all provinces, a fallen enemy and independents don't", () => {
  const s = setup();
  war(s, false);
  assert.deepEqual([parts(s, W).wars, warsOf(s, "west")], [0, []]);
  war(s, true);
  assert.deepEqual([parts(s, W).wars, parts(s, G).wars, parts(s, I).wars, parts(s, F).wars], [M.war.perWar, M.war.perWar, M.war.perWar, 0]);
  assert.deepEqual(warsOf(s, "west"), ["east"]);
  s.realms.east.status = "eliminated";
  assert.deepEqual([parts(s, W).wars, warsOf(s, "west")], [0, []]);
});

test("many wars weigh no more than maxPenalty", () => {
  const s = setup();
  for (let i = 0; i < 10; i++) { s.realms[`x${i}`] = { status: "active" }; s.relations[pairKey("west", `x${i}`)] = { status: "war" }; }
  assert.equal(parts(s, W).wars, M.war.maxPenalty);
});

test("companies in the city or in a fort of the province keep order; garrisons, marches and strangers don't", () => {
  const s = setup();
  const a = s.armies.army_1;
  Object.assign(a, { units: { men_at_arms: 3, levy_bowmen: 1.5 }, lost: {}, location: G });
  assert.equal(parts(s, G).army, 5 * M.army.perCompany, "a damaged company counts");
  assert.equal(parts(s, W).army, 0, "its garrison doesn't count");
  a.homes = { [G]: { levy_bowmen: 1.5 } };
  assert.equal(parts(s, G).army, 3 * M.army.perCompany, "its own levies don't count");
  a.homes = { [W]: { levy_bowmen: 1.5 } };
  assert.equal(parts(s, G).army, 5 * M.army.perCompany, "those of another province do");
  a.move = { dest: W, path: [], leg: null };
  assert.equal(parts(s, G).army, 0);
  a.move = null;
  const to = world.provinces[G].neighbors[0].id;
  a.road = { a: G, b: to, f: 0.4 };
  assert.equal(parts(s, G).army, 0, "on an open road");
  s.provinces[G].borderForts = { [to]: { level: 1, f: 0.4 } };
  assert.equal(parts(s, G).army, 5 * M.army.perCompany);
  Object.assign(a, { road: null, owner: "east" });
  assert.equal(parts(s, G).army, 0);
  Object.assign(a, { owner: "west", units: { men_at_arms: 90 } });
  assert.equal(parts(s, G).army, M.army.max);
});

test("a conquered province falls to startsAt and its penalty fades evenly", () => {
  const s = conquered();
  const p = s.provinces[HC];
  const K = M.conquest.realm;
  assert.equal(p.owner, "west");
  assert.ok(p.morale <= K.startsAt);
  assert.ok(p.morale < s.provinces[W].morale && p.morale < s.provinces[G].morale);
  assert.deepEqual(p.conquest, { moraleAdd: K.moraleAdd, since: s.time, until: s.time + days(K.days) });
  assert.equal(conquestMorale(p, s.time), K.moraleAdd);
  assert.equal(conquestMorale(p, s.time + days(K.days) / 2), K.moraleAdd / 2);
  assert.equal(conquestMorale(p, p.conquest.until), 0);
  assert.equal(visibleState(rules, world, s, "p1").provinces[HC].conquest.moraleAdd, K.moraleAdd);
});

test("independents mind less, and land freed by its first owner doesn't mind at all", () => {
  const take = (change) => {
    const s = setup();
    war(s, true);
    delete s.armies.army_2;
    change(s);
    let at = s;
    while (!events(at, "ProvinceCaptured").length) { assert.ok(at.time < days(3)); at = engine.advanceTo(at, at.time + hours(1)); }
    return at;
  };
  const free = take((s) => { s.armies.army_1.location = F; for (const a of Object.values(s.armies)) if (a.location === F && a.role === "garrison") delete s.armies[a.id]; s.provinces[F].morale = 70; });
  assert.equal(free.provinces[F].conquest.moraleAdd, M.conquest.independent.moraleAdd);
  const back = take((s) => { s.armies.army_1.location = G; s.provinces[G].owner = "east"; for (const a of Object.values(s.armies)) if (a.location === G && a.role === "garrison") delete s.armies[a.id]; s.provinces[G].morale = 50; });
  assert.equal(back.provinces[G].owner, "west");
  assert.equal(back.provinces[G].conquest, null);
  assert.ok(back.provinces[G].morale > M.conquest.realm.startsAt);
});

test("revolt risk in conquered land: low morale, by the companies in the city, once a day", () => {
  const s = conquered();
  const R = M.revolt;
  const p = s.provinces[HC];
  p.morale = R.belowMorale - 1;
  const risk = (n, change = () => {}) => { const x = structuredClone(s); if (n) x.armies.army_1.units = { men_at_arms: n }; else delete x.armies.army_1; change(x); return revoltRisk(rules, x, HC); };
  assert.deepEqual(risk(0), { chance: R.chancePerDay, nextAt: p.conquest.since + days(1), cause: "conquest", missing: R.guardCompanies });
  assert.ok(Math.abs(risk(1).chance - R.chancePerDay * (1 - 1 / R.guardCompanies)) < 1e-12);
  assert.equal(risk(1).missing, R.guardCompanies - 1);
  assert.equal(risk(R.guardCompanies), null);
  assert.equal(risk(0, (x) => { x.provinces[HC].morale = R.belowMorale; }), null);
  assert.equal(risk(0, (x) => { x.provinces[HC].conquest = null; }), null);
  assert.equal(risk(0, (x) => { x.provinces[HC].occupation = { realm: "east" }; }), null);
  assert.equal(risk(0, (x) => { x.time += days(1) + 1; }).nextAt, p.conquest.since + days(2));
});

test("left alone it revolts sooner or later, a guarded one never; the penalty ends with the province", () => {
  let revolts = 0;
  for (let i = 0; i < 12; i++) {
    const s = conquered(i);
    s.provinces[HC].buildings = {};
    s.realms.west.taxes.level = "high"; // a just ruler makes up for much
    const stay = engine.advanceTo(s, s.time + days(8));
    assert.equal(events(stay, "ProvinceRevolted").length, 0);
    assert.equal(stay.provinces[HC].conquest, null, "it has calmed down");
    s.armies.army_1.location = W;
    const gone = engine.advanceTo(s, s.time + days(8));
    const [e] = events(gone, "ProvinceRevolted");
    if (!e) continue;
    revolts++;
    assert.equal((e.time - s.time) % days(1), 0);
    assert.deepEqual([e.payload.provinceId, e.payload.realm], [HC, "west"]);
    assert.equal(gone.provinces[HC].conquest, null);
    let steps = s;
    while (steps.time < gone.time) steps = engine.advanceTo(steps, steps.time + hours(5) < gone.time ? steps.time + hours(5) : gone.time);
    assert.deepEqual(steps, gone, "many small steps end the same");
  }
  assert.ok(revolts > 0, "no revolt in 12 games");
});
