// The arrows to the province, army or fleet before and after (D-312).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../../engine/index.js";
import { loadWorld } from "../../host/loadGame.js";
import { outlinerInfo } from "../../ui/panels/outliner.js";
import { ownArmies, ownProvinces, stepperHtml, stepsOf } from "../../ui/parts/stepper.js";

const { world, rules } = await loadWorld("europe_full", "1200");
const engine = createEngine(rules, { world });
const state = engine.visibleState(engine.createGame({ gameSeed: 1, players: [{ id: "p", realmId: "france" }, { id: "q", realmId: "england" }] }), "p");
const ctx = { world, engine, state, playerId: "p" };
/** Everything met by pressing "next" from `first` until it comes round. */
const round = (kind, first) => { const seen = []; for (let id = first; !seen.includes(id); id = stepsOf(kind, id, ctx).next) seen.push(id); return seen; };

test("the arrows go round everything of the player's, in the order of the list", () => {
  const o = outlinerInfo(ctx), provinces = o.provinces.map((p) => p.id), armies = o.armies.map((a) => a.id);
  assert.equal(provinces[0], state.realms.france.capital);
  assert.deepEqual(round("province", provinces[0]), provinces);
  assert.deepEqual(ownProvinces(ctx, "france"), provinces);
  assert.deepEqual(ownArmies(state, "france").map((a) => a.id), armies);
  if (armies.length > 1) assert.deepEqual(round("army", armies[0]), armies);
  for (const id of provinces) assert.equal(stepsOf("province", stepsOf("province", id, ctx).next, ctx).prev, id);
});

test("an army at sea is among them", () => {
  const s = structuredClone(state), a = ownArmies(s, "france")[0];
  delete s.armies[a.id];
  s.voyages[a.id] = { army: a };
  assert.ok(ownArmies(s, "france").some((x) => x.id === a.id));
});

test("no arrows on what isn't the player's, or with nothing to go to", () => {
  const theirs = world.provinceIds.find((pid) => state.provinces[pid].owner === "england");
  assert.equal(stepsOf("province", theirs, ctx), null);
  assert.equal(stepsOf("fleet", "fleet_none", ctx), null);
  assert.equal(stepperHtml(null, ctx), "");
  const s = structuredClone(state);
  for (const p of Object.values(s.provinces)) if (p.owner === "france" && p.id !== s.realms.france.capital) p.owner = "england";
  assert.equal(stepsOf("province", s.realms.france.capital, { ...ctx, state: s }), null);
});

test("the buttons say where they lead", () => {
  const { capital } = state.realms.france, steps = stepsOf("province", capital, ctx), html = stepperHtml(steps, ctx);
  assert.ok(html.includes(`data-step="province:${steps.next}" aria-label="Next province: ${world.provinces[steps.next].name}"`), html);
  assert.equal(html.match(/data-step=/g).length, 2);
});
