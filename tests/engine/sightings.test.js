// Armies lost from sight are remembered for a while (M9, GDD §5a, D-137).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, updateLastSeen } from "../../engine/index.js";
import { createPlayerHost } from "../../host/playerHost.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyMarkers, ageText, seenArmy } from "../../ui/map/armies.js";
import { lastSeenInfo, lastSeenTipHtml } from "../../ui/panels/sight.js";
import { provinceInfo, provincePanelHtml, provinceTooltipHtml } from "../../ui/panels/provinceInfo.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const F = "prov_fenmoor", I = "prov_ironhold", H = "prov_highcrag";
const see = (s) => engine.visibleState(s, "p_west");
const next = (seen, before, after) => updateLastSeen(rules, world, seen, before, after);

/** The enemy's army in Ironhold, seen by the west from the road there; Highcrag behind it is out of sight. */
function start() {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p_west", realmId: "west" }, { id: "p_east", realmId: "east" }] }));
  const foe = Object.values(s.armies).find((a) => a.owner === "east" && a.role === "field");
  Object.assign(foe, { location: I, units: { men_at_arms: 8 }, homes: {} });
  Object.assign(Object.values(s.armies).find((a) => a.owner === "west" && a.role === "field"), { location: I, road: { a: "prov_greenwood", b: I, f: 0.6 }, units: { men_at_arms: 1 }, homes: {} });
  assert.equal(see(s).armies[foe.id].size, "medium");
  return { s, id: foe.id };
}

/** Views every game hour while it marches off to Highcrag. */
function marchOff(h = 400) {
  let { s, id } = start();
  const r = engine.applyOrder(s, order("p_east", "Move", { armyId: id, provinceId: H }), s.time);
  assert.ok(r.ok, r.reason);
  s = r.state;
  let view = see(s), seen = {};
  const found = [];
  for (let i = 1; i <= h; i++) {
    s = engine.advanceTo(s, hours(i));
    const v = see(s);
    seen = next(seen, view, v);
    view = v;
    if (seen[id]) found.push({ i, ...seen[id] });
  }
  return { id, found, view, seen };
}

test("an army that marches out of sight is remembered where it left the circle, for 3 game days", () => {
  const { id, found, seen } = marchOff();
  const a = found[0];
  assert.equal(a.at, hours(a.i), "the first time it wasn't seen");
  assert.deepEqual([a.province, a.size, a.units, a.owner], [I, "medium", null, "east"]);
  assert.ok(a.leg.a === I && a.leg.b === H);
  assert.equal(found.length, 24 * rules.terrain.vision.lastSeenDays);
  assert.equal(seen[id], undefined);
});

test("it is forgotten when seen again, when its province shows it left, and when its realm falls", () => {
  const { s, id } = start();
  const gone = (t = 1) => { const x = structuredClone(s); x.time = hours(t); x.armies[id].location = H; return x; };
  const before = see(s);
  // It stood in Ironhold, which the west still sees: it can see that it left, or was destroyed.
  assert.deepEqual(next({}, before, see(gone())), {});
  const memory = { [id]: { id, owner: "east", units: null, size: "medium", province: H, location: H, road: null, leg: null, at: 0 } };
  assert.ok(next(memory, before, see(gone()))[id]);
  assert.deepEqual(next(memory, before, before), {}, "in sight again");
  const scouted = gone();
  delete scouted.armies[id];
  Object.assign(Object.values(scouted.armies).find((a) => a.owner === "west" && a.role === "field"), { location: H, road: null });
  assert.deepEqual(next(memory, see(gone()), see(scouted)), {}, "someone looked: nobody there");
  const fallen = gone();
  fallen.realms.east.status = "eliminated";
  assert.deepEqual(next(memory, before, see(fallen)), {});
});

test("an army that hides in a marsh is remembered there; own armies and garrisons never are", () => {
  const { s, id } = start();
  s.armies[id].location = F; // a marsh: visible only to scouts
  const mine = Object.values(s.armies).find((a) => a.owner === "west" && a.role === "field");
  Object.assign(mine, { location: F, road: null, units: { men_at_arms: 3 } });
  const before = see(s);
  assert.equal(before.armies[id].units.men_at_arms, 8);
  const later = structuredClone(s);
  later.time = hours(1);
  delete later.armies[mine.id];
  const seen = next({}, before, see(later));
  assert.deepEqual(Object.keys(seen), [id]);
  assert.deepEqual([seen[id].province, seen[id].units], [F, { men_at_arms: 8 }], "what the scouts counted");
});

test("the host's view carries the memory, and keeps it while the debug full map is on", () => {
  const { s, id } = start();
  const m = engine.applyOrder(s, order("p_east", "Move", { armyId: id, provinceId: H }), s.time).state;
  const clock = { ms: 0 };
  const host = createPlayerHost({ engine, state: m, playerId: "p_west", debug: true, speed: 1000, now: () => clock.ms });
  for (let i = 0; i < 400 && !host.getState().lastSeen[id]; i++) { clock.ms += hours(1) / 1000; host.update(); }
  assert.ok(host.getState().lastSeen[id]);
  const kept = host.getState().lastSeen;
  host.setFullMap(true);
  assert.equal(host.getState().lastSeen, undefined);
  host.setFullMap(false);
  assert.deepEqual(host.getState().lastSeen, kept);
});

test("on screen: a marker with its age that doesn't move, and the province says it in words", () => {
  const { found, view, id } = marchOff(60);
  const state = { ...view, lastSeen: { [id]: found.at(-1) } };
  assert.ok(found.length, "it left within 60 hours");
  const seats = Object.fromEntries(world.provinceIds.map((p, i) => [p, [i * 10, 0]]));
  const at = (t) => armyMarkers(seats, state, t).find((x) => seenArmy(x.id) === id);
  const m = at(state.time);
  assert.deepEqual([m.owner, m.text, m.age], ["east", "••", ageText(state.time - found[0].at)]);
  assert.deepEqual([m.x, m.y], [at(state.time + hours(5)).x, m.y]);
  assert.equal(armyMarkers(seats, view, view.time).some((x) => x.age !== null), false);
  const ctx = { world, rules, view: state, realmId: "west" };
  const info = provinceInfo(I, ctx);
  assert.match(provincePanelHtml(info, { tab: "troops" }), /<h3>Last seen<\/h3>[\s\S]*Medium army[\s\S]*on the road to Highcrag, [^<]* ago/);
  assert.match(provinceTooltipHtml(info), /Last seen [^<]* ago:<\/span> Medium army of Duchy of the East/);
  assert.match(lastSeenTipHtml(lastSeenInfo(id, ctx)), /last seen on the road to Highcrag .* ago/);
  assert.equal(lastSeenInfo("army_nobody", ctx), null);
  assert.deepEqual([ageText(1), ageText(hours(14)), ageText(hours(50))], ["<1 h", "14 h", "2 d"]);
});

test("an ally's army that goes to sea or is disbanded leaves no memory: allies are always in sight (D-291)", () => {
  const { s, id } = start();
  const before = see(s);
  const gone = structuredClone(s);
  delete gone.armies[id];
  const after = see(gone);
  const hidden = { ...after, eyes: [] }; // the city it stood in is out of sight now
  assert.ok(next({}, before, hidden)[id], "an enemy's is remembered");
  assert.deepEqual(next({}, before, { ...hidden, alliances: { a: { id: "a", members: { west: {}, east: {} } } } }), {});
  assert.deepEqual(next({}, before, { ...hidden, voyages: { [id]: { id } } }), {}, "one seen at sea neither");
});
