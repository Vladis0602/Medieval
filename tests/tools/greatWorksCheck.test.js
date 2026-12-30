// Comparing the kinds of Great Works (D-310): the kinds are dealt evenly, and each realm is held against itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../../engine/index.js";
import { loadWorld } from "../../host/loadGame.js";
import { dealWorks, withDummy, worksByKind, worksReport } from "../../tools/greatWorksCheck.js";

const loaded = await loadWorld("europe_full", "1200"), { world } = loaded, rules = withDummy(loaded.rules);
const kinds = (w) => Object.values(w.realms).filter((r) => !r.minor).map((r) => r.greatWork?.kind ?? "none");

test("ten hands, each dealt to three of thirty realms, anew for every match", () => {
  const dealt = kinds(dealWorks(rules, world, 1)), n = {};
  for (const k of dealt) n[k] = (n[k] ?? 0) + 1;
  assert.deepEqual([Object.keys(n).length, new Set(Object.values(n))], [10, new Set([3])]);
  assert.deepEqual(kinds(dealWorks(rules, world, 1)), dealt, "the same seed deals the same");
  assert.notDeepEqual(kinds(dealWorks(rules, world, 2)), dealt);
  assert.equal(world.realms.france.greatWork.kind, "cathedral", "the world itself is untouched");
});

test("a match can be played with the dealt works", () => {
  const engine = createEngine(rules, { world: dealWorks(rules, world, 3) });
  assert.ok(engine.advanceTo(engine.createGame({ gameSeed: 3, players: [] }), 3_600_000).time);
});

test("a realm is compared with itself, so a strong realm doesn't make its kind look strong", () => {
  const game = (big, small, vp) => ({ winners: ["big"], realms: { big: { vp: 40 + vp, provinces: 9 }, small: { vp: 4, provinces: 3 } }, greatWorks: { big: { kind: big, days: [5, 9, 14] }, small: { kind: small, days: [6] } } });
  const table = Object.fromEntries(worksByKind([game("palace", "none", 2), game("none", "palace", 0)]).map((k) => [k.kind, k]));
  assert.deepEqual([table.palace.vp, table.none.vp], [0.5, -0.5]);
  assert.deepEqual([table.palace.finished, table.palace.day], [0.5, 14]);
  assert.match(worksReport([game("palace", "none", 2)]), /palace/);
});
