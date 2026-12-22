// The season calendar (M6, D-116): where a time lies in it, and the SeasonChanged event.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, seasonAt, seasonInfo, productionByProvince, days, hours, minutes } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const T = rules.terrain;
const { order, lengthDays } = T.seasons;
const LEN = days(lengthDays);
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const fresh = () => engine.createGame({ gameSeed: 7, players: [{ id: "player_1", realmId: "west" }] });
const changes = (s) => s.events.filter((e) => e.type === "SeasonChanged");

test("the calendar: four seasons of 7 days, one year; seasonInfo knows the next one and the year", () => {
  assert.deepEqual([order.length, lengthDays], [4, 7]);
  assert.deepEqual(seasonInfo(T, 0, order[0]), { season: order[0], next: order[1], year: 1, startsAt: 0, endsAt: LEN });
  assert.equal(seasonInfo(T, LEN - 1, order[0]).season, order[0]);
  assert.deepEqual(seasonInfo(T, LEN * 4, order[0]), { season: order[0], next: order[1], year: 2, startsAt: LEN * 4, endsAt: LEN * 5 });
  assert.deepEqual([3, 4].map((n) => seasonInfo(T, LEN * n, order[2]).year), [1, 2], "a year runs from the scenario's first season");
});

test("SeasonChanged is logged once, at the exact start of each season, with the new output", () => {
  const s = engine.advanceTo(fresh(), LEN * 4 + hours(5));
  assert.deepEqual(changes(s).map((e) => [e.time, e.payload]), [
    [LEN, { season: order[1], previous: order[0], year: 1 }],
    [LEN * 2, { season: order[2], previous: order[1], year: 1 }],
    [LEN * 3, { season: order[3], previous: order[2], year: 1 }],
    [LEN * 4, { season: order[0], previous: order[3], year: 2 }],
  ]);
  const grain = (t) => { const x = structuredClone(s); x.time = t; return productionByProvince(rules, world, x).prov_westmarch.grain; };
  assert.ok(grain(LEN * 2) > grain(LEN * 2 - 1), "the harvest starts with Autumn");
  assert.ok(grain(LEN * 3) < grain(LEN * 3 - 1), "and ends with Winter");
});

test("another start season shifts the calendar", () => {
  const late = structuredClone(files.scenario);
  late.startSeason = order[2];
  const w = buildWorld(rules, files.map, late);
  const e = createEngine(rules, { world: w });
  const s = e.advanceTo(e.createGame({ gameSeed: 1 }), LEN * 2);
  assert.deepEqual(changes(s).map((x) => x.payload.season), [order[3], order[0]]);
  assert.equal(seasonAt(T, s.time, w.scenario.startSeason), order[0]);
});

test("a full year in one jump equals the same year in uneven steps", () => {
  const end = LEN * 4 + minutes(30);
  const jump = engine.advanceTo(fresh(), end);
  let s = fresh();
  while (s.time < end) s = engine.advanceTo(s, Math.min(end, s.time + hours(7) + 1234));
  assert.deepEqual(s, jump);
  assert.equal(changes(s).length, 4);
});
