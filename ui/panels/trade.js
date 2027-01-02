// The Trade page of the realm window (M10, GDD §18a, D-145): an offer builder with the fair rate
// and the route, the contracts, and goods on their way. tradeInfo() and tradeHtml() are pure; what
// the player is choosing is selection.trade. ui/panels/realmPages.js follows the buttons.

import { alliesOf, dealFairness, fairPrice, fairValues, hindranceText, realmProfile, routeHindrance, tradeRoute } from "../../engine/index.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "../html.js";
import { amountsHtml, goodIconsHtml } from "../parts/goods.js";
import { infoHtml } from "../parts/info.js";
import { icon, resourceIcon, realmShield } from "../parts/icons.js";
import { dealHtml, fairnessHtml, goodsText, number, waitingHtml, waitingInfo } from "./offers.js";
import { listed, shortRealmName } from "../format.js";
import { refusal } from "./refusal.js";
import { roughHours } from "./routePreview.js";

/** What − and + change an amount by, and what an offer starts with: whole goods, or goods per hour. */
const ONCE = { small: 10, big: 100, start: 100, min: 1, digits: 0 };
const HOURLY = { small: 0.1, big: 1, start: 5, min: 0.1, digits: 1 };
const scale = (contract) => (contract ? HOURLY : ONCE);
const round = (n, s) => Math.max(s.min, Number(n.toFixed(s.digits)));
const START_DAYS = 4;

/** A fresh offer: null means "what fits best". */
export const newDraft = (to = null) => ({ to, contract: false, days: START_DAYS, give: null, get: null, giveN: null, getN: null });

/** The best swap by what both realms have and lack: what we have more of than they, and the other way round. */
function suggest(resources, ours, theirs) {
  if (!ours || !theirs) return { give: resources[0], get: resources[1] };
  const edge = (r) => (ours.relative[r] + 0.01) / (theirs.relative[r] + 0.01);
  const sorted = [...resources].sort((a, b) => edge(b) - edge(a));
  return { give: sorted[0], get: sorted.at(-1) };
}

/** The offer on the table with every choice filled in. `get: ""` is a gift. */
export function offerOnTable(ctx, draft) {
  const { world, engine, state, playerId } = ctx;
  const { rules } = engine;
  const me = state.players[playerId].realmId;
  const allies = alliesOf(state, me);
  const to = allies.includes(draft.to) ? draft.to : allies[0] ?? null;
  if (!to) return null;
  const { resources, maxContractDays } = rules.data.economy.trade;
  const best = suggest(resources, realmProfile(rules, world, state, me), realmProfile(rules, world, state, to));
  const give = draft.give ?? (draft.get === best.give ? best.get : best.give);
  const get = draft.get ?? (give === best.get ? best.give : best.get);
  const s = scale(draft.contract);
  const stock = state.realms[me].resources[give] ?? 0;
  const giveN = draft.giveN ?? round(draft.contract ? s.start : Math.min(s.start, Math.floor(stock)), s);
  const values = fairValues(rules, world);
  const fair = get ? round(fairPrice(values, { [give]: giveN }, get), s) : 0;
  const getN = get ? draft.getN ?? fair : 0;
  const days = draft.contract ? Math.min(maxContractDays, Math.max(1, draft.days)) : null;
  const deal = { give: { [give]: giveN }, get: get ? { [get]: getN } : {}, days };
  return { to, give, get, giveN, getN, fair, days, deal, fairness: dealFairness(values, deal), payload: { realmId: to, give: deal.give, ...(get && { get: deal.get }), ...(days && { days }) } };
}

/** Change the draft by one press; the amounts are those on the table. */
export function changeDraft(ctx, draft, what, value) {
  const now = offerOnTable(ctx, draft);
  const s = scale(draft.contract);
  if (what === "to") return newDraft(value);
  if (!now) return draft;
  if (what === "kind") return { ...draft, contract: value === "contract", giveN: null, getN: null };
  if (what === "days") return { ...draft, days: now.days + Number(value) };
  // The same goods can't go both ways: the other side takes what this one leaves.
  if (what === "give") return { ...draft, give: value, get: value === now.get ? now.give : now.get, giveN: null, getN: null };
  if (what === "get") return { ...draft, get: value, give: value === now.give ? now.get || null : now.give, giveN: value === now.give ? null : draft.giveN, getN: null };
  if (what === "giveN") return { ...draft, giveN: round(now.giveN + Number(value), s) };
  if (what === "getN") return { ...draft, getN: round(now.getN + Number(value), s) };
  if (what === "fair") return { ...draft, getN: null };
  return draft;
}

/**
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @param {ReturnType<typeof newDraft>} draft
 */
export function tradeInfo(ctx, draft) {
  const { world, engine, state, playerId } = ctx;
  const { rules } = engine;
  const me = state.players[playerId].realmId;
  const T = rules.data.economy.trade;
  const name = (r) => world.realms[r]?.name ?? r;
  const place = (pid) => world.provinces[pid]?.name ?? pid;
  const table = offerOnTable(ctx, draft);
  const route = table && tradeRoute(rules, world, state, me, table.to);
  const theirs = table && realmProfile(rules, world, state, table.to);
  const until = (at) => Math.max(0, (at - state.time) / MS_PER_HOUR);
  const mine = (x) => (x.from === me ? { realm: name(x.to), give: x.give, get: x.get } : { realm: name(x.from), give: x.get, get: x.give });
  /** What is in the way to an ally for now, in words. */
  const hindered = (other) => hindranceText(world, routeHindrance(rules, world, state, me, other));
  const shipments = Object.values(state.shipments).sort((a, b) => a.arriveAt - b.arriveAt);
  return {
    allies: alliesOf(state, me).map((id) => ({ id, name: name(id), short: shortRealmName(name(id)), color: world.realms[id].color })), table, contract: draft.contract,
    partner: table && name(table.to), needs: theirs?.deficits ?? [], plenty: theirs?.surpluses ?? [],
    stock: state.realms[me].resources, resources: T.resources, shipmentHours: T.shipmentHours, maxDays: T.maxContractDays, longDays: T.longContractDays,
    trust: rules.data.diplomacy.trust.changes.contractKept,
    route: route && { ...route, text: routeText(world, route), harbours: route.harbours.map((id) => ({ id, name: place(id) })) },
    hindered: table && !route ? hindered(table.to) : "",
    blocked: table ? refusal("ProposeTrade", table.payload, ctx)?.reason ?? "" : "",
    waiting: waitingInfo(ctx),
    contracts: Object.values(state.trades).map((t) => ({
      ...mine(t), id: t.id, days: (t.left * T.shipmentHours * MS_PER_HOUR) / MS_PER_DAY, suspended: t.suspended !== null, hindered: t.suspended === null ? "" : hindered(t.from === me ? t.to : t.from), short: t.short,
      next: shipments.find((s) => s.tradeId === t.id && s.to === me)?.arriveAt ?? null, missed: Object.values(t.missed).reduce((a, b) => a + b, 0),
    })).map((t) => ({ ...t, next: t.next === null ? null : until(t.next) })),
    shipments: shipments.filter((s) => !s.tradeId).map((s) => ({ id: s.id, incoming: s.to === me, realm: name(s.to === me ? s.from : s.to), goods: s.goods, hours: until(s.arriveAt), raided: Boolean(s.raided?.length) })),
  };
}

/** The way in words: "By land through Lombardy, by sea from Venice to Zara across the Upper Adriatic and the Lower Adriatic". */
function routeText(world, route) {
  const name = (pid) => world.provinces[pid]?.name ?? pid;
  const sea = route.sea.map(([a, b], i) => {
    const zones = (route.lanes?.[i] ?? []).map((z) => world.seas.zones[z]?.name).filter(Boolean).map((n) => `the ${n}`);
    const long = (route.lanes?.[i] ?? []).map((z, k, all) => world.seas.zones[z]?.lanes.find((l) => l.id === all[k + 1])?.name).find(Boolean);
    return `by sea from ${name(a)} to ${name(b)}${long ? `, the long way ${long},` : ""}${zones.length ? ` across ${listed(zones)}` : ""}`;
  });
  const ports = route.sea.flat();
  const land = route.path.slice(1, -1).filter((pid) => !ports.includes(pid)).map(name);
  const parts = [land.length ? `by land through ${listed(land)}` : sea.length ? "" : "by land", ...sea].filter(Boolean).join(", ");
  return parts.charAt(0).toUpperCase() + parts.slice(1);
}

const press = (value, html, { cls = "btn-secondary", off = false, on = null, name = "" } = {}) =>
  `<button type="button" class="btn ${cls}" data-trade="${esc(value)}"${name ? ` aria-label="${esc(name)}"` : ""}${on === null ? "" : ` aria-pressed="${on}"`}${off ? " disabled" : ""}>${html}</button>`;

function sideHtml(side, t, title, note) {
  const chosen = t.table[side];
  const s = scale(t.contract);
  const n = t.table[`${side}N`];
  const goods = t.resources.map((r) => press(`${side}:${r}`, resourceIcon(r), { cls: "btn-secondary btn-icon", on: r === chosen, name: label(r) })).join("");
  const none = side === "get" ? press("get:", "Nothing", { on: !chosen }) : "";
  const amount = chosen ? `<div class="amount">${press(`${side}N:-${s.big}`, `−${s.big}`)}${press(`${side}N:-${s.small}`, `−${s.small}`)}<strong>${esc(goodsText({ [chosen]: n }))}${t.contract ? `<span class="muted"> per hour</span>` : ""}</strong>${press(`${side}N:${s.small}`, `+${s.small}`)}${press(`${side}N:${s.big}`, `+${s.big}`)}</div>` : "";
  return `<div class="trade-side"><h4>${title} <span class="muted">${note}</span></h4><div class="goods" role="group" aria-label="${title}">${goods}${none}</div>${amount}</div>`;
}

function routeHtml(t) {
  if (!t.route) return `<p class="blocked">No open route to ${esc(t.partner)}${t.hindered ? `: ${esc(t.hindered)}` : ""}${infoHtml("Goods go from capital to capital, through your own and allied land, or by sea from Port to Port. Independent harbours nobody besieges let goods through for a toll.")}</p>`;
  const lost = Math.round(t.route.loss * 1000) / 10;
  const one = t.route.harbours.length === 1;
  const toll = t.route.harbours.length ? ` ${listed(t.route.harbours.map((h) => h.name))} ${one ? "is" : "are"} independent and ${one ? "takes" : "take"} a toll of ${Math.round(t.route.toll * 100)}%, counted in the loss. Your own or an ally's Port would save it.` : "";
  return `<p class="trade-way">${icon(t.route.sea.length ? "anchor" : "road")} ${roughHours(t.route.hours)}, ${Math.round(t.route.km)} km${lost ? ` · <strong>${lost}% lost</strong>` : ""}${infoHtml(`${t.route.text}.${toll}`)}</p>`;
}

/** What each side has in the end. */
function outcomeHtml(t) {
  const { deal, days } = t.table;
  if (!t.route) return "";
  const kept = 1 - t.route.loss;
  const total = days ? days * 24 : 1;
  const times = (goods, k) => Object.fromEntries(Object.entries(goods).map(([r, n]) => [r, t.contract ? n * k : Math.round(n * k)]));
  const back = Object.keys(deal.get).length > 0;
  const each = days ? `Goods leave every ${t.shipmentHours} hours: ${goodsText(times(deal.give, t.shipmentHours))} each time.${days >= t.longDays && back ? ` Kept to the end, it earns you both ${t.trust} trust.` : ""}` : "";
  const sum = (goods) => amountsHtml(times(goods, total * kept), number);
  return `<p class="outcome"><span class="muted">${days ? `In ${days} ${days === 1 ? "day" : "days"}` : "On arrival"}</span> They get ${sum(deal.give)}${back ? ` · You get ${sum(deal.get)}` : ""}${infoHtml(`After what is lost on the way. ${each}`.trim())}</p>`;
}

function builderHtml(t, v) {
  const x = t.table;
  const partners = t.allies.length > 1 ? `<div class="acts" role="group" aria-label="Partner">${t.allies.map((a) => press(`to:${a.id}`, `${realmShield(a.color)}${esc(a.short)}`, { on: a.id === x.to })).join("")}</div>` : "";
  const days = t.contract ? `<div class="amount">${press("days:-1", icon("minus"), { off: x.days <= 1, name: "One day less" })}<strong>${x.days} ${x.days === 1 ? "day" : "days"}</strong>${press("days:1", icon("plus"), { off: x.days >= t.maxDays, name: "One day more" })}</div>` : "";
  const why = v.tradeNotice || (t.route ? t.blocked : "");
  const have = `of ${goodsText({ [x.give]: Math.floor(t.stock[x.give] ?? 0) })}`;
  return `<section><h3>New trade${partners ? "" : ` <span class="muted">with ${esc(t.partner)}</span>`}</h3>${partners}<p class="needs"><span class="muted">They lack</span> ${goodIconsHtml(t.needs)} <span class="muted">Plenty of</span> ${goodIconsHtml(t.plenty)}</p>${routeHtml(t)}
<div class="acts" role="group" aria-label="Kind of trade">${press("kind:once", "One delivery", { on: !t.contract })}${press("kind:contract", "Contract", { on: t.contract })}</div>${days}
${sideHtml("give", t, "You give", esc(have))}${sideHtml("get", t, "You get", x.get ? `fair: ${esc(goodsText({ [x.get]: x.fair }))}` : "a gift needs no answer")}
<div class="deal"><p>${fairnessHtml(x.fairness)}</p>${x.get && x.getN !== x.fair ? press("fair", "Fair price") : ""}</div>${outcomeHtml(t)}${why ? `<p class="blocked">${esc(why)}</p>` : ""}
<div class="acts">${press("send", x.get ? "Send offer" : "Send gift", { cls: "", off: Boolean(t.blocked) })}</div></section>`;
}

function contractsHtml(t) {
  const rows = t.contracts.map((c) => {
    const state = c.suspended ? `<span class="blocked">Suspended: no open route${c.hindered ? `: ${esc(c.hindered)}` : ""}${infoHtml("Lost land, a siege or a blockade is in the way. It goes on when there is a route again.")}</span>`
      : c.short ? `<span class="blocked">Last shipment missed: not enough goods</span>`
        : c.next === null ? "" : `<span class="muted">Next goods arrive in ${roughHours(c.next)}</span>`;
    return `<li class="waiting" data-key="${esc(c.id)}">${icon("scales")}<div><strong>${esc(c.realm)}</strong> <span class="muted">${roughHours(c.days * 24)} to go${c.missed ? `, ${c.missed} missed` : ""}</span><p>${dealHtml({ give: c.give, get: c.get, days: 0 }, "/h")}</p>${state ? `<p>${state}</p>` : ""}<div class="acts">${press(`CancelTrade:${c.id}`, "End contract")}</div></div></li>`;
  });
  return rows.length ? `<section><h3>Contracts</h3><ul class="plain">${rows.join("")}</ul></section>` : "";
}

function shipmentsHtml(t) {
  const rows = t.shipments.map((s) => `<li data-key="${esc(s.id)}">${amountsHtml(s.goods, (n) => number(Math.round(n)))} ${s.incoming ? "from" : "to"} ${esc(s.realm)} <span class="muted">in ${roughHours(s.hours)}</span>${s.raided ? ` <span class="blocked">Raiders took part of it.</span>` : ""}</li>`);
  return rows.length ? `<section><h3>On the way</h3><ul class="plain members">${rows.join("")}</ul></section>` : "";
}

/**
 * @param {ReturnType<typeof tradeInfo>} t
 * @param {{tradeNotice?: string}} [v]
 */
export function tradeHtml(t, v = {}) {
  const body = t.table ? builderHtml(t, v)
    : `<section><h3>Trade</h3><p>Only allies trade with each other, and you have none.</p><div class="acts"><button type="button" class="btn" data-dip="page:diplomacy">Find an ally</button></div></section>`;
  return `<div class="court trade">${waitingHtml(t.waiting, { only: "trade" })}${body}${contractsHtml(t)}${shipmentsHtml(t)}</div>`;
}
