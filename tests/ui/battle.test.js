// Battles on screen (M5, D-096): damaged companies, battle markers, fighting and retreating
// armies, and the battle section of the province panel and tooltip. Pure functions; no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { armyMarkers, battleMarkers, companies, countText, strength, wholeCompanies } from "../../ui/map/armies.js";
import { battleInfo } from "../../ui/panels/battle.js";
import { provinceInfo, provincePanelHtml, provinceTooltipHtml } from "../../ui/panels/provinceInfo.js";
import { armyInfo, armyBarHtml } from "../../ui/panels/army.js";
import { noNewGarrisons as rules, FIXTURE_MAPS, order } from "../helpers.js";

const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, files.map, files.scenario);
const engine = createEngine(rules, { world });
const WM = "prov_westmarch", GW = "prov_greenwood";
const seats = Object.fromEntries(files.map.provinces.map((p, i) => [p.id, [i * 100, i * 10]]));
const PLAYERS = [{ id: "player_1", realmId: "west" }, { id: "player_2", realmId: "east" }];

/** West's army_1 has marched into Greenwood, where east's army_2 stands: a battle is on. */
function battleState() {
  let s = structuredClone(engine.createGame({ gameSeed: 7, players: PLAYERS }));
  s.armies.army_2.location = GW;
  for (const id of ["army_4", "army_5", "army_6"]) delete s.armies[id]; // realms' free garrisons (D-097)
  const r = engine.applyOrder(s, order("player_1", "Move", { armyId: "army_1", provinceId: GW }), 0);
  assert.ok(r.ok, r.reason);
  s = r.state;
  return engine.advanceTo(s, s.armies.army_1.move.leg.endAt);
}

test("damaged companies still count as companies; strength shows what is left", () => {
  assert.equal(wholeCompanies(2), 2);
  assert.equal(wholeCompanies(1.28), 2);
  assert.equal(wholeCompanies(2.0000001), 2, "float noise is not a company");
  assert.equal(countText(3), "×3");
  assert.equal(countText(1.28), "×2 (64%)");
  const army = { units: { levy_spearmen: 1.5, knights: 1 } };
  assert.equal(companies(army), 3);
  assert.equal(strength(army), 2.5 / 3);
});

test("a battle gets a marker over its province; its armies are drawn as fighting", () => {
  let s = battleState();
  assert.deepEqual(battleMarkers(seats, s), [{ id: "battle_1", provinceId: GW, road: false, x: seats[GW][0], y: seats[GW][1] }]);
  const ms = armyMarkers(seats, s, s.time);
  assert.deepEqual(ms.filter((m) => m.fighting).map((m) => m.id), ["army_1", "army_2"]);
  // After the battle: no marker; the loser is drawn as retreating.
  while (s.battles.battle_1) s = engine.advanceTo(s, s.time + 3_600_000);
  assert.deepEqual(battleMarkers(seats, s), []);
  const after = armyMarkers(seats, s, s.time);
  assert.deepEqual(after.filter((m) => m.retreating).map((m) => m.id), ["army_2"]);
  assert.ok(after.every((m) => !m.fighting));
});

test("the panel and tooltip show the battle: sides, strength, round", () => {
  let s = battleState();
  let b = battleInfo(GW, { world, rules, view: s });
  assert.equal(b.round, 0);
  assert.deepEqual(b.sides.map((x) => [x.role, x.realm, x.armies, x.strength, x.breaksAt]),
    [["Attacker", "west", 1, 1, 0.3], ["Defender", "east", 1, 1, 0.3]]);
  assert.equal(b.nextRoundAt, s.time + rules.time.combatRoundMs);
  assert.equal(battleInfo(WM, { world, rules, view: s }), null);
  s = engine.advanceTo(s, s.time + rules.time.combatRoundMs);
  b = battleInfo(GW, { world, rules, view: s });
  assert.equal(b.round, 1);
  const r1 = s.battles.battle_1.combat.rounds[0].hpShare;
  assert.ok(Math.abs(b.sides[0].strength - r1.a) < 1e-12 && Math.abs(b.sides[1].strength - r1.b) < 1e-12);
  const info = provinceInfo(GW, { world, rules, view: s });
  const html = provincePanelHtml(info);
  assert.match(html, /#icon-swords"\/><\/svg> Battle/);
  assert.match(html, /Round 1 fought/);
  assert.match(html, /Kingdom of the West.*\(attacker\)/s);
  assert.match(provinceTooltipHtml(info), /#icon-swords"\/><\/svg> Battle: Kingdom of the West vs Duchy of the East/);
  assert.doesNotMatch(provincePanelHtml(provinceInfo(WM, { world, rules, view: s })), /#icon-swords"\/><\/svg> Battle/);
});

test("the army bar says the army is fighting, and Move is refused with a reason", () => {
  const s = battleState();
  const a = armyInfo("army_1", WM, { world, engine, state: s, playerId: "player_1" });
  assert.equal(a.fighting, true);
  assert.equal(a.status, "Fighting a battle in Greenwood");
  assert.match(a.order.blocked, /fighting a battle/);
  const html = armyBarHtml(a);
  const card = armyBarHtml(a, { mode: "move" });
  assert.match(html, /#icon-swords"\/><\/svg> Fighting a battle in Greenwood/);
  assert.match(card, /data-move="Move"[^>]* disabled/);
  assert.match(html, /data-command="halt" aria-disabled="true"/);
  assert.equal(a.blocked.split, "It is fighting a battle");
});

test("Move says why it can't be used while the army is fighting", () => {
  const s = battleState();
  const a = armyInfo("army_1", null, { world, engine, state: s, playerId: "player_1" });
  assert.match(armyBarHtml(a), /data-command="move" aria-disabled="true"[^>]*data-hint="It is fighting a battle"/);
});
