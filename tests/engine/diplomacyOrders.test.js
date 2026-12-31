// The diplomacy orders (M10, GDD §18a, D-139), on the test map shared by four realms: west in
// Westmarch, north in Greenwood, east in Ironhold, south in Highcrag; Fenmoor is independent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, buildWorld, hours, minutes, relationStatus, atWar, allied, alliesOf, allianceOf, canEnter, pairKey, trustToward, moraleTarget } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { rules, FIXTURE_MAPS, order } from "../helpers.js";

const WM = "prov_westmarch", GW = "prov_greenwood", FM = "prov_fenmoor", IH = "prov_ironhold", HC = "prov_highcrag";
const files = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const scenario = structuredClone(files.scenario);
const [west, east] = scenario.realms;
delete east.moraleOverrides;
scenario.realms.push({ ...structuredClone(west), id: "north", name: "Northern Realm" }, { ...structuredClone(east), id: "south", name: "Southern Realm" });
scenario.provinces[GW] = { owner: "north", fortLevel: 1, capital: true };
scenario.provinces[HC] = { owner: "south", fortLevel: 0, capital: true };
scenario.startingWars = [];
scenario.diplomacy = { maxAllianceSize: 3, startingAlliances: [], affinities: [{ a: "west", b: "east", value: -3 }, { a: "north", b: "west", value: 2 }] };
const world = buildWorld(rules, files.map, scenario);
const engine = createEngine(rules, { world });
const D = rules.data.diplomacy;

const REALMS = ["west", "east", "north", "south"];
const fresh = () => structuredClone(engine.createGame({ gameSeed: 5, players: REALMS.map((r) => ({ id: `p_${r}`, realmId: r })) }));
const send = (s, realm, type, payload = {}) => engine.applyOrder(s, order(`p_${realm}`, type, payload), s.time);
const ok = (s, ...a) => { const r = send(s, ...a); assert.ok(r.ok, `${a[0]} ${a[1]}: ${r.code} ${r.reason}`); return r.state; };
const no = (s, code, ...a) => { const r = send(s, ...a); assert.equal(r.ok, false, `${a[0]} ${a[1]} should be refused`); assert.equal(r.code, code, r.reason); };
const later = (s, h) => engine.advanceTo(s, s.time + hours(h));
const of = (s, type) => s.events.filter((e) => e.type === type).map((e) => e.payload);
const army = (s, realm) => Object.values(s.armies).find((a) => a.owner === realm && a.role === "field");
const offerId = (s, kind) => Object.values(s.proposals).findLast((o) => o.kind === kind).id;
const callOf = (s, to) => Object.values(s.calls).find((c) => c.to === to);

/** `a` proposes an alliance and `b` accepts. */
function pact(s, a, b) {
  s = ok(s, a, "ProposeAlliance", { realmId: b });
  return ok(s, b, "AcceptAlliance", { proposalId: offerId(s, "alliance") });
}
function peace(s, a, b, alliance) {
  s = ok(s, a, "ProposePeace", { realmId: b, ...(alliance && { alliance }) });
  return ok(s, b, "AcceptPeace", { proposalId: offerId(s, "peace") });
}

test("DeclareWar: at war at once, and the land is open; the attacker is remembered", () => {
  let s = fresh();
  assert.equal(canEnter(s, "west", GW), false);
  s = ok(s, "west", "DeclareWar", { realmId: "north" });
  assert.deepEqual(s.relations, { "north|west": { status: "war", since: 0, attacker: "west" } });
  assert.deepEqual(of(s, "WarDeclared"), [{ a: "west", b: "north", cause: "declared" }]);
  assert.ok(canEnter(s, "west", GW) && canEnter(s, "north", WM));
  no(s, "AlreadyAtWar", "north", "DeclareWar", { realmId: "west" });
  no(s, "OwnRealm", "west", "DeclareWar", { realmId: "west" });
  no(s, "UnknownRealm", "west", "DeclareWar", { realmId: "atlantis" });
  no(s, "UnknownRealm", "west", "DeclareWar", { realmId: "constructor" });
  no(s, "Independent", "west", "DeclareWar", { realmId: "minor_fenmoor" });
  no(s, "BadPayload", "west", "DeclareWar", { realmId: "east", now: true });
  s = structuredClone(s);
  s.realms.south.status = "eliminated";
  no(s, "RealmFallen", "west", "DeclareWar", { realmId: "south" });
});

test("war: armies already side by side in a third land fight at once, the declarer attacks", () => {
  const s = fresh();
  for (const a of Object.values(s.armies)) if (a.location === FM) delete s.armies[a.id];
  army(s, "west").location = FM;
  army(s, "north").location = FM;
  assert.equal(Object.keys(later(s, 1).battles).length, 0, "at peace they share the place");
  const w = ok(s, "north", "DeclareWar", { realmId: "west" });
  assert.deepEqual(Object.values(w.battles).map((b) => [b.sides.a.realm, b.sides.b.realm, b.provinceId]), [["north", "west", FM]]);
});

test("war: armies marching toward each other on a road meet there", () => {
  let s = fresh();
  army(s, "west").location = FM; // each marches to where the other stands, over the independent marsh
  for (const a of Object.values(s.armies)) if (a.location === FM && a.role === "garrison") delete s.armies[a.id];
  s = ok(s, "west", "Move", { armyId: army(s, "west").id, provinceId: WM });
  s = structuredClone(s);
  army(s, "north").location = WM; // a guest whose way home leads the other way
  s = ok(s, "north", "Move", { armyId: army(s, "north").id, provinceId: FM });
  s = ok(s, "west", "DeclareWar", { realmId: "north" });
  assert.equal(s.scheduled.filter((x) => x.type === "RoadMeet").length, 1, "one meeting for the pair");
  s = later(s, 90);
  assert.ok(of(s, "BattleStarted").some((b) => b.road), "they fought on the road");
});

test("peace: offered, accepted, then a truce that nobody can break for 72 hours", () => {
  let s = ok(fresh(), "west", "DeclareWar", { realmId: "north" });
  no(s, "NotAtWar", "west", "ProposePeace", { realmId: "east" });
  s = ok(s, "north", "ProposePeace", { realmId: "west" });
  no(s, "AlreadyProposed", "north", "ProposePeace", { realmId: "west" });
  no(s, "AnswerTheirOffer", "west", "ProposePeace", { realmId: "north" });
  const proposalId = offerId(s, "peace");
  no(s, "UnknownProposal", "north", "AcceptPeace", { proposalId });
  no(s, "UnknownProposal", "east", "AcceptPeace", { proposalId });
  no(s, "UnknownProposal", "west", "AcceptAlliance", { proposalId });
  no(s, "UnknownProposal", "west", "AcceptPeace", { proposalId: "toString" });
  s = ok(s, "west", "AcceptPeace", { proposalId });
  assert.deepEqual(s.proposals, {});
  assert.equal(relationStatus(s, "west", "north"), "truce");
  assert.deepEqual(of(s, "PeaceMade"), [{ a: "north", b: "west", until: hours(D.truceHours), separate: [] }]);
  no(s, "Truce", "west", "DeclareWar", { realmId: "north" });
  no(engine.advanceTo(s, hours(72) - 1), "Truce", "north", "DeclareWar", { realmId: "west" });
  ok(engine.advanceTo(s, hours(72)), "north", "DeclareWar", { realmId: "west" });
});

test("an offer between two realms who meet in the same alliance another way is gone", () => {
  let s = ok(fresh(), "east", "ProposeAlliance", { realmId: "west" });
  s = pact(s, "north", "east");
  assert.equal(Object.values(s.proposals).length, 1, "still open: they are not allies yet");
  s = pact(s, "north", "west");
  assert.deepEqual(s.proposals, {});
  assert.deepEqual(of(later(s, D.proposalHours), "ProposalClosed"), [], "and it doesn't lapse later either");
});

test("offers lapse, are refused or taken back", () => {
  let s = ok(fresh(), "west", "ProposeAlliance", { realmId: "north" });
  const proposalId = offerId(s, "alliance");
  no(s, "UnknownProposal", "east", "DeclineProposal", { proposalId });
  assert.deepEqual(of(ok(s, "north", "DeclineProposal", { proposalId }), "ProposalClosed")[0].reason, "refused");
  assert.deepEqual(of(ok(s, "west", "DeclineProposal", { proposalId }), "ProposalClosed")[0].reason, "withdrawn");
  s = later(s, D.proposalHours);
  assert.deepEqual([s.proposals, of(s, "ProposalClosed")[0].reason], [{}, "lapsed"]);
  no(s, "UnknownProposal", "north", "AcceptAlliance", { proposalId });
  ok(s, "west", "ProposeAlliance", { realmId: "north" });
});

test("peace ends the siege and the battle, and sends the armies home through closed land", () => {
  let s = ok(fresh(), "west", "DeclareWar", { realmId: "east" });
  s = structuredClone(s);
  const mine = army(s, "west").id;
  delete s.armies[army(s, "east").id];
  s.armies[mine].location = IH;
  s = later(s, 1);
  assert.equal(s.provinces[IH].occupation.realm, "west");
  s = peace(s, "west", "east");
  const a = s.armies[mine];
  assert.equal(a.move.dest, WM);
  assert.equal(a.move.path.length + 1, 2, "through Greenwood or Fenmoor");
  assert.deepEqual(of(s, "ArmySentHome").map((e) => [e.armyId, e.from, e.dest]), [[mine, IH, WM]]);
  no(s, "ClosedLand", "west", "Halt", { armyId: mine });
  assert.equal(engine.advanceTo(s, s.time + minutes(10)).provinces[IH].occupation, null, "the siege is lifted");
  s = later(s, 200);
  assert.deepEqual([s.armies[mine].location, s.armies[mine].move], [WM, null]);
  assert.deepEqual(of(s, "ArmyMoveBlocked"), []);
});

test("a way home crosses land of realms at peace; a march elsewhere doesn't", () => {
  const s = ok(fresh(), "west", "DeclareWar", { realmId: "south" });
  const t = structuredClone(s);
  const mine = army(t, "west").id;
  t.armies[mine].location = HC;
  delete t.armies[army(t, "south").id];
  for (const a of Object.values(t.armies)) if (a.location === FM) delete t.armies[a.id];
  t.provinces[FM].owner = "north"; // no open way left: Fenmoor is north's, Ironhold east's
  t.time = hours(1);
  t.nextTickAt = hours(1) + minutes(10);
  let p = peace(t, "west", "south");
  assert.equal(p.armies[mine].move.passage, true);
  no(p, "CannotEnter", "west", "Redirect", { armyId: mine, provinceId: IH });
  p = later(p, 300);
  assert.equal(p.armies[mine].location, WM);
  no(p, "CannotEnter", "west", "Move", { armyId: mine, provinceId: FM });
});

test("peace on the road: an army that has not crossed the border turns back", () => {
  let s = ok(fresh(), "west", "DeclareWar", { realmId: "north" });
  const mine = army(s, "west").id;
  s = later(ok(s, "west", "Move", { armyId: mine, provinceId: GW }), 5);
  const f = (s.time - s.armies[mine].move.leg.startAt) / (s.armies[mine].move.leg.endAt - s.armies[mine].move.leg.startAt);
  assert.ok(f > 0 && f < 0.5);
  s = peace(s, "north", "west");
  assert.deepEqual([s.armies[mine].move.dest, s.armies[mine].move.leg.toFrac], [WM, 0]);
  assert.equal(later(s, 6).armies[mine].location, WM);
  assert.equal(later(s, 6).armies[mine].move, null);
});

test("peace stops a battle: nobody wins it", () => {
  let s = structuredClone(ok(fresh(), "west", "DeclareWar", { realmId: "north" }));
  army(s, "west").units = { men_at_arms: 6 };
  army(s, "north").units = { men_at_arms: 6 };
  const visitor = army(s, "west").id;
  s = ok(s, "west", "Move", { armyId: visitor, provinceId: GW });
  while (!Object.keys(s.battles).length) s = later(s, 1);
  s = later(s, 1);
  const battleId = Object.keys(s.battles)[0];
  const left = s.armies[visitor].units.men_at_arms;
  assert.ok(left < 6);
  s = peace(s, "west", "north");
  assert.deepEqual(s.battles, {});
  assert.deepEqual(of(s, "BattleCalledOff").map((e) => [e.battleId, e.reason]), [[battleId, "peace"]]);
  assert.equal(s.armies[visitor].units.men_at_arms, left);
  assert.equal(s.armies[visitor].move.dest, WM);
  s = later(s, 100);
  assert.deepEqual([of(s, "BattleResolved"), s.armies[visitor].location], [[], WM]);
});

test("alliances: two found one, a third joins by any member's invitation, a fourth is too many", () => {
  let s = pact(fresh(), "west", "north");
  assert.ok(allied(s, "west", "north"));
  assert.deepEqual(Object.values(s.alliances)[0].members.west, { since: 0, leavesAt: null, scheduleId: null, expelVotes: {} });
  no(s, "AlreadyAllied", "west", "ProposeAlliance", { realmId: "north" });
  no(s, "Allied", "west", "DeclareWar", { realmId: "north" });
  s = pact(later(s, 5), "east", "north"); // the outsider asks to join
  assert.deepEqual(alliesOf(s, "east"), ["north", "west"]);
  assert.equal(allianceOf(s, "east").members.east.since, hours(5));
  assert.deepEqual(of(s, "AllianceJoined")[0].members, ["east", "north", "west"]);
  no(s, "AllianceFull", "west", "ProposeAlliance", { realmId: "south" });
});

test("no alliance with an enemy of any member, or between two alliances; checked again on acceptance", () => {
  let s = ok(fresh(), "west", "DeclareWar", { realmId: "east" });
  no(s, "AtWar", "west", "ProposeAlliance", { realmId: "east" });
  s = pact(s, "west", "north");
  no(s, "AtWar", "north", "ProposeAlliance", { realmId: "east" });
  s = ok(s, "north", "ProposeAlliance", { realmId: "south" });
  s = ok(s, "south", "DeclareWar", { realmId: "west" });
  no(s, "AtWar", "south", "AcceptAlliance", { proposalId: offerId(s, "alliance") });
  s = pact(s, "east", "south");
  no(s, "BothAllied", "north", "ProposeAlliance", { realmId: "south" });
});

test("a defensive call goes out by itself; whoever accepts defends and draws no further calls", () => {
  let s = pact(pact(fresh(), "west", "north"), "east", "south");
  s = ok(s, "east", "DeclareWar", { realmId: "west" });
  assert.deepEqual(Object.values(s.calls).map((c) => [c.from, c.to, c.enemy, c.defensive]), [["west", "north", "east", true]]);
  const { id: callId } = callOf(s, "north");
  no(s, "UnknownCall", "west", "AnswerCallToArms", { callId, accept: true });
  no(s, "UnknownCall", "north", "AnswerCallToArms", { callId: "call_99", accept: true });
  s = ok(s, "north", "AnswerCallToArms", { callId, accept: true });
  assert.equal(s.relations[pairKey("north", "east")].attacker, "east");
  assert.deepEqual([s.calls, of(s, "CallToArmsAnswered").length], [{}, 1]);
  assert.equal(atWar(s, "south", "north"), false);
});

test("an offensive call may be made in one's own war; joining it attacks, so the victim's allies are called", () => {
  let s = pact(pact(fresh(), "west", "north"), "east", "south");
  no(s, "NotAtWar", "west", "CallToArms", { allyId: "north", enemyId: "east" });
  s = ok(s, "west", "DeclareWar", { realmId: "east" });
  s = ok(s, "south", "AnswerCallToArms", { callId: callOf(s, "south").id, accept: true });
  no(s, "NotAllied", "west", "CallToArms", { allyId: "south", enemyId: "east" });
  s = ok(s, "west", "CallToArms", { allyId: "north", enemyId: "east" });
  no(s, "AlreadyCalled", "west", "CallToArms", { allyId: "north", enemyId: "east" });
  s = ok(s, "north", "AnswerCallToArms", { callId: callOf(s, "north").id, accept: true });
  assert.equal(s.relations[pairKey("north", "east")].attacker, "north");
  assert.deepEqual([callOf(s, "south").enemy, callOf(s, "south").defensive], ["north", true]);
  no(s, "AlreadyAtWar", "west", "CallToArms", { allyId: "north", enemyId: "east" });
});

test("a call is refused, or counts as refused after 24 hours; with the war over it just goes away", () => {
  let s = ok(pact(fresh(), "west", "north"), "east", "DeclareWar", { realmId: "west" });
  const { id: callId } = callOf(s, "north");
  assert.deepEqual(of(ok(s, "north", "AnswerCallToArms", { callId, accept: false }), "CallToArmsDeclined").map((e) => [e.to, e.defensive, e.reason]), [["north", true, "refused"]]);
  assert.deepEqual(of(later(s, D.callHours), "CallToArmsDeclined").map((e) => e.reason), ["noAnswer"]);
  s = peace(s, "west", "east");
  assert.deepEqual(s.calls, {});
  assert.deepEqual(of(later(s, 48), "CallToArmsDeclined"), []);
});

test("a call that no longer stands can't be joined, only declined", () => {
  const s = structuredClone(ok(pact(fresh(), "west", "north"), "east", "DeclareWar", { realmId: "west" }));
  const { id: callId } = callOf(s, "north");
  delete s.relations["east|west"];
  no(s, "CallOver", "north", "AnswerCallToArms", { callId, accept: true });
  ok(s, "north", "AnswerCallToArms", { callId, accept: false });
});

test("a truce spares an ally the call, and he can't be asked", () => {
  let s = ok(fresh(), "north", "DeclareWar", { realmId: "east" });
  s = pact(peace(s, "north", "east"), "west", "north");
  s = ok(s, "east", "DeclareWar", { realmId: "west" });
  assert.deepEqual(s.calls, {});
  no(s, "Truce", "west", "CallToArms", { allyId: "north", enemyId: "east" });
});

test("a separate peace leaves the ally at war and is marked; peace for the alliance ends all its wars", () => {
  let s = ok(pact(fresh(), "west", "north"), "east", "DeclareWar", { realmId: "west" });
  s = ok(s, "north", "AnswerCallToArms", { callId: callOf(s, "north").id, accept: true });
  const alone = peace(s, "north", "east");
  assert.deepEqual([relationStatus(alone, "north", "east"), relationStatus(alone, "west", "east")], ["truce", "war"]);
  assert.deepEqual(of(alone, "PeaceMade")[0].separate, ["north"]);
  const all = peace(s, "east", "west", true);
  assert.deepEqual([relationStatus(all, "north", "east"), relationStatus(all, "west", "east")], ["truce", "truce"]);
  assert.deepEqual(of(all, "PeaceMade").map((e) => e.separate), [[], []]);
});

test("LeaveAlliance: 24 hours' notice, then a truce; new allies only 24 hours later, old ones at once", () => {
  let s = pact(fresh(), "west", "north");
  no(s, "NoAlliance", "east", "LeaveAlliance");
  s = ok(s, "west", "LeaveAlliance");
  no(s, "AlreadyLeaving", "west", "LeaveAlliance");
  assert.deepEqual([of(s, "AllianceNoticeGiven")[0].at, of(s, "AllianceNoticeGiven")[0].oathBroken], [hours(24), false]);
  assert.ok(allied(engine.advanceTo(s, hours(24) - 1), "west", "north"));
  s = later(s, 24);
  assert.deepEqual(s.alliances, {});
  assert.equal(relationStatus(s, "west", "north"), "truce");
  no(s, "Truce", "north", "DeclareWar", { realmId: "west" });
  no(s, "LeftAllianceRecently", "west", "ProposeAlliance", { realmId: "east" });
  no(s, "LeftAllianceRecently", "east", "ProposeAlliance", { realmId: "west" });
  pact(s, "north", "east"); // the one left behind is free
  pact(s, "west", "north");
  pact(later(s, 24), "west", "east");
  assert.equal(relationStatus(engine.advanceTo(s, hours(24 + 72)), "west", "north"), "peace");
});

test("leaving while an ally defends itself in a fresh war is oath-breaking; in his own or an old war it isn't", () => {
  const s = pact(fresh(), "west", "north");
  const broken = (x) => of(ok(x, "west", "LeaveAlliance"), "AllianceNoticeGiven")[0].oathBroken;
  const attacked = ok(s, "east", "DeclareWar", { realmId: "north" });
  assert.equal(broken(attacked), true);
  assert.equal(broken(later(attacked, 23)), true);
  assert.equal(broken(later(attacked, 24)), false);
  assert.equal(broken(ok(s, "north", "DeclareWar", { realmId: "east" })), false);
});

test("ExpelMember: two of three votes; not among two; votes grow old", () => {
  const two = pact(fresh(), "west", "north");
  no(two, "NoMajority", "west", "ExpelMember", { realmId: "north" });
  let s = pact(two, "west", "east");
  no(s, "NotAllied", "west", "ExpelMember", { realmId: "south" });
  s = ok(s, "west", "ExpelMember", { realmId: "east" });
  no(s, "AlreadyVoted", "west", "ExpelMember", { realmId: "east" });
  assert.ok(allied(s, "east", "west"));
  const out = ok(s, "north", "ExpelMember", { realmId: "east" });
  assert.deepEqual(alliesOf(out, "west"), ["north"]);
  assert.deepEqual(of(out, "AllianceLeft").map((e) => [e.realm, e.cause]), [["east", "expelled"]]);
  assert.equal(relationStatus(out, "east", "north"), "truce");
  assert.ok(allied(ok(later(s, D.expelVoteHours), "north", "ExpelMember", { realmId: "east" }), "east", "west"), "the first vote no longer counts");
});

test("a player sees his own offers, calls and alliance matters only", () => {
  let s = ok(pact(fresh(), "west", "north"), "east", "DeclareWar", { realmId: "west" });
  s = ok(s, "west", "ProposePeace", { realmId: "east" });
  s = ok(s, "north", "LeaveAlliance");
  const see = (r) => engine.visibleState(s, `p_${r}`);
  const id = Object.keys(s.alliances)[0];
  assert.deepEqual(["west", "north", "east", "south"].map((r) => [Object.keys(see(r).proposals).length, Object.keys(see(r).calls).length]), [[1, 1], [0, 1], [1, 0], [0, 0]]);
  assert.deepEqual([see("west").alliances[id].members.north.leavesAt, see("south").alliances[id].members.north.leavesAt], [hours(24), null]);
  const types = (r) => see(r).events.map((e) => e.type).filter((t) => ["CalledToArms", "ProposalMade", "AllianceNoticeGiven", "WarDeclared"].includes(t));
  assert.deepEqual(types("south"), ["WarDeclared"]);
  assert.deepEqual(types("west"), ["ProposalMade", "WarDeclared", "CalledToArms", "ProposalMade", "AllianceNoticeGiven"]);
});

// ---- Trust (D-140)

const trust = (s, r) => s.realms[r].trust;
const reasons = (s) => of(s, "TrustChanged").map((e) => [e.realm, e.reason, e.change]);

test("trust starts at 50, none for independents; affinity moves what two realms think of each other", () => {
  const s = fresh();
  assert.deepEqual([trust(s, "west"), trust(s, "minor_fenmoor")], [50, null]);
  const see = (a, b) => trustToward(rules, world, s, a, b);
  assert.deepEqual([see("west", "east"), see("east", "west"), see("west", "north"), see("west", "south"), see("minor_fenmoor", "west")], [35, 35, 60, 50, null]);
  s.realms.west.trust = 95;
  assert.equal(see("west", "north"), 100, "never over 100");
});

test("trust: answering, refusing and ignoring calls to arms", () => {
  const s = ok(pact(fresh(), "west", "north"), "east", "DeclareWar", { realmId: "west" });
  const answer = (x, accept) => ok(x, "north", "AnswerCallToArms", { callId: callOf(x, "north").id, accept });
  assert.deepEqual(reasons(answer(s, true)), [["north", "defensiveCallAnswered", 10]]);
  assert.deepEqual(reasons(answer(s, false)), [["north", "defensiveCallDeclined", -15]]);
  assert.deepEqual(reasons(later(s, 24)), [["north", "defensiveCallDeclined", -15]]);
  const mine = ok(ok(pact(fresh(), "west", "north"), "west", "DeclareWar", { realmId: "east" }), "west", "CallToArms", { allyId: "north", enemyId: "east" });
  assert.deepEqual(reasons(answer(mine, true)), [["north", "offensiveCallAnswered", 5]]);
  assert.deepEqual(reasons(answer(mine, false)), [], "an offensive call may be refused freely");
  assert.deepEqual(reasons(later(mine, 24)), []);
});

test("trust: a separate peace costs 10, peace for the alliance nothing", () => {
  let s = ok(pact(fresh(), "west", "north"), "east", "DeclareWar", { realmId: "west" });
  s = ok(s, "north", "AnswerCallToArms", { callId: callOf(s, "north").id, accept: true });
  assert.equal(trust(peace(s, "north", "east"), "north"), 50);
  assert.equal(trust(peace(s, "north", "east", true), "north"), 60);
});

test("trust: breaking an oath costs 30, and 10 morale in all one's land for 2 days", () => {
  const s = ok(pact(fresh(), "west", "north"), "east", "DeclareWar", { realmId: "north" });
  const b = ok(s, "west", "LeaveAlliance");
  assert.deepEqual(reasons(b), [["west", "oathBroken", -30]]);
  const target = (x) => moraleTarget(rules, world, x, WM).target;
  assert.equal(target(b), target(s) - 10);
  assert.equal(target(later(b, 47)), target(s) - 10);
  assert.equal(target(later(b, 48)), target(s));
  assert.deepEqual(reasons(ok(pact(fresh(), "west", "north"), "west", "LeaveAlliance")), []);
});

test("trust: attacking a former ally right after the truce costs 15; a day later, or anyone else, nothing", () => {
  const s = later(ok(pact(fresh(), "west", "north"), "west", "LeaveAlliance"), 24 + 72);
  assert.deepEqual(reasons(ok(s, "west", "DeclareWar", { realmId: "north" })), [["west", "formerAllyAttacked", -15]]);
  assert.deepEqual(reasons(ok(s, "north", "DeclareWar", { realmId: "west" })), [["north", "formerAllyAttacked", -15]]);
  assert.deepEqual(reasons(ok(later(s, 24), "west", "DeclareWar", { realmId: "north" })), []);
  const old = later(peace(ok(fresh(), "west", "DeclareWar", { realmId: "north" }), "west", "north"), 72);
  assert.deepEqual(reasons(ok(old, "west", "DeclareWar", { realmId: "north" })), []);
});

test("trust: releasing a captive earns 5, razing a province costs 5; it stays within 0 and 100; everyone knows", () => {
  let s = fresh();
  const lord = Object.values(s.characters).find((c) => c.realmId === "east" && c.role === "commander");
  Object.assign(lord, { status: "captured", armyId: null, captivity: { realm: "west", since: 0, ransom: null } });
  s.realms.west.trust = 98;
  s.provinces[WM].captureChoice = { realm: "west", until: hours(24) };
  s = ok(s, "west", "Release", { characterId: lord.id });
  assert.deepEqual(reasons(s), [["west", "captiveReleased", 2]]);
  s = ok(s, "west", "CaptureChoice", { provinceId: WM, option: "raze" });
  assert.deepEqual([trust(s, "west"), reasons(s).at(-1)], [95, ["west", "raze", -5]]);
  const v = engine.visibleState(s, "p_south");
  assert.deepEqual([trust(v, "west"), reasons(v)], [95, reasons(s)]);
});

test("one jump gives the same as small steps, with notices, calls and marches home under way", () => {
  let s = ok(pact(fresh(), "west", "north"), "east", "DeclareWar", { realmId: "west" });
  s = later(ok(s, "west", "Move", { armyId: army(s, "west").id, provinceId: IH }), 20);
  s = ok(peace(s, "west", "east"), "north", "LeaveAlliance");
  s = ok(s, "south", "ProposeAlliance", { realmId: "east" });
  let steps = s;
  for (let i = 0; i < 300; i++) steps = engine.advanceTo(steps, steps.time + minutes(37));
  assert.deepEqual(steps, engine.advanceTo(s, steps.time));
});
