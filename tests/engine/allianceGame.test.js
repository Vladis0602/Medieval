// The whole of M10 in one game on Europe 1200, with orders only (docs/MILESTONES.md, "Done when"):
// ally with two realms, trade gold for iron overland, see the contract wait while an enemy holds a
// province on the route, and win the year as an alliance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, days, hours, realmVp } from "../../engine/index.js";
import { loadWorld } from "../../host/loadGame.js";
import { order } from "../helpers.js";

const { rules, world } = await loadWorld("europe", "1200");
const engine = createEngine(rules, { world });
const of = (s, type) => s.events.filter((e) => e.type === type).map((e) => e.payload);

test("ally with two realms, trade, lose the route and get it back, and win the year together", () => {
  let s = engine.createGame({ gameSeed: 11, players: ["france", "hre", "hungary"].map((r) => ({ id: `p_${r}`, realmId: r })) });
  const send = (realm, type, payload) => { const r = engine.applyOrder(s, order(`p_${realm}`, type, payload, s.time), s.time); assert.ok(r.ok, `${type}: ${r.reason}`); s = r.state; };
  const offered = (kind) => ({ proposalId: Object.values(s.proposals).find((o) => o.kind === kind).id });

  assert.equal(engine.applyOrder(s, order("p_france", "ProposeTrade", { realmId: "hre", give: { gold: 5 } }), s.time).code, "NotAllied");
  send("france", "ProposeAlliance", { realmId: "hre" });
  send("hre", "AcceptAlliance", offered("alliance"));
  send("hungary", "ProposeAlliance", { realmId: "france" });
  send("france", "AcceptAlliance", offered("alliance"));
  assert.deepEqual(Object.keys(Object.values(s.alliances)[0].members).sort(), ["france", "hre", "hungary"]);

  send("france", "ProposeTrade", { realmId: "hre", give: { gold: 5 }, get: { iron: 1 }, days: 10 });
  send("hre", "AcceptTrade", offered("trade"));
  const contract = () => Object.values(s.trades)[0];
  assert.deepEqual(contract().route.sea, [], "by land");
  const link = contract().route.path[1];
  s = engine.advanceTo(s, days(2));
  const { left } = contract();

  // The enemy takes a province on the way (and one more, if there is another way round).
  const owners = {};
  const lose = (pid) => { s = structuredClone(s); owners[pid] = s.provinces[pid].owner; s.provinces[pid].owner = "welf"; };
  lose(link);
  s = engine.advanceTo(s, s.time + hours(2));
  while (contract().route) { lose(contract().route.path[1]); s = engine.advanceTo(s, s.time + hours(2)); }
  assert.equal(of(s, "TradeSuspended").length, 1);
  s = engine.advanceTo(s, s.time + days(1));
  assert.ok(contract().left >= left - 1, "nothing leaves while it waits");
  s = structuredClone(s);
  for (const [pid, owner] of Object.entries(owners)) s.provinces[pid].owner = owner;
  s = engine.advanceTo(s, s.time + hours(2));
  assert.equal(of(s, "TradeResumed").length, 1);

  s = engine.advanceTo(s, days(28 * world.scenario.victory.matchYears) + hours(1));
  assert.deepEqual(of(s, "TradeEnded").map((e) => e.reason), ["completed"]);
  assert.equal(s.result?.reason, "yearEnd", JSON.stringify([s.result, realmVp(world, s)]));
  assert.deepEqual([...s.result.winners].sort(), ["france", "hre", "hungary"]);
  assert.ok(s.result.allianceId);
});
