// Making peace (M11, GDD §18, D-159). For each war with another major realm the bot weighs how much it
// wants out of it: land lost to the enemy's side (land won counts against peace), the odds, enemies in
// its land, empty coffers, other wars, and days without anything won or lost. An aggressive realm
// fights on longer, and nobody likes to let go of a castle it besieges or of a side that is winning.
// Once a day it offers peace in the war it wants out of most; offers are answered by the same score.
// Each refusal doubles the wait until it asks the same realm again, until land changes hands between the sides (D-337).
//   Allies: if an ally of either side fights in this war too, the offer is for both alliances, so
//   nobody makes a separate peace. An offer to us alone while an ally fights on is a matter of honour.
// A behaviour of bots/index.js.

import { alliesOf, atWar, pairKey, relationStatus, warsOf } from "../engine/diplomacy.js";
import { MS_PER_DAY } from "../engine/time.js";
import { leaderAgainst } from "./coalition.js";
import { itsHour, lastRefusal, powerGuess, threatsTo } from "./intel.js";

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** Everyone who fights in this war on our side and on the enemy's: allies who are at war with the other side. */
function sidesOf({ state, realmId }, enemy) {
  const [us, them] = [[realmId, ...alliesOf(state, realmId)], [enemy, ...alliesOf(state, enemy)]];
  const fights = (r, others) => others.some((x) => atWar(state, r, x));
  return { us: us.filter((r) => r === realmId || fights(r, them)), them: them.filter((r) => r === enemy || fights(r, us)) };
}

/** Every province the two sides took from each other since this war began: that is common knowledge. */
function takenIn({ state, realmId }, enemy, { us, them }) {
  const { since } = state.relations[pairKey(realmId, enemy)];
  return state.events.filter((e) => e.type === "ProvinceCaptured" && e.time >= since && ((us.includes(e.payload.from) && them.includes(e.payload.to)) || (them.includes(e.payload.from) && us.includes(e.payload.to))));
}

/** From when on the bot asks a realm for peace again: againAfterDays after a refusal, doubled by each further one since the war last changed. */
export function peaceAgainAt(bot, enemy) {
  const { rules, state, realmId } = bot;
  const last = lastRefusal(bot, "ProposalClosed", enemy, "peace");
  if (last === -Infinity) return last;
  const changed = Math.max(state.relations[pairKey(realmId, enemy)].since, takenIn(bot, enemy, sidesOf(bot, enemy)).at(-1)?.time ?? 0);
  const refused = state.events.filter((e) => e.type === "ProposalClosed" && e.time >= changed && e.payload.kind === "peace" && e.payload.from === realmId && e.payload.to === enemy && e.payload.reason !== "withdrawn").length;
  return last + rules.data.bots.global.peace.againAfterDays * 2 ** Math.max(0, refused - 1) * MS_PER_DAY;
}

/**
 * How much the bot wants peace with a realm it is at war with, and the reasons that count, the weightiest first.
 * @param {import("./index.js").Bot} bot
 * @param {string} enemy
 * @param {{alliance?: boolean}} [offer]  is the peace for both alliances?
 * @returns {{score: number, reasons: string[], against: string[]}}
 */
export function peaceWish(bot, enemy, { alliance = true } = {}) {
  const { rules, world, state, realmId, weights } = bot;
  const P = rules.data.bots.global.peace;
  const sides = sidesOf(bot, enemy), { us, them } = sides;
  const { since } = state.relations[pairKey(realmId, enemy)];
  const taken = takenIn(bot, enemy, sides);
  const net = taken.reduce((s, e) => s + (e.payload.from === realmId) - (e.payload.to === realmId), 0);
  const land = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const quiet = (state.time - Math.max(since, taken.at(-1)?.time ?? 0)) / MS_PER_DAY;
  const strength = (side) => powerGuess(bot, side[0]) + P.allyShare * side.slice(1).reduce((s, r) => s + powerGuess(bot, r), 0);
  const [ours, theirs] = [strength(us), strength(them)].map((x) => Math.max(1, x));
  const others = warsOf(state, realmId).filter((r) => !them.includes(r));
  const siege = world.provinceIds.find((pid) => state.provinces[pid].occupation?.realm === realmId && them.includes(state.provinces[pid].owner));
  const separate = !alliance && us.length > 1;
  const terms = [
    [P.lost * net / Math.max(1, land.length + Math.max(0, net)), net > 0 ? `we have lost ${net} ${net === 1 ? "province" : "provinces"}` : "we are winning land"],
    [P.odds * clamp(Math.log2(theirs / ours), -1, 1), theirs > ours ? "they are stronger than we are" : "we are the stronger side"],
    [threatsTo(bot).some((t) => t.inside && them.includes(t.owner)) ? P.invaded : 0, "their armies are in our land"],
    [state.realms[realmId].upkeepUnpaid ? P.broke : 0, "we can't pay our men"],
    [P.perWar * others.length, "we have other enemies to fight"],
    [P.perQuietDay * Math.min(quiet, P.quietDaysMost), "the war leads nowhere"],
    [siege ? -P.siege : 0, siege ? `${world.provinces[siege].name} is about to be ours` : ""],
    [leaderAgainst(bot)?.realms.includes(enemy) ? -P.leader * weights.balanceOfPower : 0, "they have grown too powerful"],
    [separate ? -P.separate * weights.honor : 0, "we don't leave our allies alone"],
    [-P.aggression * weights.aggression, "there is more to win"],
  ];
  const reasons = terms.filter(([x]) => Math.abs(x) >= 0.05).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
  return { score: terms.reduce((s, [x]) => s + x, 0), reasons: reasons.filter(([x]) => x > 0).map(([, why]) => why), against: reasons.filter(([x]) => x < 0).map(([, why]) => why) };
}

/** Does the bot want out of the war with a realm so much that it asks for peace? */
export const wantsPeace = (bot, enemy) => peaceWish(bot, enemy).score >= bot.rules.data.bots.global.peace.propose;

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function peace(bot) {
  return [...answer(bot), ...propose(bot)];
}

const nameOf = (bot, realmId) => bot.world.realms[realmId].name;

function answer(bot) {
  const { state, realmId, rules, allowed } = bot;
  return Object.values(state.proposals).filter((o) => o.kind === "peace" && o.to === realmId && relationStatus(state, realmId, o.from) === "war").flatMap((o) => {
    const { score, reasons, against } = peaceWish(bot, o.from, { alliance: o.alliance });
    const yes = score >= rules.data.bots.global.peace.accept;
    const [type, payload] = [yes ? "AcceptPeace" : "DeclineProposal", { proposalId: o.id }];
    if (!allowed(type, payload)) return [];
    return [{ type, payload, why: yes ? `Peace with ${nameOf(bot, o.from)}: ${reasons.slice(0, 2).join(", ") || "we have what we wanted"}` : `No peace with ${nameOf(bot, o.from)}: ${against[0] ?? "it is too early"}` }];
  });
}

/** Once a day: offer peace in the war the bot wants out of most. */
function propose(bot) {
  const { rules, world, state, realmId, allowed } = bot;
  const P = rules.data.bots.global.peace;
  if (!itsHour(bot)) return [];
  const [worst] = warsOf(state, realmId).filter((r) => state.time >= peaceAgainAt(bot, r))
    .map((r) => ({ r, ...peaceWish(bot, r) })).filter((x) => x.score >= P.propose).sort((a, b) => b.score - a.score || (a.r < b.r ? -1 : 1));
  if (!worst) return [];
  const { us, them } = sidesOf(bot, worst.r);
  const payload = { realmId: worst.r, alliance: us.length + them.length > 2 };
  return allowed("ProposePeace", payload) ? [{ type: "ProposePeace", payload, why: `We ask ${nameOf(bot, worst.r)} for peace${payload.alliance ? ", for our allies too" : ""}: ${worst.reasons.slice(0, 2).join(", ")}` }] : [];
}
