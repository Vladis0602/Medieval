// The game screen gets only what the player may see (M9, D-136).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createEngine, buildWorld } from "../../engine/index.js";
import { createPlayerHost } from "../../host/playerHost.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const engine = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
const start = (debug) => {
  const clock = { ms: 0 };
  const state = engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] });
  return { clock, state, host: createPlayerHost({ engine, state, playerId: "p", debug, now: () => clock.ms }) };
};
const isView = (s) => s.viewer === "west" && s.gameSeed === null && s.realms.east.resources === null && s.scheduled.length === 0;

test("every state it hands out is the player's view, orders' answers included", () => {
  const { host, clock, state } = start(false);
  assert.deepEqual(host.getState(), { ...engine.visibleState(state, "p"), lastSeen: {}, callForecasts: {} });
  clock.ms = 5000;
  assert.ok(isView(host.update()));
  assert.equal(host.getState(), host.getState(), "the same view while nothing changed");
  const army = Object.values(host.getState().armies).find((a) => a.owner === "west" && a.role === "field");
  const good = host.submit(host.makeOrder("p", "Move", { armyId: army.id, provinceId: "prov_nowhere" }));
  assert.ok(!good.ok && good.reason && isView(good.state));
  const done = host.submit(host.makeOrder("p", "Build", { provinceId: army.location, building: "farm" }));
  assert.ok(isView(done.state));
});

test("nothing on it leads to the real state, unless in debug mode", () => {
  const { host } = start(false);
  assert.ok(!("fullState" in host) && !("setFullMap" in host) && !("journal" in host));
  for (const [name, v] of Object.entries(host)) assert.ok(typeof v === "function" || typeof v === "string", name);
  const d = start(true).host;
  assert.ok(isView(d.getState()), "debug mode starts with the fog on");
  d.setFullMap(true);
  assert.equal(d.getState(), d.fullState());
  d.setFullMap(false);
  assert.ok(isView(d.getState()));
});

test("the UI has no other source: it never makes a local host, and only the debug tools see past the fog", () => {
  const read = readdirSync("ui", { recursive: true }).filter((f) => f.endsWith(".js"));
  assert.ok(read.length > 30);
  for (const f of read) {
    const code = readFileSync(`ui/${f}`, "utf8");
    assert.doesNotMatch(code, /localHost|playerHost|host\/session|createLocalHost|bots\/|visibleState\(/, f);
    if (f !== "debugTools.js" && f !== "panels/realmOverview.js") assert.doesNotMatch(code, /fullState|setFullMap|createGame|advanceTo/, f);
    if (f !== "main.js" && f !== "debugTools.js") assert.doesNotMatch(code, /debugTools\.js/, f);
  }
  assert.equal(readFileSync("ui/debugTools.js", "utf8").match(/fullState/g).length, 1, "only for the debug realm overview");
  const main = readFileSync("ui/main.js", "utf8");
  assert.match(main, /const overview = debug \? mountOverview/);
  assert.match(main, /if \(debug\) mountFullMap/);
  assert.equal(main.match(/mountOverview|mountFullMap/g).length, 4, "each imported and mounted once, both behind the debug switch");
});
