// Balance of power (M11, GDD §18 point 4, D-156). The strongest side, a realm alone or an alliance,
// is the "leader" once it holds leaderThresholdShare of all VP. Then every bot outside it would rather
// ally with the others (diplomat.js), comes to a war against it far sooner (diplomat.js), leaves the
// others in peace (general.js), and declares war on it if it borders it and those who would fight
// beside it are strong enough together. How much each of this moves a bot is its balanceOfPower.
// Who owns what, who is allied and who is at war are common knowledge; armies are guessed as always.
// A behaviour of bots/index.js.

import { alliesOf, atWar, relationStatus } from "../engine/diplomacy.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../engine/time.js";
import { vpShares } from "../engine/victory.js";
import { seasonThen } from "./campaign.js";
import { isMinor, neighbours, powerGuess, threatsTo } from "./intel.js";

/**
 * The side that is winning, unless it is the bot's own: its realms and its share of all VP.
 * @param {import("./index.js").Bot} bot
 * @returns {{realms: string[], share: number}|null}
 */
export function leaderAgainst({ rules, world, state, realmId }) {
  const shares = vpShares(world, state);
  let top = null;
  for (const r of world.realmIds) {
    if (isMinor(r) || state.realms[r].status !== "active") continue;
    const realms = [r, ...alliesOf(state, r)].sort();
    const share = realms.reduce((s, x) => s + shares[x], 0);
    if (!top || share > top.share) top = { realms, share };
  }
  return top && top.share >= rules.data.bots.global.leaderThresholdShare && !top.realms.includes(realmId) ? top : null;
}

/** "a and b, who hold 38% of all victory points" */
export const leaderText = (world, { realms, share }) => `${realms.map((r) => world.realms[r].name).join(" and ")}, who ${realms.length > 1 ? "together hold" : "holds"} ${Math.round(share * 100)}% of all victory points`;

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function coalition(bot) {
  const { rules, world, state, realmId, weights, allowed } = bot;
  const { war: W, balance: B } = rules.data.bots.global;
  if (state.time < W.fromDay * MS_PER_DAY || Math.floor(state.time / MS_PER_HOUR) % W.everyHours !== 0) return [];
  const leader = leaderAgainst(bot);
  if (!leader || state.realms[realmId].upkeepUnpaid || threatsTo(bot).some((t) => t.inside)) return [];
  if ([state.time, state.time + W.daysAhead * MS_PER_DAY].some((t) => W.notIn.includes(seasonThen(bot, t).season))) return [];
  const drive = Math.min(1, weights.aggression + B.war * weights.balanceOfPower);
  const majors = world.realmIds.filter((r) => !isMinor(r) && state.realms[r].status === "active");
  const wars = majors.filter((r) => atWar(state, realmId, r));
  // One war against the leader is enough of a front, and only so many wars at once.
  if (drive < W.minAggression || wars.some((r) => leader.realms.includes(r)) || wars.length >= W.maxWars + B.moreWars) return [];
  const beside = majors.filter((r) => r !== realmId && !leader.realms.includes(r) && (alliesOf(state, realmId).includes(r) || leader.realms.some((x) => atWar(state, r, x))));
  const strength = powerGuess(bot, realmId) + W.allyShare * beside.reduce((s, r) => s + powerGuess(bot, r), 0);
  const [target] = neighbours(bot).filter((r) => leader.realms.includes(r) && relationStatus(state, realmId, r) === "peace")
    .map((r) => ({ r, power: powerGuess(bot, r) + W.allyShare * alliesOf(state, r).reduce((s, x) => s + powerGuess(bot, x), 0) })).sort((a, b) => a.power - b.power || (a.r < b.r ? -1 : 1));
  if (!target || strength < (W.odds - W.oddsPerAggression * drive) * target.power || !allowed("DeclareWar", { realmId: target.r })) return [];
  return [{ type: "DeclareWar", payload: { realmId: target.r }, why: `War on ${world.realms[target.r].name} before it is too late: we must stop ${leaderText(world, leader)}` }];
}
