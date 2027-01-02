// Checks the stops of a march or a crossing (D-275, D-299), for the orders that carry some.

import { isSea, roadBetween } from "../coasts.js";
import { canEnter } from "../movement.js";
import { stopProvinces } from "../stops.js";
import { reject } from "./validate.js";

/** Most stops a player can set on the way (D-275): it only keeps orders short. */
export const VIA_FIELD = { type: "stops", maxItems: 20, optional: true };

/** Why an army of this realm can't go through that province, or null. */
export function closedTo(state, ctx, realm, pid) {
  const name = (id) => ctx.world.provinces[id]?.name ?? id;
  if (!Object.hasOwn(state.provinces, pid)) return reject("UnknownProvince", `Unknown province "${pid}"`);
  if (canEnter(state, realm, pid)) return null;
  const { owner } = state.provinces[pid];
  return reject("CannotEnter", `You are at peace with ${ctx.world.realms[owner]?.name ?? owner}: your armies can't enter ${name(pid)}`);
}

/** What is wrong with the first bad stop, or null. */
export function checkStops(state, ctx, realm, via = []) {
  for (const stop of via) {
    if (typeof stop !== "string" && (isSea(ctx.world, stop.a) || isSea(ctx.world, stop.b))) return reject("NoRoad", "A coast road leads only to the shore: a way can't go on from there");
    for (const pid of stopProvinces(stop)) {
      const problem = closedTo(state, ctx, realm, pid);
      if (problem) return problem;
    }
    if (typeof stop !== "string" && !roadBetween(ctx.world, stop.a, stop.b)) return reject("NoRoad", "There is no such road");
  }
  return null;
}
