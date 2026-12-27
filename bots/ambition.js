// The drive to win (GDD §18, D-235). A bot knows that the match ends and that the side with the most
// victory points wins it. As the end comes nearer it grows bolder: the further its side is behind the
// strongest one, and once no independent land is left next to it, the more. The drive raises its
// aggression, so everything that reads that weight follows: the size of its army, declaring war,
// answering calls to attack, the odds it accepts and how soon it wants peace. A leader keeps a part of it: standing still is
// how a lead is lost. The steward of a player's realm has none: he keeps to the nature he was chosen for.
// Who owns what and who is allied is common knowledge.

import { alliesOf } from "../engine/diplomacy.js";
import { matchEnd, vpShares } from "../engine/victory.js";
import { borderOf, isMinor } from "./intel.js";

/** The realms of a side and its share of all VP: a realm and its allies. */
export function sideOf(world, state, realmId, shares = vpShares(world, state)) {
  const realms = [realmId, ...alliesOf(state, realmId)];
  return { realms, share: realms.reduce((s, r) => s + shares[r], 0) };
}

/** How far a side is behind the strongest one: 0 if it leads, near 1 if it has almost nothing. */
export function behind(world, state, realmId) {
  const shares = vpShares(world, state);
  const top = Math.max(...world.realmIds.filter((r) => !isMinor(r) && state.realms[r].status === "active").map((r) => sideOf(world, state, r, shares).share));
  return top > 0 ? 1 - sideOf(world, state, realmId, shares).share / top : 0;
}

/**
 * The drive, 0 to 1.
 * @param {{rules: any, world: any, state: any, realmId: string}} bot
 */
export function driveToWin(bot) {
  const { rules, world, state, realmId } = bot;
  const A = rules.data.bots.global.ambition;
  const gone = state.time / matchEnd(rules, world);
  const late = Math.min(1, Math.max(0, (gone - A.from) / (A.full - A.from)));
  if (!late) return 0;
  const landLeft = borderOf(bot).some((pid) => isMinor(state.provinces[pid].owner));
  return Math.min(1, late * (A.base + A.behind * behind(world, state, realmId) + (landLeft ? 0 : A.noLand)));
}

/** The weights of a personality with the drive in them: it closes that share of the gap to full aggression, so the bold stay the boldest. */
export function withDrive(bot, weights) {
  return { ...weights, aggression: weights.aggression + (1 - weights.aggression) * driveToWin(bot) };
}
