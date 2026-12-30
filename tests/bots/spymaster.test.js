// Agents of the bots (D-306): only in war, only with gold to spare, and orders the engine accepts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../../engine/index.js";
import { createBots } from "../../bots/index.js";
import { spymaster } from "../../bots/spymaster.js";
import { rules } from "../helpers.js";
import { loadWorld } from "../../host/loadGame.js";

const { world } = await loadWorld("europe_full", "1200");
const engine = createEngine(rules, { world });
const bots = createBots(engine, { behaviours: [spymaster] });
const start = (gold) => {
  const majors = world.realmIds.filter((r) => !world.realms[r].minor);
  const s = structuredClone(engine.createGame({ gameSeed: 3, players: majors.map((r) => ({ id: `p_${r}`, realmId: r, kind: "bot" })) }));
  for (const r of majors) s.realms[r].resources.gold = gold;
  return s;
};
/** A day of thoughts of a realm. */
const day = (s, id) => Array.from({ length: 24 }, (_, h) => bots.think({ ...s, time: s.time + h * 3_600_000 }, id)).flat();

test("in peace no agent leaves a court; in war the enemy's border is scouted and the capital watched", () => {
  const s = start(3000);
  assert.deepEqual(day(s, "p_france"), []);
  s.relations["england|france"] = { status: "war", since: 0, attacker: "france" };
  const sent = day(s, "p_france");
  assert.ok(sent.some((t) => t.type === "SetCounterSpies" && t.payload.provinceId === s.realms.france.capital));
  const agent = sent.filter((t) => t.type === "SendAgent");
  assert.ok(agent.length <= 1);
  for (const t of sent) assert.equal(engine.checkOrder(s, { orderId: "x", playerId: "p_france", issuedAt: s.time, type: t.type, payload: t.payload }, s.time), null);
  const poor = start(rules.data.bots.global.spymaster.keepGold);
  poor.relations = s.relations;
  assert.ok(!day(poor, "p_france").some((t) => t.type === "SendAgent"), "the reserve stays");
});

test("when peace comes the counter-spies go", () => {
  const s = start(3000), { capital } = s.realms.france;
  s.espionage.france = { missions: {}, away: [], reveals: [], reports: {}, tried: {}, guards: [capital] };
  assert.deepEqual(day(s, "p_france").map((t) => [t.type, t.payload.on]), [["SetCounterSpies", false]]);
});
