// Allies and calls to arms (M11, GDD §18, D-154). Answers come at once; looking for allies once a
// day, each realm at its own hour. A match is judged by what both sides bring:
//   goods one has and the other lacks, if a trade route would be open; a common enemy, or at least a
//   common neighbour; old friendship or grudge; how far the other can be trusted; less for land both
//   want, for a realm stronger than most (D-205), and for a side that is winning already. Whether two rulers get on is a matter of chance, drawn
//   once per match and pair (D-161), so that matches differ. How much the realm wants allies at all is its
//   personality's allianceSeeking.
// A call to arms is answered out of honour and trust, less by a realm with wars of its own, and far sooner
// against a side that is winning (coalition.js).
// A realm with little honour may leave its alliance when an ally is badly outnumbered in a war (D-332): to be rid of the duty, or
// because that ally's land is next door. It pays with its trust where that breaks its oath, like a player.
// A behaviour of bots/index.js.

import { allianceOf, alliesOf, allied, atWar, pairKey, relationStatus, warsOf } from "../engine/diplomacy.js";
import { realmProfile } from "../engine/profile.js";
import { MS_PER_DAY } from "../engine/time.js";
import { tradeRoute } from "../engine/trade.js";
import { affinity, trustToward } from "../engine/trust.js";
import { vpShares } from "../engine/victory.js";
import { behind } from "./ambition.js";
import { inTime } from "./campaign.js";
import { leaderAgainst } from "./coalition.js";
import { borderOf, isMinor, itsHour, neighbours, powerGuess, threatsTo, lastRefusal } from "./intel.js";
import { wantsPeace } from "./peace.js";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function diplomat(bot) {
  return [...answerCalls(bot), ...answerOffers(bot), ...callAllies(bot), ...betray(bot), ...seekAlly(bot)];
}

const nameOf = (bot, realmId) => bot.world.realms[realmId].name;

// ---- Alliances

/** How well two realms' lands complete each other: the same as complementarity in tools/maplib.py. */
export function complementarity(a, b) {
  const helps = (x, y, r) => Math.min(Math.max(0, x.relative[r] - 1), Math.max(0, 1 - y.relative[r]));
  return Object.keys(a.relative).reduce((s, r) => s + helps(a, b, r) + helps(b, a, r), 0);
}

/** Would goods find a way between the two capitals if the realms were allies? */
function routeIfAllied({ rules, world, state, realmId }, other) {
  const members = Object.fromEntries([realmId, ...alliesOf(state, realmId), other, ...alliesOf(state, other)].map((r) => [r, { since: state.time }]));
  return tradeRoute(rules, world, { ...state, alliances: { would_be: { id: "would_be", foundedAt: state.time, members } } }, realmId, other) !== null;
}

/**
 * What an alliance with one realm is worth to the bot, and the reasons that count, the weightiest first.
 * @returns {{score: number, reasons: string[]}}
 */
export function allyScore(bot, other) {
  const { rules, world, state, realmId, weights, self } = bot;
  const A = rules.data.bots.global.alliance;
  const theirs = realmProfile(rules, world, state, other);
  const rivals = (r) => world.realmIds.filter((x) => !isMinor(x) && x !== realmId && x !== other && state.realms[x].status === "active" && atWar(state, r, x));
  const common = rivals(realmId).filter((x) => rivals(other).includes(x));
  const near = neighbours(bot);
  const shared = neighbours({ ...bot, realmId: other }).filter((x) => near.includes(x) && x !== other && x !== realmId);
  const route = routeIfAllied(bot, other);
  const trust = trustToward(rules, world, state, other, realmId);
  // Land both could take: the independent provinces they both border, and their own border with each other.
  const [mine, yours] = [borderOf(bot), borderOf({ ...bot, realmId: other })];
  const wanted = mine.filter((pid) => state.provinces[pid].owner === other || (isMinor(state.provinces[pid].owner) && yours.includes(pid)));
  const shares = vpShares(world, state);
  const side = [other, ...alliesOf(state, other)].filter((r) => !allied(state, realmId, r)).reduce((s, r) => s + shares[r], 0);
  const majors = world.realmIds.filter((r) => !isMinor(r) && state.realms[r].status === "active");
  const mean = majors.reduce((s, r) => s + shares[r], 0) / majors.length;
  const leader = leaderAgainst(bot);
  const rapport = 2 * bot.chance(`rapport/${pairKey(realmId, other)}`) - 1;
  const terms = [
    [A.rapport * rapport, rapport > 0 ? "our rulers get on well" : "our rulers can't stand each other"],
    [route && self && theirs ? A.goods * Math.min(1, complementarity(self, theirs) / A.goodsFull) * (0.5 + weights.tradeEagerness) : 0, "our goods complete each other"],
    [common.length ? A.commonEnemy : shared.length ? A.commonNeighbour : 0, common.length ? `we both fight ${nameOf(bot, common[0])}` : `we both border ${shared.length ? nameOf(bot, shared[0]) : ""}`],
    [A.affinity * affinity(world, realmId, other), affinity(world, realmId, other) > 0 ? "we are old friends" : "we bear them an old grudge"],
    [A.trust * (trust - rules.data.diplomacy.trust.start) / rules.data.diplomacy.trust.start, trust >= rules.data.diplomacy.trust.start ? "they keep their word" : "their word is worth little"],
    [-A.competition * (wanted.length / Math.max(1, mine.length)) * (weights.aggression + weights.expansionFocus), "we want the same land"],
    [side >= rules.data.bots.global.leaderThresholdShare ? -A.leader * weights.balanceOfPower : 0, "they are too powerful already"],
    [-A.strong * weights.balanceOfPower * Math.max(0, shares[other] / mean - 1), "they are stronger than most and would lead us"],
    [leader && !leader.realms.includes(other) ? rules.data.bots.global.balance.ally * weights.balanceOfPower : 0, leader ? `we must stand together against ${leader.realms.map((r) => nameOf(bot, r)).join(" and ")}` : ""],
  ];
  const score = A.seeking * weights.allianceSeeking + terms.reduce((s, [x]) => s + x, 0);
  const reasons = terms.filter(([x]) => Math.abs(x) >= 0.05).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
  return { score, reasons: reasons.filter(([x]) => x > 0).map(([, why]) => why), against: reasons.filter(([x]) => x < 0).map(([, why]) => why) };
}

/** The new partners an alliance with a realm would bring, judged together: every one of them becomes our ally. */
function judge(bot, other) {
  const partners = [other, ...alliesOf(bot.state, other)];
  if (partners.some((r) => forsaken(bot).includes(r))) return { score: -Infinity, reasons: [], against: ["we have only just left them"] };
  const all = partners.map((r) => allyScore(bot, r));
  return { score: all.reduce((s, x) => s + x.score, 0) / all.length, reasons: all[0].reasons, against: all.flatMap((x) => x.against) };
}

/** The former allies a bot left of its own will not long ago: it doesn't crawl back. */
function forsaken({ rules, state, realmId }) {
  const since = state.time - rules.data.bots.global.betrayal.awayDays * MS_PER_DAY;
  const e = state.events.findLast((x) => x.time < since || (x.type === "AllianceLeft" && x.payload.realm === realmId && x.payload.cause === "left"));
  return e && e.time >= since ? e.payload.members : [];
}

/**
 * Once a day a realm with little honour looks for an ally who is badly outnumbered in a war, and now and then leaves its alliance over it.
 * Never while its side leads, nor so late that a new war or new allies could bring nothing; a player's steward never does, nor does the advisor speak of it.
 */
function betray(bot) {
  const { rules, world, state, playerId, realmId, weights, allowed } = bot;
  const B = rules.data.bots.global.betrayal, { leaveNoticeHours, truceHours } = rules.data.diplomacy;
  if (weights.honor > B.maxHonor || state.players[playerId].kind !== "bot" || state.time < B.fromDay * MS_PER_DAY || !itsHour(bot)) return [];
  if (!inTime(bot, leaveNoticeHours + truceHours + B.daysAfter * 24) || !allowed("LeaveAlliance", {}) || behind(world, state, realmId) <= 0) return [];
  const { since } = allianceOf(state, realmId).members[realmId];
  if (state.time - since < B.minDays * MS_PER_DAY) return [];
  const foes = (r) => warsOf(state, r).filter((x) => !isMinor(x) && !allied(state, realmId, x));
  const outnumbered = (r) => foes(r).reduce((s, x) => s + powerGuess(bot, x), 0) >= B.outnumbered * powerGuess(bot, r);
  const period = Math.floor(state.time / (B.rollDays * MS_PER_DAY));
  const victim = alliesOf(state, realmId).filter((r) => foes(r).length && outnumbered(r)).sort().find((r) => bot.chance(`betray/${realmId}/${r}/${period}`) < B.share * (1 - weights.honor));
  if (!victim) return [];
  const greedy = borderOf(bot).some((pid) => state.provinces[pid].owner === victim);
  return [{ type: "LeaveAlliance", payload: {}, why: `We leave our alliance: ${nameOf(bot, victim)} is outnumbered in its war, ${greedy ? "and its land lies next to ours" : "and we won't go down with it"}` }];
}

/** Say yes to a good offer, no to a poor one. Trade is merchant.js. */
function answerOffers(bot) {
  const { state, realmId, rules, allowed } = bot;
  const { accept } = rules.data.bots.global.alliance;
  const offers = Object.values(state.proposals).filter((o) => o.kind === "alliance" && o.to === realmId).map((o) => ({ ...o, ...judge(bot, o.from) })).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  let taken = false;
  return offers.flatMap((o) => {
    const payload = { proposalId: o.id };
    if (!taken && o.score >= accept && allowed("AcceptAlliance", payload)) {
      taken = true; // one at a time: the next is judged with the new allies in mind
      return [{ type: "AcceptAlliance", payload, why: `Alliance with ${nameOf(bot, o.from)}: ${o.reasons.slice(0, 2).join(", ") || "better than standing alone"}` }];
    }
    if (taken || !allowed("DeclineProposal", payload)) return [];
    return [{ type: "DeclineProposal", payload, why: `No alliance with ${nameOf(bot, o.from)}: ${o.against[0] ?? "it gives us too little"}` }];
  });
}

/** Once a day: offer an alliance to the realm that suits us best, if it suits us well enough. */
function seekAlly(bot) {
  const { rules, world, state, realmId, allowed } = bot;
  const { propose, fromDay, againAfterDays } = rules.data.bots.global.alliance;
  if (state.time < fromDay * MS_PER_DAY || !itsHour(bot)) return [];
  if (alliesOf(state, realmId).length + 1 >= world.maxAllianceSize || Object.values(state.proposals).some((o) => o.kind === "alliance" && o.from === realmId)) return [];
  if (allianceOf(state, realmId)?.members[realmId].leavesAt) return [];
  const [best] = world.realmIds.filter((r) => !isMinor(r) && allowed("ProposeAlliance", { realmId: r }) && state.time - lastRefusal(bot, "ProposalClosed", r, "alliance") >= againAfterDays * MS_PER_DAY)
    .map((r) => ({ r, ...judge(bot, r) })).filter((x) => x.score >= propose).sort((a, b) => b.score - a.score || (a.r < b.r ? -1 : 1));
  return best ? [{ type: "ProposeAlliance", payload: { realmId: best.r }, why: `${nameOf(bot, best.r)} would suit us best as an ally: ${best.reasons.slice(0, 2).join(", ") || "better than standing alone"}` }] : [];
}

// ---- Calls to arms

/** Answer the calls to us: by honour, trust in the caller and what we think of the enemy, less with wars of our own. */
function answerCalls(bot) {
  const { rules, world, state, realmId, weights, allowed } = bot;
  const C = rules.data.bots.global.calls;
  const leader = leaderAgainst(bot);
  let joined = 0;
  return Object.values(state.calls).filter((c) => c.to === realmId).sort((a, b) => b.defensive - a.defensive || (a.id < b.id ? -1 : 1)).flatMap((c) => {
    const { start } = rules.data.diplomacy.trust;
    const trust = (trustToward(rules, world, state, c.from, realmId) - start) / start;
    const wars = warsOf(state, realmId).length + joined;
    const friends = [realmId, c.from].reduce((s, r) => s + powerGuess(bot, r), 0);
    const odds = friends / Math.max(1, powerGuess(bot, c.enemy));
    const stop = leader?.realms.includes(c.enemy) ?? false;
    const will = (c.defensive ? weights.honor : weights.aggression * C.attackShare) + C.trust * trust - C.affinity * affinity(world, realmId, c.enemy)
      + (stop ? rules.data.bots.global.balance.calls * weights.balanceOfPower : 0)
      + (neighbours(bot).includes(c.enemy) && !c.defensive ? C.reach : 0)
      - C.perWar * wars - (threatsTo(bot).some((t) => t.inside) ? C.invaded : 0) - (state.realms[realmId].upkeepUnpaid ? C.broke : 0) - (odds < 1 ? C.odds * (1 - odds) : 0);
    const yes = will >= C.join && allowed("AnswerCallToArms", { callId: c.id, accept: true });
    const payload = { callId: c.id, accept: yes };
    if (!allowed("AnswerCallToArms", payload)) return [];
    if (yes) joined += 1;
    const war = `${nameOf(bot, c.from)}'s ${c.defensive ? "defence" : "war"} against ${nameOf(bot, c.enemy)}`;
    const because = wars ? "we have a war of our own" : trust < 0 ? "we don't trust them enough" : odds < 1 ? "the enemy is too strong" : c.defensive ? "it isn't worth our blood" : "it is no war of ours";
    return [{ type: "AnswerCallToArms", payload, why: yes ? `We join ${war}: ${stop ? "they have grown too powerful" : c.defensive ? "we keep our word" : "there is something in it for us"}` : `We stay out of ${war}: ${because}` }];
  });
}

/** Once a day: ask the allies who can reach an enemy of ours to join the war, unless we want peace ourselves. */
function callAllies(bot) {
  const { rules, state, realmId, allowed } = bot;
  if (!itsHour(bot)) return [];
  const { againAfterDays } = rules.data.bots.global.calls;
  return warsOf(state, realmId).filter((r) => !wantsPeace(bot, r)).flatMap((enemy) => alliesOf(state, realmId).filter((ally) => {
    if (relationStatus(state, ally, enemy) !== "peace" || !neighbours({ ...bot, realmId: ally }).includes(enemy)) return false;
    return state.time - lastRefusal(bot, "CallToArmsDeclined", ally) >= againAfterDays * MS_PER_DAY && allowed("CallToArms", { allyId: ally, enemyId: enemy });
  }).map((ally) => ({ type: "CallToArms", payload: { allyId: ally, enemyId: enemy }, why: `${nameOf(bot, ally)} borders ${nameOf(bot, enemy)}: together the war is easier` })));
}
