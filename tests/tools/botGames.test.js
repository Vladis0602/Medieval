// A whole year with every realm a bot (M11 "done when"), and the report made of such games (D-160).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadWorld } from "../../host/loadGame.js";
import { readJson } from "../../host/loadRules.js";
import { botGamesReport, checkBotGames, playBotGame } from "../../tools/botGames.js";

const { rules, world } = await loadWorld("europe", "1200");
const targets = await readJson(new URL("../../engine/data/balance_targets.json", import.meta.url));

test("Europe 1200: nine bots play a whole year without a refused order, and somebody wins", () => {
  const g = playBotGame(rules, world, 1, undefined, 1);
  assert.ok(g.winners.length >= 1 && g.winners.every((r) => Object.hasOwn(g.realms, r)));
  assert.equal(Object.keys(g.realms).length, 9);
  assert.deepEqual(g.refused, {});
  assert.ok(g.captures > 5 && g.battles > 5 && g.trades > 0, "they fight and trade");
  assert.equal(Object.values(g.state.players).every((p) => p.kind === "bot"), true);
  // The state stays plain, sound data to the end.
  assert.deepEqual(JSON.parse(JSON.stringify(g.state)), g.state);
  for (const r of Object.values(g.state.realms)) for (const [k, v] of Object.entries(r.resources)) assert.ok(Number.isFinite(v) && v >= 0, `${r.id} ${k} ${v}`);
  for (const a of Object.values(g.state.armies)) for (const [u, n] of Object.entries(a.units)) assert.ok(n > 0, `${a.id} ${u} ${n}`);
  assert.equal(g.state.time, g.state.result.at, "the match stands still");
});

/** A game of two realms, a and b, as the report gets it. */
const game = (seed, winners, extra = {}) => ({
  seed, reason: "yearEnd", day: 28, winners, solo: winners.length === 1, alliances: [], leaders: {}, final: { realms: winners, share: 0.4 }, refused: {},
  captures: 1, betweenRealms: 0, wars: 0, peace: 0, battles: 0, trades: 0, revolts: 0, eliminated: [], owners: `x${seed}`,
  realms: Object.fromEntries(["france", "hre"].map((r) => [r, { vpStart: 1, vp: 1, provinces: 1, slotsUsed: 0.7, stocks: { gold: 1, grain: 1, timber: 1, iron: 1, horses: 1 } }])), ...extra,
});

test("the targets: fair share, who never wins, solo wins, refused orders", () => {
  const of = (games) => Object.fromEntries(checkBotGames(games, targets).map((c) => [c.type, c]));
  const even = of([game(1, ["france"]), game(2, ["hre"])]);
  assert.deepEqual([even.max_fair_share.value, even.never_win.value, even.solo_wins.value], [1, 0, 100]);
  assert.deepEqual([even.max_fair_share.ok, even.never_win.ok, even.solo_wins.ok, even.slots_used.ok], [true, true, false, true]);
  const lop = of([game(1, ["france"]), game(2, ["france"], { refused: { "Build: no": 3 } })]);
  assert.deepEqual([lop.max_fair_share.value, lop.never_win.value, lop.never_win.note, lop.refused_orders.value], [2, 1, "hre", 3]);
  assert.equal(of([game(1, ["france", "hre"])]).max_fair_share.value, 1);
});

test("the report names winners, realms and targets", () => {
  const text = botGamesReport([game(1, ["france"]), game(2, ["france", "hre"])], targets, world);
  for (const s of ["2 matches, seeds 1–2", "Kingdom of France", "alone", "Different maps at the end: 2", "❌"]) assert.ok(text.includes(s), s);
});
