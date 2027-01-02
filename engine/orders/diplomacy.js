// Diplomacy orders (M10, GDD §18a, D-139). All durations: diplomacy.json.
//
//   DeclareWar {realmId}: at once. Not on an ally, nor during a truce. The victim's allies are called
//         to arms (a defensive call).
//   ProposePeace {realmId, alliance?} / AcceptPeace {proposalId}: a truce follows. With alliance: true
//         it ends every war between the two realms and their allies; otherwise only theirs, which is a
//         separate peace if an ally goes on fighting the same enemy.
//   ProposeAlliance {realmId} / AcceptAlliance {proposalId}: founds an alliance, or the one without an
//         alliance joins the other's. Any member may invite.
//   DeclineProposal {proposalId}: the receiver refuses, or the sender takes it back.
//   LeaveAlliance {}: out after the notice. ExpelMember {realmId}: a vote; more than half expel.
//   CallToArms {allyId, enemyId}: asks an ally into a war of one's own (an offensive call, free to
//         refuse). AnswerCallToArms {callId, accept}.
//
// What an order costs or earns in trust: engine/trust.js (D-140).
//
// Offers are state.proposals, calls state.calls; both lapse by themselves (scheduled). An offer is
// checked again when it is accepted: the world may have changed.

import { reject } from "./validate.js";
import { allianceOf, alliesOf, allied, atWar, foundAlliance, joinAlliance, leaveAlliance, pairKey, relationStatus } from "../diplomacy.js";
import { addDeed } from "../deeds.js";
import { battleOf } from "../battles.js";
import { MS_PER_HOUR } from "../time.js";
import { sendHome } from "./march.js";
import { changeTrust } from "../trust.js";
import { makePeace, startWar } from "./warpeace.js";

const D = (ctx) => ctx.rules.data.diplomacy;
const hoursFrom = (draft, h) => draft.time + h * MS_PER_HOUR;
export const nameOf = (ctx, id) => ctx.world.realms[id]?.name ?? id;

/** Another realm one can deal with, or a rejection. Independent lands have no diplomacy. */
export function otherRealm(state, ctx, id) {
  const me = ctx.player.realmId;
  if (id === me) return reject("OwnRealm", "That is your own realm");
  if (!Object.hasOwn(ctx.world.realms, id)) return reject("UnknownRealm", `Unknown realm "${id}"`);
  if (ctx.world.realms[id].minor) return reject("Independent", `${nameOf(ctx, id)} is independent: it makes no treaties, and can be attacked without declaring war`);
  for (const r of [me, id]) if (state.realms[r].status !== "active") return reject("RealmFallen", `${nameOf(ctx, r)} has fallen`);
  return null;
}

// ---- War

function validateDeclareWar(state, order, ctx) {
  const id = order.payload.realmId;
  const bad = otherRealm(state, ctx, id);
  if (bad) return bad;
  const status = relationStatus(state, ctx.player.realmId, id);
  if (status === "war") return reject("AlreadyAtWar", `You are at war with ${nameOf(ctx, id)} already`);
  if (status === "alliance") return reject("Allied", `${nameOf(ctx, id)} is your ally: leave the alliance first`);
  if (status === "truce") return reject("Truce", `A truce with ${nameOf(ctx, id)} is still in force`);
  return null;
}

function applyDeclareWar(draft, order, ctx) {
  attack(draft, ctx, ctx.player.realmId, order.payload.realmId, { cause: "declared" });
}

/** A war of aggression: the victim's allies are called to its defence. */
function attack(draft, ctx, attacker, victim, why) {
  const before = draft.relations[pairKey(attacker, victim)];
  const justFreed = before?.formerAllies && draft.time < before.until + D(ctx).formerAllyHours * MS_PER_HOUR;
  startWar(draft, ctx, attacker, victim, why);
  if (justFreed) changeTrust(draft, ctx, attacker, "formerAllyAttacked");
  for (const ally of alliesOf(draft, victim)) {
    if (relationStatus(draft, ally, attacker) === "peace") call(draft, ctx, victim, ally, attacker, true);
  }
}

// ---- Calls to arms

function call(draft, ctx, from, to, enemy, defensive) {
  const open = Object.values(draft.calls).find((c) => c.from === from && c.to === to && c.enemy === enemy);
  if (open) return;
  const id = ctx.nextId("call");
  const until = hoursFrom(draft, D(ctx).callHours);
  draft.calls[id] = { id, from, to, enemy, defensive, at: draft.time, until, scheduleId: ctx.schedule(until, "CallLapsed", { callId: id }) };
  ctx.emit("CalledToArms", { callId: id, from, to, enemy, defensive, until });
}

function validateCall(state, order, ctx) {
  const me = ctx.player.realmId;
  const { allyId, enemyId } = order.payload;
  const bad = otherRealm(state, ctx, allyId) ?? otherRealm(state, ctx, enemyId);
  if (bad) return bad;
  if (!allied(state, me, allyId)) return reject("NotAllied", `${nameOf(ctx, allyId)} is not your ally`);
  if (!atWar(state, me, enemyId)) return reject("NotAtWar", `You are not at war with ${nameOf(ctx, enemyId)}`);
  const status = relationStatus(state, allyId, enemyId);
  if (status === "war") return reject("AlreadyAtWar", `${nameOf(ctx, allyId)} is at war with ${nameOf(ctx, enemyId)} already`);
  if (status === "truce") return reject("Truce", `${nameOf(ctx, allyId)} has a truce with ${nameOf(ctx, enemyId)}`);
  if (Object.values(state.calls).some((c) => c.from === me && c.to === allyId && c.enemy === enemyId)) return reject("AlreadyCalled", `${nameOf(ctx, allyId)} hasn't answered your last call yet`);
  return null;
}

function applyCall(draft, order, ctx) {
  call(draft, ctx, ctx.player.realmId, order.payload.allyId, order.payload.enemyId, false);
}

function validateAnswer(state, order, ctx) {
  const { callId, accept } = order.payload;
  const c = Object.hasOwn(state.calls, callId) ? state.calls[callId] : null;
  if (!c || c.to !== ctx.player.realmId) return reject("UnknownCall", "No such call to arms waits for your answer");
  return accept && !stillStands(state, c) ? reject("CallOver", "That call to arms no longer stands") : null;
}

/** Can a call still be answered: allies, the war goes on, and nothing keeps the called realm from it? */
const stillStands = (state, c) => allied(state, c.from, c.to) && atWar(state, c.from, c.enemy) &&
  relationStatus(state, c.to, c.enemy) === "peace" && state.realms[c.enemy].status === "active";

function applyAnswer(draft, order, ctx) {
  const c = draft.calls[order.payload.callId];
  if (!order.payload.accept) return declineCall(draft, ctx, c, "refused");
  dropCall(draft, ctx, c);
  ctx.emit("CallToArmsAnswered", { callId: c.id, from: c.from, to: c.to, enemy: c.enemy, defensive: c.defensive });
  changeTrust(draft, ctx, c.to, c.defensive ? "defensiveCallAnswered" : "offensiveCallAnswered");
  const why = { cause: "callToArms", caller: c.from };
  // Coming to an ally's defence is no aggression: the enemy attacked, and his allies aren't called.
  if (c.defensive) startWar(draft, ctx, c.enemy, c.to, why);
  else attack(draft, ctx, c.to, c.enemy, why);
  tidy(draft, ctx);
}

function dropCall(draft, ctx, c) {
  ctx.cancel(c.scheduleId);
  delete draft.calls[c.id];
}

function declineCall(draft, ctx, c, reason) {
  dropCall(draft, ctx, c);
  ctx.emit("CallToArmsDeclined", { callId: c.id, from: c.from, to: c.to, enemy: c.enemy, defensive: c.defensive, reason });
  if (c.defensive) changeTrust(draft, ctx, c.to, "defensiveCallDeclined");
}

function callLapsed(draft, item, ctx) {
  tidy(draft, ctx);
  const c = draft.calls[item.payload.callId];
  if (c) declineCall(draft, ctx, c, "noAnswer");
}

/** Calls that no longer make sense go away, without blame: the war is over or joined, or the alliance is. */
function tidy(draft, ctx) {
  for (const c of Object.values(draft.calls)) if (!stillStands(draft, c)) dropCall(draft, ctx, c);
}

// ---- Offers

export function offer(draft, ctx, kind, to, extra = {}) {
  const id = ctx.nextId("offer");
  const from = ctx.player.realmId;
  const until = hoursFrom(draft, D(ctx).proposalHours);
  draft.proposals[id] = { id, kind, from, to, ...extra, at: draft.time, until, scheduleId: ctx.schedule(until, "ProposalLapsed", { proposalId: id }) };
  ctx.emit("ProposalMade", { proposalId: id, kind, from, to, ...extra, until });
}

export function dropOffer(draft, ctx, o) {
  ctx.cancel(o.scheduleId);
  delete draft.proposals[o.id];
}

function proposalLapsed(draft, item, ctx) {
  const o = draft.proposals[item.payload.proposalId];
  if (!o) return;
  dropOffer(draft, ctx, o);
  ctx.emit("ProposalClosed", { proposalId: o.id, kind: o.kind, from: o.from, to: o.to, reason: "lapsed" });
}

/** An offer of this kind already open between the two realms, whoever made it. */
function openOffer(state, ctx, kind, id) {
  const me = ctx.player.realmId;
  const o = Object.values(state.proposals).find((x) => x.kind === kind && [me, id].includes(x.from) && [me, id].includes(x.to));
  if (!o) return null;
  return o.from === me ? reject("AlreadyProposed", `${nameOf(ctx, id)} hasn't answered your last offer yet`)
    : reject("AnswerTheirOffer", `${nameOf(ctx, id)} has made you such an offer: answer it`);
}

/** The offer an order answers, if it was made to this player. */
export function offerTo(state, order, ctx, kind) {
  const { proposalId } = order.payload;
  const o = Object.hasOwn(state.proposals, proposalId) ? state.proposals[proposalId] : null;
  return o && o.kind === kind && o.to === ctx.player.realmId ? o : null;
}
export const NO_OFFER = reject("UnknownProposal", "No such offer waits for your answer");

function validateDecline(state, order, ctx) {
  const { proposalId } = order.payload;
  const o = Object.hasOwn(state.proposals, proposalId) ? state.proposals[proposalId] : null;
  return o && [o.from, o.to].includes(ctx.player.realmId) ? null : NO_OFFER;
}

function applyDecline(draft, order, ctx) {
  const o = draft.proposals[order.payload.proposalId];
  dropOffer(draft, ctx, o);
  ctx.emit("ProposalClosed", { proposalId: o.id, kind: o.kind, from: o.from, to: o.to, reason: o.from === ctx.player.realmId ? "withdrawn" : "refused" });
}

// ---- Peace

const checkPeace = (state, ctx, id) => otherRealm(state, ctx, id) ??
  (atWar(state, ctx.player.realmId, id) ? null : reject("NotAtWar", `You are not at war with ${nameOf(ctx, id)}`));

const validateProposePeace = (state, order, ctx) => checkPeace(state, ctx, order.payload.realmId) ?? openOffer(state, ctx, "peace", order.payload.realmId);

function applyProposePeace(draft, order, ctx) {
  offer(draft, ctx, "peace", order.payload.realmId, { alliance: order.payload.alliance === true });
}

function validateAcceptPeace(state, order, ctx) {
  const o = offerTo(state, order, ctx, "peace");
  return o ? checkPeace(state, ctx, o.from) : NO_OFFER;
}

function applyAcceptPeace(draft, order, ctx) {
  const { from, to, alliance } = draft.proposals[order.payload.proposalId];
  const side = (r) => (alliance ? [r, ...alliesOf(draft, r)] : [r]);
  const pairs = side(from).flatMap((a) => side(to).map((b) => [a, b])).filter(([a, b]) => atWar(draft, a, b));
  // Whoever leaves an ally alone in a war against the same enemy has made a separate peace.
  const alone = (me, enemy) => !alliance && alliesOf(draft, me).some((x) => atWar(draft, x, enemy));
  const separate = [...(alone(from, to) ? [from] : []), ...(alone(to, from) ? [to] : [])];
  makePeace(draft, ctx, pairs, separate);
  for (const r of separate) changeTrust(draft, ctx, r, "separatePeace");
  for (const o of Object.values(draft.proposals)) if (o.kind === "peace" && !atWar(draft, o.from, o.to)) dropOffer(draft, ctx, o);
  tidy(draft, ctx);
}

// ---- Alliances

/** Could these two be allies now? The realm without an alliance would join the other's. */
function checkAlliance(state, ctx, id) {
  const bad = otherRealm(state, ctx, id);
  if (bad) return bad;
  const me = ctx.player.realmId;
  if (allied(state, me, id)) return reject("AlreadyAllied", `${nameOf(ctx, id)} is your ally already`);
  if (allianceOf(state, me) && allianceOf(state, id)) return reject("BothAllied", `You and ${nameOf(ctx, id)} belong to different alliances: a realm can be in only one`);
  const sides = [[me, ...alliesOf(state, me)], [id, ...alliesOf(state, id)]];
  if (sides[0].length + sides[1].length > ctx.world.maxAllianceSize) return reject("AllianceFull", `An alliance can have at most ${ctx.world.maxAllianceSize} members`);
  for (const a of sides[0]) for (const b of sides[1]) if (atWar(state, a, b)) return reject("AtWar", `${nameOf(ctx, a)} and ${nameOf(ctx, b)} are at war: make peace first`);
  for (const [side, other] of [sides, [sides[1], sides[0]]]) {
    for (const r of side) {
      const left = state.realms[r].leftAlliance;
      if (left && left.until > state.time && other.some((x) => !left.members.includes(x))) return reject("LeftAllianceRecently", `${nameOf(ctx, r)} left an alliance less than ${D(ctx).newAllianceAfterHours} hours ago`);
    }
  }
  return null;
}

const validateProposeAlliance = (state, order, ctx) => checkAlliance(state, ctx, order.payload.realmId) ?? openOffer(state, ctx, "alliance", order.payload.realmId);

function applyProposeAlliance(draft, order, ctx) {
  offer(draft, ctx, "alliance", order.payload.realmId);
}

function validateAcceptAlliance(state, order, ctx) {
  const o = offerTo(state, order, ctx, "alliance");
  return o ? checkAlliance(state, ctx, o.from) : NO_OFFER;
}

function applyAcceptAlliance(draft, order, ctx) {
  const o = draft.proposals[order.payload.proposalId];
  dropOffer(draft, ctx, o);
  const alliance = allianceOf(draft, o.from) ?? allianceOf(draft, o.to);
  if (!alliance) foundAlliance(draft, [o.from, o.to], "agreed");
  else joinAlliance(draft, alliance.id, Object.hasOwn(alliance.members, o.from) ? o.to : o.from);
  for (const other of Object.values(draft.proposals)) if (other.kind === "alliance" && allied(draft, other.from, other.to)) dropOffer(draft, ctx, other); // they are allies now, through a third
}

function validateLeave(state, order, ctx) {
  const me = ctx.player.realmId;
  const alliance = allianceOf(state, me);
  if (!alliance) return reject("NoAlliance", "You are in no alliance");
  return alliance.members[me].leavesAt === null ? null : reject("AlreadyLeaving", "You have given notice already");
}

function applyLeave(draft, order, ctx) {
  const me = ctx.player.realmId;
  const alliance = allianceOf(draft, me);
  const allies = alliesOf(draft, me);
  const m = alliance.members[me];
  m.leavesAt = hoursFrom(draft, D(ctx).leaveNoticeHours);
  m.scheduleId = ctx.schedule(m.leavesAt, "AllianceNoticeOver", { realm: me });
  const oathBroken = breaksOath(ctx.rules, draft, me);
  ctx.emit("AllianceNoticeGiven", { allianceId: alliance.id, realm: me, allies, at: m.leavesAt, oathBroken });
  if (!oathBroken) return;
  addDeed(draft, ctx.rules, me, "oathBroken");
  changeTrust(draft, ctx, me, "oathBroken");
}

/** Would giving notice now break a realm's oath: is an ally defending in a fresh war? Also for the interface. */
export const breaksOath = (rules, state, realmId) => alliesOf(state, realmId).some((x) => defendsInFreshWar(state, { rules }, x));

/** Is a realm defending itself in a war that began only lately? */
function defendsInFreshWar(state, ctx, realm) {
  const since = state.time - D(ctx).freshWarHours * MS_PER_HOUR;
  return Object.entries(state.relations).some(([key, r]) => r.status === "war" && r.since > since && r.attacker !== null && r.attacker !== realm && key.split("|").includes(realm));
}

function noticeOver(draft, item, ctx) {
  part(draft, ctx, item.payload.realm, "left");
}

/** A realm is out of its alliance, by its own will or not: a truce with its former allies, and a while without new ones. */
function part(draft, ctx, realm, cause) {
  const members = alliesOf(draft, realm);
  draft.realms[realm].leftAlliance = { until: hoursFrom(draft, D(ctx).newAllianceAfterHours), members };
  leaveAlliance(draft, realm, cause, D(ctx).truceHours * MS_PER_HOUR);
  // Their land is closed to each other from now on: guests go home (after their battle, if they are in one).
  for (const army of Object.values(draft.armies)) if ([realm, ...members].includes(army.owner) && army.role === "field" && !battleOf(draft, army.id)) sendHome(draft, ctx, army);
  tidy(draft, ctx);
}

/** The members whose vote to expel a realm counts now. */
function votesNow(state, ctx, member) {
  return Object.entries(member.expelVotes).filter(([, at]) => at + D(ctx).expelVoteHours * MS_PER_HOUR > state.time).map(([r]) => r);
}

function validateExpel(state, order, ctx) {
  const me = ctx.player.realmId;
  const id = order.payload.realmId;
  if (!allied(state, me, id)) return reject("NotAllied", `${nameOf(ctx, id)} is not your ally`);
  const alliance = allianceOf(state, me);
  if (Object.keys(alliance.members).length < 3) return reject("NoMajority", "There is no majority among two: leave the alliance instead");
  return votesNow(state, ctx, alliance.members[id]).includes(me) ? reject("AlreadyVoted", `You have voted to expel ${nameOf(ctx, id)} already`) : null;
}

function applyExpel(draft, order, ctx) {
  const me = ctx.player.realmId;
  const id = order.payload.realmId;
  const alliance = allianceOf(draft, me);
  const member = alliance.members[id];
  const votes = [...votesNow(draft, ctx, member), me];
  member.expelVotes = Object.fromEntries(votes.map((r) => [r, r === me ? draft.time : member.expelVotes[r]]));
  const size = Object.keys(alliance.members).length;
  ctx.emit("ExpelVote", { allianceId: alliance.id, realm: me, target: id, allies: alliesOf(draft, me), votes: votes.length, needed: Math.floor(size / 2) + 1 });
  if (votes.length > size / 2) part(draft, ctx, id, "expelled");
}

const REALM = { realmId: { type: "id" } };
const OFFER = { proposalId: { type: "id" } };

export const DIPLOMACY_ORDERS = {
  DeclareWar: { schema: REALM, validate: validateDeclareWar, apply: applyDeclareWar },
  ProposePeace: { schema: { ...REALM, alliance: { type: "boolean", optional: true } }, validate: validateProposePeace, apply: applyProposePeace },
  AcceptPeace: { schema: OFFER, validate: validateAcceptPeace, apply: applyAcceptPeace },
  ProposeAlliance: { schema: REALM, validate: validateProposeAlliance, apply: applyProposeAlliance },
  AcceptAlliance: { schema: OFFER, validate: validateAcceptAlliance, apply: applyAcceptAlliance },
  DeclineProposal: { schema: OFFER, validate: validateDecline, apply: applyDecline },
  LeaveAlliance: { schema: {}, validate: validateLeave, apply: applyLeave },
  ExpelMember: { schema: REALM, validate: validateExpel, apply: applyExpel },
  CallToArms: { schema: { allyId: { type: "id" }, enemyId: { type: "id" } }, validate: validateCall, apply: applyCall },
  AnswerCallToArms: { schema: { callId: { type: "id" }, accept: { type: "boolean" } }, validate: validateAnswer, apply: applyAnswer },
};

export const DIPLOMACY_SCHEDULED = { CallLapsed: callLapsed, ProposalLapsed: proposalLapsed, AllianceNoticeOver: noticeOver };
