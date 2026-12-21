// Putting an army on the road (M5, D-093, D-096): the step-by-step march shared by the Move and
// Redirect orders (engine/orders/movement.js) and by retreats after a battle
// (engine/orders/battles.js). Each step's time is fixed when the army starts it, from the season
// and roads at that moment; the scheduled ArmyArrived ends the step.

import { armyLinkHours } from "../movement.js";
import { seasonAt } from "../economy.js";
import { MS_PER_HOUR } from "../time.js";

/** Give an army its current leg and schedule the leg's end. */
export function setLeg(draft, ctx, army, leg) {
  army.move.leg = leg;
  army.move.scheduleId = ctx.schedule(leg.endAt, "ArmyArrived", { armyId: army.id });
}

/** Put the army on the link a → b (a full step, timed now) and schedule its arrival. */
export function startStep(draft, ctx, army, a, b) {
  const season = seasonAt(ctx.rules.terrain, draft.time, ctx.world.scenario.startSeason);
  const hours = armyLinkHours(ctx.rules, ctx.world, draft, army, a, b, season);
  setLeg(draft, ctx, army, { a, b, fromFrac: 0, toFrac: 1, startAt: draft.time, endAt: Math.ceil(draft.time + hours * MS_PER_HOUR) });
}

/**
 * Start a standing army on a route: `path` begins with the province it stands in.
 * @param {any} draft
 * @param {any} ctx
 * @param {any} army
 * @param {string[]} path   at least two provinces
 * @param {object} [extra]  more fields for army.move (e.g. {retreat: true})
 */
export function marchAlong(draft, ctx, army, path, extra = {}) {
  army.move = { dest: path[path.length - 1], path: path.slice(2), leg: null, scheduleId: null, ...extra };
  startStep(draft, ctx, army, path[0], path[1]);
}
