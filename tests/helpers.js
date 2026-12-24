// Shared test setup: real rules from /engine/data and an engine with the M1 fixture handlers.
import { loadRules } from "../host/loadRules.js";
import { createEngine } from "../engine/index.js";
import { testOrders, testScheduled, testTickSystems, testSetup } from "./fixtures/testOrders.js";

export const rules = await loadRules();

/** Engine with the fixture orders, scheduled events and tick system. */
export function testEngine() {
  return createEngine(rules, { orders: testOrders, scheduled: testScheduled, tickSystems: testTickSystems });
}

export { testSetup };

let n = 0;
/** Order envelope with a unique id. */
export function order(playerId, type, payload = {}, issuedAt = 0) {
  n += 1;
  return { orderId: `t_${n}`, playerId, issuedAt, type, payload };
}

/** The rules without chance in how rulers get on (D-161), for tests of what else moves a bot's choice of allies. */
export const evenRules = { ...rules, data: { ...rules.data, bots: { ...rules.data.bots, global: { ...rules.data.bots.global, alliance: { ...rules.data.bots.global.alliance, rapport: 0 } } } } };

/** The rules without new garrisons (D-180), for tests that take the garrisons away to watch field armies alone. */
export const noNewGarrisons = { ...rules, buildings: { ...rules.buildings, fortifications: { ...rules.buildings.fortifications, newGarrisonAfterHours: 1e6 } } };

/** Folder of the test maps (the 5-province "tiny" map lives here). */
export const FIXTURE_MAPS = new URL("./fixtures/maps/", import.meta.url);

/** Make realms allies in a (writable) state, without the orders that lead there. */
export function ally(state, ...realmIds) {
  state.alliances.alliance_test = { id: "alliance_test", foundedAt: state.time, members: Object.fromEntries(realmIds.map((r) => [r, { since: state.time, leavesAt: null, scheduleId: null, expelVotes: {} }])) };
}
