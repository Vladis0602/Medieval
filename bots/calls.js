// Would a realm answer a call to arms (D-154), and what decides it? Out of honour and trust, less with wars of its
// own, and far sooner against a side that is winning (coalition.js). The bot decides by it (diplomat.js), and the
// player is told beforehand by the same rule what to expect of an ally, from his own view alone (D-337).
// Pure. Numbers: bot_personalities.json `calls`.

import { alliesOf, relationStatus, warsOf } from "../engine/diplomacy.js";
import { affinity, trustToward } from "../engine/trust.js";
import { withDrive } from "./ambition.js";
import { leaderAgainst } from "./coalition.js";
import { neighbours, powerGuess, threatsTo } from "./intel.js";
import { personalityOf } from "./personality.js";

/** @typedef {"leader"|"word"|"gain"|"ownWar"|"distrust"|"odds"|"blood"|"notOurs"} CallReason */

/**
 * How much a realm wants to join a war, against what it takes, and what speaks for it or stands in the way most.
 * @param {{rules: any, world: any, state: any, realmId: string, weights: Record<string, number>}} bot
 * @param {{from: string, enemy: string, defensive: boolean}} call
 * @param {number} [joined]  wars it joins at this moment beside those it has
 * @returns {{over: number, joins: boolean, reason: CallReason}}  over: by how much its will is above what it takes
 */
export function callWill(bot, call, joined = 0) {
  const { rules, world, state, realmId, weights } = bot;
  const C = rules.data.bots.global.calls, { start } = rules.data.diplomacy.trust;
  const trust = (trustToward(rules, world, state, call.from, realmId) - start) / start;
  const wars = warsOf(state, realmId).length + joined;
  const friends = [realmId, call.from].reduce((s, r) => s + powerGuess(bot, r), 0);
  const odds = friends / Math.max(1, powerGuess(bot, call.enemy));
  const stop = leaderAgainst(bot)?.realms.includes(call.enemy) ?? false;
  const will = (call.defensive ? weights.honor : weights.aggression * C.attackShare) + C.trust * trust - C.affinity * affinity(world, realmId, call.enemy)
    + (stop ? rules.data.bots.global.balance.calls * weights.balanceOfPower : 0)
    + (neighbours(bot).includes(call.enemy) && !call.defensive ? C.reach : 0)
    - C.perWar * wars - (threatsTo(bot).some((t) => t.inside) ? C.invaded : 0) - (state.realms[realmId].upkeepUnpaid ? C.broke : 0) - (odds < 1 ? C.odds * (1 - odds) : 0);
  const joins = will >= C.join;
  const reason = joins ? (stop ? "leader" : call.defensive ? "word" : "gain") : wars ? "ownWar" : trust < 0 ? "distrust" : odds < 1 ? "odds" : call.defensive ? "blood" : "notOurs";
  return { over: will - C.join, joins, reason };
}

/**
 * What a player may expect if he calls an ally into a war of his: by the ally's own rule, from what the player sees.
 * @param {{rules: any, world: any, state: any, realmId: string}} ctx  state: the player's view
 * @returns {{chance: "likely"|"unsure"|"unlikely", reason: CallReason}|null}  null for an ally no bot runs
 */
function callForecast({ rules, world, state, realmId }, ally, enemy) {
  const player = Object.values(state.players).find((p) => p.realmId === ally);
  if (player?.kind !== "bot") return null;
  const bot = { rules, world, state, realmId: ally };
  const { over, reason } = callWill({ ...bot, weights: withDrive(bot, personalityOf(rules, world, ally).weights) }, { from: realmId, enemy, defensive: false });
  return { chance: Math.abs(over) < rules.data.bots.global.calls.unsure ? "unsure" : over > 0 ? "likely" : "unlikely", reason };
}

/** What to expect of every ally in every war of the player's that it isn't in. @returns {Record<string, {chance: string, reason: CallReason}>}  by "ally|enemy" */
export function callForecasts(ctx) {
  const { state, realmId } = ctx, out = {};
  for (const enemy of warsOf(state, realmId)) for (const ally of alliesOf(state, realmId)) {
    const f = relationStatus(state, ally, enemy) === "peace" ? callForecast(ctx, ally, enemy) : null;
    if (f) out[`${ally}|${enemy}`] = f;
  }
  return out;
}
