// What waits for an answer (M10, D-145): calls to arms, offers of peace, alliance and trade, and
// the player's own offers. Shown on the Diplomacy page, its trade part also on the Trade page.
// waitingInfo() and waitingHtml() are pure.

import { alliesOf, dealFairness, fairValues, warsOf } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { listed, shortRealmName, withArticle } from "../format.js";
import { esc } from "../html.js";
import { amountsHtml } from "../parts/goods.js";
import { icon } from "../parts/icons.js";
import { infoHtml } from "../parts/info.js";
import { refusal } from "./refusal.js";
import { roughHours } from "./routePreview.js";

const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
/** "1,050 iron and 3.5 gold" */
export const goodsText = (goods) => Object.entries(goods).map(([r, n]) => `${NUMBER.format(n)} ${r}`).join(" and ");

/** Numbers of goods as the offers write them. */
export const number = (n) => NUMBER.format(n);

/** A deal for the one who sends `give`, in icons: "You give 5 [horse]/h, get 34 [timber]/h". @param {string} rate  "/h" or "" */
export const dealHtml = ({ give, get, days }, rate = days ? "/h" : "") => {
  const side = (goods) => `${amountsHtml(goods, number)}${rate}`;
  const [out, back] = [Object.keys(give).length > 0, Object.keys(get).length > 0];
  return `${out ? `You give ${side(give)}` : ""}${back ? `${out ? ", get" : "A gift: you get"} ${side(get)}` : ""}${days ? ` <span class="muted">for ${days} ${days === 1 ? "day" : "days"}</span>` : ""}`;
};

/** Within this much of the fair rate a deal is called fair. */
const FAIR_BAND = 0.05;

/** @param {number|null} f  dealFairness: what one gets ÷ what one gives */
export function fairnessHtml(f) {
  if (f === null) return "";
  if (Math.abs(f - 1) <= FAIR_BAND) return `<span class="good">A fair deal</span>`;
  const pct = NUMBER.format(Math.round(Math.abs(f - 1) * 100));
  return f > 1 ? `<span class="good">Good for you: ${pct}% above the fair rate</span>` : `<span class="bad">Bad for you: ${pct}% below the fair rate</span>`;
}

const ACCEPT = { peace: "AcceptPeace", alliance: "AcceptAlliance", trade: "AcceptTrade" };

/** Whom one would be allied with too by joining `from`, and the wars of all of them that aren't one's own yet. */
function tiesOf({ world, state }, me, from) {
  const mine = new Set([me, ...alliesOf(state, me)]), fighting = new Set(warsOf(state, me));
  const others = alliesOf(state, from).filter((r) => !mine.has(r)), side = [from, ...others];
  const names = (ids) => ids.map((r) => withArticle(shortRealmName(world.realms[r]?.name ?? r)));
  const foes = [...new Set(side.flatMap((r) => warsOf(state, r)))].filter((r) => !fighting.has(r));
  return { others: names(others), foes: names(foes) };
}

/** What an offer of alliance brings with it. */
function tiesHtml(t) {
  const also = t.others.length ? `You would be allied with ${esc(listed(t.others))} too. ` : "";
  const wars = t.foes.length ? `${t.others.length ? "They fight" : "They are at war with"} ${esc(listed(t.foes))}${infoHtml("Joining doesn't put you at war, but your new allies may call you to arms.")}` : "At war with nobody.";
  return `<p class="muted">${also}${wars}</p>`;
}

/** @param {{world: any, engine: any, state: any, playerId: string}} ctx */
export function waitingInfo(ctx) {
  const { world, engine, state, playerId } = ctx;
  const me = state.players[playerId].realmId;
  const name = (r) => world.realms[r]?.name ?? r;
  const left = (x) => Math.max(0, (x.until - state.time) / MS_PER_HOUR);
  const T = engine.rules.data.diplomacy.trust.changes;
  const offer = (o) => {
    const incoming = o.to === me;
    const deal = o.kind === "trade" && { give: incoming ? o.get : o.give, get: incoming ? o.give : o.get, days: o.days };
    return {
      id: o.id, kind: o.kind, incoming, realm: incoming ? o.from : o.to, name: name(incoming ? o.from : o.to), wide: o.alliance === true, hours: left(o), deal,
      ties: incoming && o.kind === "alliance" ? tiesOf(ctx, me, o.from) : null,
      fairness: deal ? dealFairness(fairValues(engine.rules, world), deal) : null,
      accept: ACCEPT[o.kind], blocked: incoming ? refusal(ACCEPT[o.kind], { proposalId: o.id }, ctx)?.reason ?? "" : "",
    };
  };
  const call = (c) => ({
    id: c.id, incoming: c.to === me, from: name(c.from), to: name(c.to), enemy: name(c.enemy), defensive: c.defensive, hours: left(c),
    gain: c.defensive ? T.defensiveCallAnswered : T.offensiveCallAnswered, cost: c.defensive ? T.defensiveCallDeclined : 0,
    blocked: c.to === me ? refusal("AnswerCallToArms", { callId: c.id, accept: true }, ctx)?.reason ?? "" : "",
  });
  const offers = Object.values(state.proposals).map(offer);
  return { calls: Object.values(state.calls).map(call), offers: [...offers.filter((o) => o.incoming), ...offers.filter((o) => !o.incoming)] };
}

/** Things that need the player's answer now. */
export const answersDue = (w) => w.calls.filter((c) => c.incoming).length + w.offers.filter((o) => o.incoming).length;

export const dipButton = (value, text, { cls = "btn-secondary", off = false, hint = "" } = {}) => `<button type="button" class="btn ${cls}" data-dip="${esc(value)}"${hint ? ` data-hint="${esc(hint)}"` : ""}${off ? " disabled" : ""}>${esc(text)}</button>`;

const OFFERS = {
  peace: (o) => (o.wide ? `offers peace between both alliances` : `offers peace`),
  alliance: () => "offers an alliance",
  trade: () => "offers a trade",
};
const SENT = {
  peace: (o) => (o.wide ? "Peace between both alliances" : "Peace"), alliance: () => "An alliance", trade: () => "A trade",
};

function callHtml(c) {
  const time = `<span class="muted">${roughHours(c.hours)} left</span>`;
  if (!c.incoming) return `<li class="waiting" data-key="${esc(c.id)}">${icon("clock")}<div><strong>${esc(c.to)}</strong> is called to arms against ${esc(c.enemy)}. ${time}</div></li>`;
  const what = c.defensive ? `${esc(c.enemy)} has attacked your ally ${esc(c.from)}.` : `Your ally ${esc(c.from)} asks you to join the war against ${esc(c.enemy)}.`;
  return `<li class="waiting urgent" data-key="${esc(c.id)}">${icon("swords")}<div><strong>Call to arms</strong> ${time}<p>${what}</p>
<p class="muted">Join: war at once, +${c.gain} trust. Decline${c.cost ? ` or no answer: −${Math.abs(c.cost)} trust` : ": costs nothing"}.</p>${c.blocked ? `<p class="blocked">${esc(c.blocked)}</p>` : ""}
<div class="acts">${dipButton(`AnswerCallToArms:${c.id}:yes`, "Join the war", { cls: "", off: Boolean(c.blocked) })}${dipButton(`AnswerCallToArms:${c.id}:no`, "Decline")}</div></div></li>`;
}

function offerHtml(o) {
  const time = `<span class="muted">${roughHours(o.hours)} left</span>`;
  const deal = o.deal ? `<p>${dealHtml(o.deal)}</p>${o.incoming ? `<p>${fairnessHtml(o.fairness)}</p>` : ""}` : "";
  const glyph = icon({ peace: "hand", alliance: "shield", trade: "scales" }[o.kind]);
  if (!o.incoming) {
    return `<li class="waiting" data-key="${esc(o.id)}">${glyph}<div><strong>${SENT[o.kind](o)}</strong> offered to ${esc(o.name)}. ${time}${deal}<div class="acts">${dipButton(`DeclineProposal:${o.id}`, "Take it back")}</div></div></li>`;
  }
  return `<li class="waiting" data-key="${esc(o.id)}">${glyph}<div><strong>${esc(o.name)}</strong> ${OFFERS[o.kind](o)}. ${time}${deal}${o.ties ? tiesHtml(o.ties) : ""}${o.blocked ? `<p class="blocked">${esc(o.blocked)}</p>` : ""}
<div class="acts">${dipButton(`${o.accept}:${o.id}`, "Accept", { cls: "", off: Boolean(o.blocked) })}${dipButton(`DeclineProposal:${o.id}`, "Decline")}</div></div></li>`;
}

/**
 * @param {ReturnType<typeof waitingInfo>} w
 * @param {{only?: string}} [o]  only offers of this kind, and no calls
 */
export function waitingHtml(w, { only = "" } = {}) {
  const rows = [...(only ? [] : w.calls.map(callHtml)), ...w.offers.filter((o) => !only || o.kind === only).map(offerHtml)];
  return rows.length ? `<section><h3>Waiting for an answer</h3><ul class="plain">${rows.join("")}</ul></section>` : "";
}
