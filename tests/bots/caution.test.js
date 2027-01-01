// Bots don't walk into battles they would lose (D-272).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { general } from "../../bots/general.js";
import { sieges } from "../../bots/sieges.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, order, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const engine = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
const IH = "prov_ironhold", HC = "prov_highcrag", FM = "prov_fenmoor";
const field = (s, realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");
function game(change) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }));
  s.provinces[FM].owner = "west";
  for (const [id, a] of Object.entries(s.armies)) if (a.location === FM) delete s.armies[id];
  change(s, field(s, "east"), field(s, "west"));
  return s;
}
const think = (s, behaviour = general) => createBots(engine, { behaviours: [behaviour] }).think(s, "bot_east");
const obey = (s, t) => { const r = engine.applyOrder(s, order("bot_east", t.type, t.payload, s.time), s.time); assert.ok(r.ok, r.reason); return structuredClone(r.state); };
const FEW = { men_at_arms: 1, light_cavalry: 1 }, MANY = { men_at_arms: 14 };

test("an army in a city with a stronger enemy near is told to leave the walls to the garrison", () => {
  const s = game((x, east, west) => { Object.assign(east, { units: FEW, location: IH }); Object.assign(west, { units: MANY, location: FM, road: { a: FM, b: IH, f: 0.49 } }); }); // in sight of its walls
  const [stand] = think(s).filter((t) => t.type === "SetStandingOrder");
  assert.deepEqual(stand.payload, { armyId: field(s, "east").id, kind: "RetreatIfStronger", provinceId: HC });
  obey(s, stand);
  Object.assign(s.armies[field(s, "west").id], { location: "prov_westmarch", road: null });
  assert.deepEqual(think(s).filter((t) => t.type === "SetStandingOrder"), [], "nobody near");
});

test("small armies don't march to the big one through or into a stronger enemy", () => {
  const s = game((x, east, west) => {
    Object.assign(east, { units: { men_at_arms: 3 }, location: IH });
    x.armies.army_x = { ...structuredClone(east), id: "army_x", units: { men_at_arms: 1 }, homes: {}, commanderId: null, location: HC };
    Object.assign(west, { units: MANY, location: IH });
  });
  assert.ok(!think(s).some((t) => t.type === "Move" && t.payload.provinceId === IH));
});

test("on the way into a city that a stronger enemy has reached, it turns off", () => {
  let s = game((x, east, west) => { x.relations = {}; Object.assign(east, { units: FEW, location: HC }); west.units = MANY; });
  s = obey(s, { type: "Move", payload: { armyId: field(s, "east").id, provinceId: IH } });
  s = structuredClone(engine.advanceTo(s, 3_600_000));
  assert.deepEqual(think(s).filter((t) => t.type === "Redirect"), []);
  const war = game(() => {}).relations;
  s.relations = war;
  field(s, "west").location = IH;
  const [turn] = think(s);
  assert.equal(turn.type, "Redirect");
  assert.equal(turn.payload.provinceId, HC);
  obey(s, turn);
});

test("a garrison strikes no last blow while a relief army is there or an ally's is coming", () => {
  const s = game((x, east, west) => {
    Object.assign(west, { units: MANY, location: IH });
    Object.assign(east, { units: FEW, location: HC });
    Object.assign(x.provinces[IH], { food: 0, occupation: { realm: "west", since: 0, holdSince: null, starving: { lost: 0.95 }, stance: "blockade" } });
  });
  assert.ok(think(s, sieges).some((t) => t.type === "Sally" && /no help is coming/.test(t.why)));
  field(s, "east").move = { dest: IH, path: [], point: null, leg: { a: HC, b: IH, fromFrac: 0, toFrac: 1, startAt: 0, endAt: 7_200_000 }, scheduleId: null };
  assert.ok(!think(s, sieges).some((t) => /last blow/.test(t.why ?? "")));
});
