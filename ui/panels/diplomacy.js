// The Diplomacy page of the realm window (M10, GDD §18a, D-145): what waits for an answer, the
// player's alliance, and every realm with its trust, relations, needs and what can be done.
// diplomacyInfo() and diplomacyHtml() are pure; ui/panels/realmPages.js follows the buttons.

import { affinity, allianceOf, alliesOf, atWar, breaksOath, realmProfile, realmRanking, relationStatus, trustToward, warsOf } from "../../engine/index.js";
import { pairKey } from "../../engine/diplomacy.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, hexColor } from "../html.js";
import { goodIconsHtml } from "../parts/goods.js";
import { infoHtml } from "../parts/info.js";
import { icon, shieldIcon, realmShield } from "../parts/icons.js";
import { dipButton, waitingHtml, waitingInfo } from "./offers.js";
import { listed, plural, shortRealmName } from "../format.js";
import { missionHtml, missionOffer } from "./agents.js";
import { refusal } from "./refusal.js";
import { roughHours } from "./routePreview.js";

const ORDER = { war: 0, alliance: 1, truce: 2, peace: 3 };

/** @param {{world: any, engine: any, state: any, playerId: string}} ctx */
export function diplomacyInfo(ctx) {
  const { world, engine, state, playerId } = ctx;
  const { rules } = engine;
  const me = state.players[playerId].realmId;
  const name = (r) => world.realms[r]?.name ?? r;
  /** Another realm in a list: "you" for the player's own. */
  const party = (r) => ({ id: r, name: r === me ? "you" : shortRealmName(name(r)), color: world.realms[r].color });
  const D = rules.data.diplomacy;
  const allies = alliesOf(state, me);
  const alliance = allianceOf(state, me);
  const mine = realmProfile(rules, world, state, me);
  const majors = realmRanking(world, state).filter((r) => r.realmId !== me);
  const why = (type, payload) => refusal(type, payload, ctx)?.reason ?? "";

  const realm = (r) => {
    const id = r.realmId;
    const status = r.fallen ? "peace" : relationStatus(state, me, id);
    const relation = state.relations[pairKey(me, id)];
    const theirs = realmProfile(rules, world, state, id);
    const ruler = state.characters[state.realms[id].rulerId];
    return {
      id, name: name(id), color: world.realms[id].color, status, fallen: r.fallen, provinces: r.provinces, vp: r.vp,
      truceHours: status === "truce" ? Math.max(0, (relation.until - state.time) / MS_PER_HOUR) : 0,
      trust: state.realms[id].trust, toward: trustToward(rules, world, state, id, me), affinity: affinity(world, me, id),
      ruler: ruler?.name ?? "", capital: state.realms[id].capital,
      allies: alliesOf(state, id).map(party),
      enemies: r.fallen ? [] : warsOf(state, id).map(party),
      needs: theirs?.deficits ?? [], plenty: theirs?.surpluses ?? [],
      offersUs: (theirs?.surpluses ?? []).filter((x) => mine?.deficits.includes(x)), wantsOurs: (theirs?.deficits ?? []).filter((x) => mine?.surpluses.includes(x)),
      acts: r.fallen ? null : actions(id, status), survey: r.fallen ? null : missionOffer("survey", id, ctx),
    };
  };
  const actions = (id, status) => {
    if (status === "war") {
      return {
        peace: why("ProposePeace", { realmId: id }), separate: allies.some((a) => atWar(state, a, id)), wide: allies.length > 0,
        calls: allies.map((a) => ({ id: a, name: name(a), blocked: why("CallToArms", { allyId: a, enemyId: id }), forecast: state.callForecasts?.[`${a}|${id}`] ?? null })).filter((c) => !atWar(state, c.id, id)),
      };
    }
    if (status === "alliance") return { trade: true, expel: allies.length > 1 ? why("ExpelMember", { realmId: id }) : null };
    return {
      alliance: why("ProposeAlliance", { realmId: id }), war: why("DeclareWar", { realmId: id }),
      called: alliesOf(state, id).filter((a) => relationStatus(state, a, me) === "peace").map(name),
      former: Boolean(state.relations[pairKey(me, id)]?.formerAllies) && state.time < state.relations[pairKey(me, id)].until + D.formerAllyHours * MS_PER_HOUR,
    };
  };
  return {
    waiting: waitingInfo(ctx),
    trust: state.realms[me].trust,
    needs: mine?.deficits ?? [], plenty: mine?.surpluses ?? [],
    numbers: { truce: D.truceHours, notice: D.leaveNoticeHours, separate: D.trust.changes.separatePeace, oath: D.trust.changes.oathBroken, former: D.trust.changes.formerAllyAttacked, after: D.newAllianceAfterHours },
    alliance: alliance && {
      members: Object.entries(alliance.members).map(([id, m]) => ({ id, name: name(id), short: shortRealmName(name(id)), color: world.realms[id].color, me: id === me, leaves: m.leavesAt === null ? null : Math.max(0, (m.leavesAt - state.time) / MS_PER_HOUR), votes: Object.keys(m.expelVotes).filter((r) => m.expelVotes[r] + D.expelVoteHours * MS_PER_HOUR > state.time).map(name) })),
      limit: world.maxAllianceSize, leave: why("LeaveAlliance", {}), oath: breaksOath(rules, state, me),
    },
    limit: world.maxAllianceSize,
    realms: majors.map(realm).sort((a, b) => Number(a.fallen) - Number(b.fallen) || ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name)),
  };
}

const shield = (color) => `<span class="realm-shield"${hexColor(color) ? ` style="--realm:${color}"` : ""}>${shieldIcon(color)}</span>`;
const STATUS = { war: ["bad", "At war"], alliance: ["good", "Ally"], truce: ["warn", "Truce"], peace: ["muted", "Peace"] };

/** A realm in a list of allies or enemies: its arms and its short name. */
const partyHtml = (r) => `<span class="party"${r.hint ? ` data-hint="${esc(r.hint)}"` : ""}>${realmShield(r.color)}${esc(r.name)}</span>`;
const partiesHtml = (list, none) => (list.length ? `<span class="parties">${list.map(partyHtml).join("")}</span>` : none);

/** The second press: what happens, and the button that does it. */
const confirmHtml = (text, value, yes) => `<div class="confirm"><p>${text}</p><div class="acts">${dipButton("cancel", "Cancel")}${dipButton(value, yes, { cls: "btn-danger" })}</div></div>`;

function allianceHtml(d, v) {
  const a = d.alliance;
  if (!a) {
    return `<section><h3>Your alliance</h3><p class="muted">None. Up to ${d.limit} realms can ally.${infoHtml("Allies share sight and supply, fight together, trade, and win together.")}</p></section>`;
  }
  const rows = a.members.map((m) => `<li>${partyHtml({ ...m, name: m.me ? "you" : m.short, hint: m.name })}${m.leaves === null ? "" : ` <span class="warn">leaves in ${roughHours(m.leaves)}</span>`}${m.votes.length ? ` <span class="warn">Votes to expel: ${esc(listed(m.votes))}</span>` : ""}</li>`).join("");
  const n = d.numbers;
  const leave = v.confirm === "LeaveAlliance"
    ? confirmHtml(`Leave your alliance? You are out in ${n.notice} hours. Your trade contracts end then, and a truce of ${n.truce} hours follows. New allies are possible ${n.after} hours later.${a.oath ? ` <strong class="bad">An ally was just attacked: leaving now breaks your oath and costs ${Math.abs(n.oath)} trust and morale in all your land.</strong>` : ""}`, "LeaveAlliance", "Leave")
    : `<div class="acts">${dipButton("ask:LeaveAlliance", "Leave the alliance", { off: Boolean(a.leave) })}</div>${a.leave && a.members.find((m) => m.me).leaves === null ? `<p class="blocked">${esc(a.leave)}</p>` : ""}`;
  return `<section><h3>Your alliance <span class="muted">${a.members.length} of ${a.limit}</span></h3><ul class="plain parties">${rows}</ul>${leave}</section>`;
}

/** What to expect of an ally one calls to arms, and why (the host works it out, D-337). */
const CALL_CHANCE = { likely: ["good", "will probably come"], unsure: ["muted", "may or may not come"], unlikely: ["warn", "will probably stay out"] };
const CALL_REASON = {
  leader: "your enemy has grown too powerful", word: "it keeps its word", gain: "it hopes to gain by it",
  ownWar: "it has a war of its own", distrust: "it doesn't trust you enough", odds: "your enemy is too strong", blood: "it isn't worth its blood", notOurs: "it sees no gain in this war",
};
const callsHtml = (calls) => calls.filter((c) => !c.blocked && c.forecast).map(({ name, forecast: { chance, reason } }) =>
  `<p class="call-forecast ${CALL_CHANCE[chance][0]}">${esc(name)} ${CALL_CHANCE[chance][1]}: ${CALL_REASON[reason]}.</p>`).join("");

function actionsHtml(r, d, v) {
  const x = r.acts;
  const n = d.numbers;
  if (!x) return `<p class="muted">This realm has fallen.</p>`;
  const reasons = (...list) => [...new Set(list.filter(Boolean))].map((t) => `<p class="blocked">${esc(t)}</p>`).join("");
  if (r.status === "war") {
    return `<div class="acts">${x.wide ? dipButton(`ProposePeace:${r.id}:all`, "Offer peace for all allies", { cls: "", off: Boolean(x.peace) }) : ""}${dipButton(`ProposePeace:${r.id}`, x.wide ? "Offer peace, only you" : "Offer peace", { cls: x.wide ? "btn-secondary" : "", off: Boolean(x.peace), hint: `Peace brings a truce of ${n.truce} hours, and armies in each other's land go home.` })}${
      x.calls.map((c) => dipButton(`CallToArms:${c.id}:${r.id}`, `Call ${c.name} to arms`, { off: Boolean(c.blocked) })).join("")}</div>${reasons(x.peace, ...x.calls.map((c) => c.blocked))}${callsHtml(x.calls)}${x.separate ? `<p class="warn">An ally fights them too: a peace only for you costs ${Math.abs(n.separate)} trust.</p>` : ""}`;
  }
  if (r.status === "alliance") {
    if (v.confirm === `ExpelMember:${r.id}`) return confirmHtml(`Vote to expel ${esc(r.name)}? More than half of all members must vote for it.`, `ExpelMember:${r.id}`, "Vote to expel");
    return `<div class="acts">${dipButton(`trade:${r.id}`, "Trade", { cls: "" })}${x.expel === null ? "" : dipButton(`ask:ExpelMember:${r.id}`, "Vote to expel", { off: Boolean(x.expel) })}</div>${reasons(x.expel)}`;
  }
  if (v.confirm === `DeclareWar:${r.id}`) {
    return confirmHtml(`Declare war on ${esc(r.name)}? It starts at once.${x.called.length ? ` ${esc(listed(x.called))} will be called to ${x.called.length > 1 ? "their" : "its"} defence.` : ""}${x.former ? ` <strong class="bad">You were allies until lately: this costs ${Math.abs(n.former)} trust.</strong>` : ""}`, `DeclareWar:${r.id}`, "Declare war");
  }
  return `<div class="acts">${dipButton(`ProposeAlliance:${r.id}`, "Offer alliance", { cls: "", off: Boolean(x.alliance) })}${dipButton(`ask:DeclareWar:${r.id}`, "Declare war", { off: Boolean(x.war) })}</div>${reasons(x.alliance, x.war)}`;
}

function detailHtml(r, d, v) {
  const bond = r.affinity ? ` <span class="muted">(${r.toward} with you: an old ${r.affinity > 0 ? "friendship" : "grudge"})</span>` : "";
  const match = [r.offersUs.length && `They have what you lack: ${goodIconsHtml(r.offersUs)}`, r.wantsOurs.length && `They lack what you have: ${goodIconsHtml(r.wantsOurs)}`].filter(Boolean).join("<br>");
  const land = `${plural(r.provinces, "province", "provinces")}, ${r.vp} VP`;
  return `<div class="realm-detail"><dl class="facts">${r.ruler ? `<dt>Ruler</dt><dd>${esc(r.ruler)}</dd>` : ""}
<dt>Trust</dt><dd>${r.trust} of 100${bond}</dd><dt>Land</dt><dd>${r.capital ? `<button type="button" class="link" data-go="province:${esc(r.capital)}" data-hint="Show it on the map">${land}</button>` : land}</dd>
<dt>Allies</dt><dd>${partiesHtml(r.allies, "none")}</dd><dt>At war with</dt><dd>${partiesHtml(r.enemies, "nobody")}</dd>
<dt>Lacks</dt><dd>${goodIconsHtml(r.needs)} <span class="plenty"><span class="muted">Plenty of</span> ${goodIconsHtml(r.plenty)}</span></dd></dl>${match ? `<p class="good">${match}</p>` : ""}${v.dipNotice ? `<p class="blocked">${esc(v.dipNotice)}</p>` : ""}${actionsHtml(r, d, v)}${missionHtml(r.survey, v.agentsNotice)}</div>`;
}

/**
 * @param {ReturnType<typeof diplomacyInfo>} d
 * @param {{realm?: string|null, confirm?: string|null, dipNotice?: string}} [v]  realm: the one unfolded
 */
export function diplomacyHtml(d, v = {}) {
  const rows = d.realms.map((r) => {
    const open = r.id === v.realm;
    const [cls, text] = r.fallen ? ["muted", "Fallen"] : STATUS[r.status];
    return `<li data-key="${esc(r.id)}"><button type="button" class="realm-row" data-dip="open:${esc(r.id)}" aria-expanded="${open}">${shield(r.color)}<span class="realm-text"><strong data-hint="${esc(r.name)}">${esc(shortRealmName(r.name))}</strong></span><span class="row-trust muted" data-hint="Their trust in you">${icon("hand")}<span class="sr-only">Trust </span>${r.toward}</span><span class="${cls}">${text}${r.truceHours ? ` ${roughHours(r.truceHours)}` : ""}</span>${icon("chevron", { cls: "chev" })}</button>${open ? detailHtml(r, d, v) : ""}</li>`;
  }).join("");
  return `<div class="court diplomacy">${v.dipNotice && !v.realm ? `<p class="blocked">${esc(v.dipNotice)}</p>` : ""}${waitingHtml(d.waiting)}${allianceHtml(d, v)}
<section id="court-realms"><h3>Realms <span class="muted">trust in you: ${d.trust} of 100</span></h3><p class="needs"><span class="muted">You lack</span> ${goodIconsHtml(d.needs)} <span class="muted">Plenty of</span> ${goodIconsHtml(d.plenty)}</p><ul class="plain realm-list">${rows}</ul></section></div>`;
}
