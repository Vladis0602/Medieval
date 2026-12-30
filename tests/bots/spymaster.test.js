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

test("sabotage (D-307): stores where it besieges, land just conquered, else a fire; never in peace", () => {
  const s = start(3000), pid = world.provinceIds.find((id) => s.provinces[id].owner === "england" && s.provinces[id].fortLevel > 0 && world.provinces[id].neighbors.some((n) => s.provinces[n.id].owner === "france"))
    ?? world.provinceIds.find((id) => s.provinces[id].owner === "england" && world.provinces[id].neighbors.some((n) => s.provinces[n.id].owner === "france"));
  assert.ok(pid);
  s.relations["england|france"] = { status: "war", since: 0, attacker: "france" };
  // Scouts are at every border, so that none has to go.
  const all = world.provinceIds.filter((id) => s.provinces[id].owner === "england");
  s.espionage.france = { missions: {}, away: [], reveals: all.map((target) => ({ mission: "scout", target, until: 1e12 })), reports: {}, tried: {}, guards: [] };
  for (const [id, a] of Object.entries(s.armies)) if (a.role === "field") delete s.armies[id];
  const sent = (x) => day(x, "p_france").filter((t) => t.type === "SendAgent").map((t) => t.payload);
  const P = (x) => x.provinces[pid];
  for (const id of all) s.provinces[id].buildings = {};
  assert.deepEqual(sent(s), []);
  P(s).buildings = { farmland: 1 };
  assert.deepEqual(sent(s)[0], { mission: "arson", target: pid, building: "farmland" });
  const sore = structuredClone(s);
  Object.assign(P(sore), { morale: 30, conquest: { since: 0, until: 1e12, moraleAdd: -30 } });
  assert.deepEqual(sent(sore)[0], { mission: "unrest", target: pid });
  const siege = structuredClone(sore);
  Object.assign(P(siege), { fortLevel: 2, food: 4, occupation: { realm: "france", since: 0, realms: ["france"], phase: "besieging" } });
  assert.deepEqual(sent(siege)[0], { mission: "spoil", target: pid });
  s.relations = {};
  assert.deepEqual(sent(s), []);
});
