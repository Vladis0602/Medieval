// The match looked back on: VP over time and a realm's record, from the event log (M12, D-165).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, days, realmRecord, realmVp, vpHistory } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { createLocalHost } from "../../host/localHost.js";
import { loadWorld } from "../../host/loadGame.js";
import { rules } from "../helpers.js";

const { world } = await loadWorld("europe", "1200");
const engine = createEngine(rules, { world });
const ev = (type, payload, time = 0) => ({ id: "e", type, time, payload });

test("in a real match the history ends at the true points, for every player's view too", () => {
  let ms = 0;
  const host = createLocalHost({ engine, state: engine.createGame({ gameSeed: 3, players: [{ id: "p", realmId: "france" }] }), speed: 5000, now: () => ms, bots: createBots(engine) });
  ms = days(7) / 5000;
  const s = host.update();
  const history = vpHistory(world, s);
  assert.ok(history.length > 3, "land changed hands");
  const now = realmVp(world, s);
  for (const [id, vp] of Object.entries(history.at(-1).vp)) assert.equal(vp, now[id], id);
  assert.equal(history[0].time, 0);
  assert.equal(history.at(-1).time, s.time);
  assert.deepEqual(vpHistory(world, engine.visibleState(s, "p")), history);
  assert.deepEqual(realmRecord(engine.visibleState(s, "p"), "france"), realmRecord(s, "france"));
});

test("a realm's record counts its own deeds, from either side", () => {
  const battle = (o) => ev("BattleResolved", { attacker: { realm: "west" }, defender: { realm: "east" }, winner: "a", timedOut: false, start: { a: { x: 4 }, b: { x: 3, y: 1 } }, end: { a: { x: 2.5 }, b: { x: 0, y: 0 } }, ...o });
  const events = [
    battle({ assault: true }), battle({ winner: "b" }), battle({ winner: "a", timedOut: true }),
    battle({ attacker: { realm: "north", realms: ["north", "west"] } }), battle({ attacker: { realm: "north" } }),
    ev("SallyFought", { attacker: { realm: "east" }, defender: { realm: "west" }, start: { a: { x: 2 }, b: { x: 2 } }, end: { a: { x: 1 }, b: { x: 1 } } }),
    ev("ProvinceCaptured", { from: "east", to: "west" }), ev("ProvinceCaptured", { from: "west", to: "east" }), ev("ProvinceRevolted", { realm: "west", to: "rebels" }),
    ev("TradeAgreed", { from: "east", to: "west" }), ev("BuildingCompleted", { realm: "west" }), ev("BuildingCompleted", { realm: "east" }), ev("UnitRecruited", { realm: "west" }), ev("LeviesMustered", { realm: "west", units: { a: 2, b: 1 } }),
    ev("CommanderCaptured", { realm: "west", by: "east" }), ev("CommanderExecuted", { realm: "west", by: "east" }), ev("CommanderCaptured", { realm: "east", by: "west" }), ev("CommanderKilled", { realm: "west" }),
  ];
  assert.deepEqual(realmRecord({ events }, "west"), {
    provincesTaken: 1, provincesLost: 2, battlesWon: 2, battlesLost: 2, castlesStormed: 1, companiesBeaten: 17, companiesLost: 7,
    built: 1, trained: 1, levies: 3, lordsCaptured: 1, lordsLost: 2, trades: 1,
  });
});
