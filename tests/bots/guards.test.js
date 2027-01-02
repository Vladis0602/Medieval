// Bots leave companies in conquered land until it is calm (GDD §6, D-289).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, days, revoltRisk } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { general } from "../../bots/general.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, order, FIXTURE_MAPS } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const engine = createEngine(rules, { world: buildWorld(rules, files.map, files.scenario) });
const { guardCompanies, belowMorale } = rules.data.economy.morale.revolt;
const G = "prov_greenwood";

/** East, a bot, has just taken Greenwood from west; its army of these units stands there. */
function game(units, change = () => {}) {
  const s = structuredClone(engine.createGame({ gameSeed: 7, players: [{ id: "p", realmId: "west" }] }));
  const army = Object.values(s.armies).find((a) => a.owner === "east" && a.role === "field");
  Object.assign(army, { units, location: G });
  s.armies = { [army.id]: army };
  Object.assign(s.provinces[G], { owner: "east", morale: belowMorale - 5, conquest: { moraleAdd: -30, since: s.time, until: s.time + days(7) } });
  change(s, army);
  return { s, army };
}
const think = (s) => createBots(engine, { behaviours: [general] }).think(s, "bot_east");
const of = (thoughts, type) => thoughts.filter((t) => t.type === type);

test("a big army leaves just enough companies behind, the cheapest, and that rules a revolt out", () => {
  const { s, army } = game({ men_at_arms: 8, levy_spearmen: 4 });
  const split = of(think(s), "Split")[0];
  assert.deepEqual(split.payload, { armyId: army.id, units: { levy_spearmen: guardCompanies } });
  assert.match(split.why, /keep guard in Greenwood/);
  const r = engine.applyOrder(s, order("bot_east", "Split", split.payload, s.time), s.time);
  assert.ok(r.ok, r.reason);
  const after = structuredClone(r.state);
  const guard = Object.values(after.armies).find((a) => a.units.levy_spearmen === guardCompanies);
  after.armies = { [guard.id]: guard };
  assert.equal(revoltRisk(rules, after, G), null);
});

test("the guards stay and don't join the others again; a small army stays as a whole", () => {
  const { s } = game({ levy_spearmen: guardCompanies });
  assert.deepEqual(think(s), []);
  const two = game({ levy_spearmen: guardCompanies }, (x, a) => { x.armies.army_90 = { ...structuredClone(a), id: "army_90", units: { men_at_arms: 6 } }; });
  assert.ok(!of(think(two.s), "Merge").some((t) => JSON.stringify(t.payload).includes(two.army.id)));
});

test("nobody is left behind in calm land, or once the penalty is gone", () => {
  for (const calm of [(s) => { s.provinces[G].conquest = null; }, (s) => { Object.assign(s.provinces[G], { morale: 80, conquest: { moraleAdd: -1, since: s.time, until: s.time + days(1) } }); }]) {
    assert.ok(!of(think(game({ men_at_arms: 8, levy_spearmen: 4 }, calm).s), "Split").some((t) => /guard/.test(t.why)));
  }
});
