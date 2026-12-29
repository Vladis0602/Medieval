// Captives on screen (M8, D-131): the captives you hold and what can be done with them, and the
// ransom of your own lords held by others. Both are shown at court (ui/panels/court.js).
// captivesInfo() and captiveHtml() are pure; what the player is choosing lives in the selection.

import { captivesFrom, captivesHeldBy, defaultRansom } from "../../engine/index.js";
import { esc, label } from "../html.js";
import { wholeNumber } from "../format.js";
import { icon } from "../parts/icons.js";
import { personHtml } from "../parts/people.js";

/** A press on − or + changes the price by this share of the default price. */
const PRICE_STEP = 0.25;

/** "2,800 gold" */
const goldText = (n) => `${wholeNumber(n)} gold`;

/**
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function captivesInfo({ world, engine, state, playerId }) {
  const { rules } = engine;
  const me = state.players[playerId].realmId;
  const realm = (id) => world.realms[id]?.name ?? id;
  const K = rules.data.traits.captivity;
  const facts = (c) => ({ id: c.id, name: c.name, role: c.role, age: c.age, color: world.realms[c.realmId]?.color, martial: c.martial, ransom: c.captivity.ransom, usual: defaultRansom(rules, c) });
  return [
    ...captivesFrom(state, me).map((c) => ({ ...facts(c), held: false, other: realm(c.captivity.realm), short: (state.realms[me].resources.gold ?? 0) < (c.captivity.ransom ?? 0) })),
    ...captivesHeldBy(state, me).map((c) => ({
      ...facts(c), held: true, other: realm(c.realmId), most: defaultRansom(rules, c) * K.maxRansomMultiple, ruler: c.role === "ruler",
      release: K.released, execute: K.executed, vengeance: K.vengeance,
    })),
  ];
}

/** Does something wait for the player's decision? */
export const captiveWaits = (c) => (c.held ? c.ransom === null : c.ransom !== null);

/** The price on the − / + control: what the player has set, else what is asked, else the usual one. */
function askPrice(c, asks = {}) {
  return Math.min(c.most, Math.max(1, asks[c.id] ?? c.ransom ?? c.usual));
}

const btn = (attrs, text, { cls = "btn-secondary", off = false } = {}) => `<button type="button" class="btn ${cls}" ${attrs}${off ? " disabled" : ""}>${text}</button>`;

function heldHtml(c, { asks = {}, executing = null }) {
  if (executing === c.id) {
    const { execute: x, vengeance: v } = c;
    return `<p>Execute ${esc(c.name)}? Morale in your land heads ${Math.abs(x.moraleAdd)} lower for ${x.days} days, and ${esc(c.other)} deals ${Math.round(v.damagePct * 100)}% more damage for ${v.days} days.${c.ruler ? ` A ruler's death also throws ${esc(c.other)} into a succession crisis.` : ""}</p>
<div class="captive-acts">${btn(`data-captive="cancel:${esc(c.id)}"`, "Cancel")}${btn(`data-captive="Execute:${esc(c.id)}"`, "Execute", { cls: "btn-danger" })}</div>`;
  }
  const price = askPrice(c, asks);
  const step = Math.round(c.usual * PRICE_STEP);
  const to = (n) => `data-captive="price:${esc(c.id)}:${n}"`;
  return `<p>${c.ransom === null ? "No ransom asked yet." : `You ask ${goldText(c.ransom)}. ${esc(c.other)} hasn't paid.`}</p>
<div class="captive-price">${btn(`${to(price - step)} aria-label="Ask less"`, icon("minus"), { off: price - step < step })}<strong>${goldText(price)}</strong>${btn(`${to(price + step)} aria-label="Ask more"`, icon("plus"), { off: price + step > c.most })}${
  btn(`data-captive="Ransom:${esc(c.id)}:${price}"`, c.ransom === null ? "Ask ransom" : "Change", { cls: "", off: price === c.ransom })}</div>
<div class="captive-acts">${btn(`data-captive="Release:${esc(c.id)}"`, "Release")}${btn(`data-captive="execute:${esc(c.id)}"`, "Execute…")}</div>
<p class="muted">Release: morale in your land heads ${c.release.moraleAdd} higher for ${c.release.days} days.</p>`;
}

/** What an own lord's captor asks, and the button that pays it. */
export function paymentHtml(c) {
  if (c.ransom === null) return `<p>${esc(c.other)} asks no ransom for now.</p>`;
  return `<div class="captive-price"><strong>${goldText(c.ransom)}</strong>${btn(`data-captive="Ransom:${esc(c.id)}:${c.ransom}"`, "Pay ransom", { cls: "", off: c.short })}</div>${c.short ? `<p class="blocked">Not enough gold</p>` : ""}`;
}

/**
 * One captive in the list.
 * @param {ReturnType<typeof captivesInfo>[number]} c
 * @param {{asks?: Record<string, number>, executing?: string|null}} v
 */
export function captiveHtml(c, v) {
  return `<li class="captive" data-key="${esc(c.id)}">${personHtml(c, { captive: true, color: c.color })}<div><strong>${esc(c.name)}</strong> <span class="muted">martial ${c.martial}</span>
<p class="muted">${c.held ? `${label(c.role)} of ${esc(c.other)}, your captive` : `Your ${c.role}, held by ${esc(c.other)}`}</p>${c.held ? heldHtml(c, v) : paymentHtml(c)}</div></li>`;
}

/**
 * Follow a press at court: about a captive, or appointing a commander.
 * @param {HTMLElement} button
 * @param {{selection: any, orders: {button: (type: string, value: string) => void}, refresh: () => void}} o
 * @returns {boolean} it was one of these buttons
 */
export function pressCourt(button, { selection, orders, refresh }) {
  if (button.hasAttribute("data-court-appoint")) { orders.button("AppointCommander", "court"); return true; }
  const value = button.dataset.captive;
  if (!value) return false;
  const [what, id, gold] = value.split(":");
  if (what === "price") selection.asks[id] = Number(gold);
  else {
    selection.executing = what === "execute" ? id : null;
    if (!["execute", "cancel"].includes(what)) {
      delete selection.asks[id];
      orders.button(what, gold ? `${id}:${gold}` : id);
    }
  }
  refresh();
  return true;
}
