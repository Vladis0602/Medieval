// How large an army can be (D-269): at most `armies.maxCompanies` of units.json, its commander not counted. A
// damaged company takes up a whole place, since it can win its strength back. Merge refuses what doesn't fit;
// recruits, levies and engines that don't fit form an army of their own beside it. An army that is larger, from
// a game begun before the limit, keeps its companies but takes in no more. Garrisons have their own size (forts.js).

import { battleOf } from "./battles.js";
import { newArmy } from "./state.js";
import { settle } from "./veterans.js";

const EPS = 1e-6;
const whole = (n) => Math.ceil(n - EPS);

/** The most companies an army can have. @param {import("./rules.js").Rules} rules @returns {number} */
export const maxCompanies = (rules) => rules.data.units.armies.maxCompanies;

/** The places an army's companies take up: all of them at full strength. @param {{units?: Record<string, number>|null, lost?: Record<string, number>}} army */
export const companyPlaces = (army) => Object.entries(army.units ?? {}).reduce((s, [u, n]) => s + (n > 0 ? Math.max(whole(n), whole(n + (army.lost?.[u] ?? 0))) : 0), 0);

/** Two armies as one: units and what they can win back. */
export function joined(a, b) {
  const add = (x = {}, y = {}) => { const out = { ...x }; for (const [u, n] of Object.entries(y)) out[u] = (out[u] ?? 0) + n; return out; };
  return { units: add(a.units, b.units), lost: add(a.lost, b.lost) };
}

/** Can `more` (an army, or {units}) join this army? @returns {boolean} */
export const hasRoom = (rules, army, more) => companyPlaces(joined(army, more)) <= maxCompanies(rules);

/**
 * The army new companies join: the realm's first field army standing (not moving) in the province's city, not
 * fighting, and with room for all of them; else a new one. A company finished during a battle forms its own army,
 * which then joins the battle as a reinforcement (D-096).
 * @param {any} draft
 * @param {any} ctx
 * @param {string} owner
 * @param {string} pid
 * @param {Record<string, number>} units
 * @returns {any} the army, with the companies in it
 */
export function takeIn(draft, ctx, owner, pid, units) {
  let army = Object.values(draft.armies).find((a) => a.owner === owner && a.location === pid && a.role === "field" && !a.move && !a.road && !battleOf(draft, a.id) && hasRoom(ctx.rules, a, { units }));
  if (!army) {
    const id = ctx.nextId("army");
    army = draft.armies[id] = newArmy(id, owner, pid);
  }
  settle(army);
  for (const [u, n] of Object.entries(units)) army.units[u] = (army.units[u] ?? 0) + n;
  return army;
}
