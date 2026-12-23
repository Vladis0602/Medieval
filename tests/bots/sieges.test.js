// How bots besiege castles, defend them and relieve them (M11, D-149).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, siegeStatus } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { general } from "../../bots/general.js";
import { sieges, breachHours } from "../../bots/sieges.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, order, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const field = (s, realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");
const garrison = (s, pid) => Object.values(s.armies).find((a) => a.role === "garrison" && a.location === pid);

/** `by` besieges a castle for two hours; the other realm's army is far away or gone. */
function siege({ by = "east", at = "prov_greenwood", units = { men_at_arms: 6 }, fort = 1, food = null, change = () => {} } = {}) {
  let s = structuredClone(engine.createGame({ gameSeed: 7, players: [] }));
  s.provinces[at].fortLevel = fort;
  const army = field(s, by);
  Object.assign(army, { units, homes: {}, location: at });
  const other = field(s, by === "east" ? "west" : "east");
  delete s.armies[other.id];
  for (const r of ["east", "west"]) Object.assign(s.realms[r].resources, { gold: 9000, grain: 9000, timber: 9000, iron: 2000, manpower: 3000 });
  s = structuredClone(engine.advanceTo(s, hours(2)));
  assert.ok(siegeStatus(rules, world, s, at), "a siege is on");
  if (food !== null) s.provinces[at].food = food;
  change(s, army.id);
  return s;
}
const think = (behaviour, s, realm = "east") => createBots(engine, { behaviours: [behaviour] }).think(s, `bot_${realm}`);
const types = (thoughts) => thoughts.map((t) => t.type);
const workshop = (s) => { s.provinces.prov_ironhold.buildings.siege_workshop = 1; };
function obey(s, thoughts, realm = "east") {
  for (const { type, payload } of thoughts) {
    const r = engine.applyOrder(s, order(`bot_${realm}`, type, payload, s.time), s.time);
    assert.ok(r.ok, `${type}: ${r.reason}`);
    s = r.state;
  }
  return structuredClone(s);
}

test("it storms a weak castle when that costs less than waiting, and starves out a strong one", () => {
  const weak = siege({ units: { men_at_arms: 12 } });
  const [t] = think(sieges, weak);
  assert.equal(t.type, "Assault");
  assert.match(t.why, /Storm Greenwood: it costs us about \d+% of our strength, against \d+ more hours/);
  assert.ok(Object.values(obey(weak, [t]).battles)[0].assault);
  const strong = siege({ units: { men_at_arms: 4 }, fort: 4, change: (s) => { garrison(s, "prov_greenwood").units = { levy_spearmen: 4 }; } });
  assert.ok(!types(think(sieges, strong)).includes("Assault"));
});

test("it doesn't storm what falls within the hour", () => {
  const nearly = siege({ units: { men_at_arms: 6 }, food: 0, change: (s) => { s.provinces.prov_greenwood.occupation.starving = { lost: 0.99 }; } });
  assert.ok(!types(think(sieges, nearly)).includes("Assault"));
});

test("engines are built on site when they shorten the siege, and batter the walls once there", () => {
  const long = (change) => siege({ fort: 3, units: { men_at_arms: 8 }, change: (s, id) => { workshop(s); garrison(s, "prov_greenwood").units = { levy_spearmen: 5 }; change?.(s, id); } });
  const s = long();
  const t = think(sieges, s).find((x) => x.type === "BuildEngine");
  assert.match(t.why, /breaches the walls about \d+ h sooner/);
  let n = s;
  let ordered = 0;
  for (let i = 0; i < 6; i++) {
    const more = think(sieges, n).filter((x) => x.type === "BuildEngine");
    if (!more.length) break;
    ordered += more.length;
    n = obey(n, more);
  }
  assert.ok(ordered >= 1 && ordered < 5, `${ordered} engines: not more than help`);
  assert.ok(!types(think(sieges, long((x) => { x.provinces.prov_greenwood.food = 0.2; }))).includes("BuildEngine"), "it falls soon anyway");
  assert.ok(!types(think(sieges, long((x) => { x.realms.east.resources.gold = 100; }))).includes("BuildEngine"));
  const there = long((x, id) => { x.armies[id].units.battering_ram = 1; });
  assert.deepEqual(think(sieges, there).filter((x) => x.type === "SiegeStance").map((x) => x.payload.stance), ["bombard"]);
});

test("breachHours adds up the engines as they come", () => {
  assert.equal(breachHours(100, 0, []), Infinity);
  assert.equal(breachHours(100, 10, []), 10);
  assert.equal(breachHours(100, 0, [{ at: 5, rate: 10 }]), 15);
  assert.equal(breachHours(100, 10, [{ at: 5, rate: 40 }]), 6);
  assert.equal(breachHours(100, 50, [{ at: 5, rate: 40 }]), 2, "down before the second is ready");
});

test("at war it gets a Siege Workshop, once", () => {
  const s = siege({ units: { men_at_arms: 4 }, fort: 3 });
  const [t] = think(sieges, s).filter((x) => x.type === "Build");
  assert.equal(t.payload.building, "siege_workshop");
  assert.ok(!types(think(sieges, obey(s, [t]))).includes("Build"));
  workshop(s);
  assert.ok(!types(think(sieges, s)).includes("Build"));
});

test("a garrison sallies when it wins by it, or for a last blow; not against a strong camp", () => {
  const besieged = (units, extra = {}) => siege({ by: "west", at: "prov_ironhold", fort: 3, units, ...extra });
  assert.deepEqual(types(think(sieges, besieged({ battering_ram: 2 }))).filter((t) => t === "Sally"), ["Sally"], "engines left alone");
  const camp = { men_at_arms: 10 };
  assert.ok(!types(think(sieges, besieged(camp))).includes("Sally"));
  const lost = think(sieges, besieged(camp, { food: 0, change: (s) => { s.provinces.prov_ironhold.occupation.starving = { lost: 0.8 }; } }));
  assert.match(lost.find((t) => t.type === "Sally").why, /last blow/);
});

test("two armies too weak alone meet, and then relieve the castle together", () => {
  const s = siege({ by: "west", at: "prov_fenmoor", fort: 2, units: { men_at_arms: 6 }, change: (x) => {
    x.provinces.prov_fenmoor.owner = "east";
    garrison(x, "prov_fenmoor").owner = "east";
    const army = (id, location, units) => { x.armies[id] = { id, owner: "east", location, units, commanderId: null, role: "field", move: null, road: null, raiding: false, standing: null, siegeOrder: "blockade", homes: {} }; };
    army("army_x", "prov_ironhold", { men_at_arms: 4 });
    army("army_y", "prov_highcrag", { light_cavalry: 4 }); // on foot it would come too late
  } });
  const [t, ...more] = think(general, s).filter((x) => x.type === "Move");
  assert.equal(more.length, 0, "the first waits for the second");
  assert.match(t.why, /Together we beat .* meet in/);
  const met = structuredClone(s);
  met.armies.army_x.units = { men_at_arms: 8 };
  delete met.armies.army_y;
  assert.deepEqual(think(general, met).filter((x) => x.type === "Move").map((x) => x.payload.provinceId), ["prov_fenmoor"]);
});
