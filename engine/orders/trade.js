// Trade between allies (M10, GDD §18a, D-142). Routes: engine/trade.js. Numbers: economy.json `trade`.
//
//   ProposeTrade {realmId, give?, get?, days?}   goods {resource: amount}. Without days: one
//       shipment each way. With days: a contract, amounts per game hour. Asking for nothing is a
//       gift: it needs no consent and starts at once.
//   AcceptTrade {proposalId}    (DeclineProposal refuses it or takes it back, engine/orders/diplomacy.js)
//   CancelTrade {tradeId}       either side ends a contract; what is on its way still arrives
//
// Goods leave the sender's stock when they depart and reach the other's, less the carriage loss,
// when the caravan arrives (state.shipments). What is on the way arrives even if the route is cut.
//
// A contract (state.trades) sends both sides' goods every shipmentHours. If either side can't pay,
// neither sends and that shipment is lost. While there is no open route it is suspended and its
// remaining shipments wait. It ends when all are sent, when cancelled, or when the realms are no
// longer allies. A long one kept to the end earns both sides trust (engine/trust.js).

import { allied } from "../diplomacy.js";
import { MS_PER_HOUR } from "../time.js";
import { hindranceText, routeHindrance, routeOpen, tradeRoute } from "../trade.js";
import { changeTrust } from "../trust.js";
import { NO_OFFER, dropOffer, nameOf, offer, offerTo, otherRealm } from "./diplomacy.js";
import { reject } from "./validate.js";

const T = (ctx) => ctx.rules.data.economy.trade;
const times = (goods, n) => Object.fromEntries(Object.entries(goods).map(([r, x]) => [r, x * n]));

/** What a realm lacks of these goods now; nothing when its stock is unknown (a player's view: the host's check of the real state decides). */
function lacking(state, realm, goods) {
  const { resources } = state.realms[realm];
  return resources ? Object.entries(goods).filter(([r, n]) => (resources[r] ?? 0) < n).map(([r]) => r) : [];
}

/** The goods of one departure: the whole deal, or a contract's share of it. */
const batch = (ctx, goods, days) => (days ? times(goods, T(ctx).shipmentHours) : goods);

/** Can these two trade now, and has each what it must send first? */
function checkDeal(state, ctx, from, to, { give, get, days }) {
  const other = from === ctx.player.realmId ? to : from;
  if (!allied(state, from, to)) return reject("NotAllied", `Only allies can trade, and ${nameOf(ctx, other)} is not your ally`);
  if (days && Object.values(state.trades).filter((t) => [t.from, t.to].includes(from) && [t.from, t.to].includes(to)).length >= T(ctx).maxContractsPerPair) {
    return reject("TooManyContracts", `You have ${T(ctx).maxContractsPerPair} contracts with ${nameOf(ctx, other)} already`);
  }
  if (!tradeRoute(ctx.rules, ctx.world, state, from, to)) {
    const why = hindranceText(ctx.world, routeHindrance(ctx.rules, ctx.world, state, from, to));
    return reject("NoRoute", `No open route to ${nameOf(ctx, other)}: ${why || "it must run through your own and allied land, or by sea from Port to Port"}`);
  }
  for (const [realm, goods] of [[from, give], [to, get]]) {
    // What an ally has in store is his secret until the deal needs it.
    if (realm !== ctx.player.realmId && ctx.order.type !== "AcceptTrade") continue;
    const short = lacking(state, realm, batch(ctx, goods, days));
    if (short.length) return realm === ctx.player.realmId ? reject("NotEnoughResources", `Not enough ${short.join(", ")}`) : reject("TheyLackGoods", `${nameOf(ctx, realm)} doesn't have the goods now`);
  }
  return null;
}

const terms = ({ give = {}, get = {}, days = null }) => ({ give: { ...give }, get: { ...get }, days });

function validatePropose(state, order, ctx) {
  const me = ctx.player.realmId;
  const to = order.payload.realmId;
  const deal = terms(order.payload);
  const goods = [...Object.keys(deal.give), ...Object.keys(deal.get)];
  if (!goods.length) return reject("BadPayload", "A trade needs goods");
  const odd = goods.find((r) => !T(ctx).resources.includes(r));
  if (odd) return reject("NotTradable", `${odd} can't be traded`);
  if (new Set(goods).size !== goods.length) return reject("SameResource", "Both sides can't send the same resource");
  if (deal.days !== null && deal.days > T(ctx).maxContractDays) return reject("TooLong", `A contract lasts at most ${T(ctx).maxContractDays} days`);
  const bad = otherRealm(state, ctx, to) ?? checkDeal(state, { ...ctx, order }, me, to, deal);
  if (bad) return bad;
  if (Object.keys(deal.get).length && Object.values(state.proposals).some((o) => o.kind === "trade" && o.from === me && o.to === to)) {
    return reject("AlreadyProposed", `${nameOf(ctx, to)} hasn't answered your last offer yet`);
  }
  return null;
}

function applyPropose(draft, order, ctx) {
  const deal = terms(order.payload);
  if (Object.keys(deal.get).length) offer(draft, ctx, "trade", order.payload.realmId, deal);
  else strike(draft, ctx, ctx.player.realmId, order.payload.realmId, deal);
}

function validateAccept(state, order, ctx) {
  const o = offerTo(state, order, ctx, "trade");
  return o ? checkDeal(state, { ...ctx, order }, o.from, o.to, o) : NO_OFFER;
}

function applyAccept(draft, order, ctx) {
  const o = draft.proposals[order.payload.proposalId];
  dropOffer(draft, ctx, o);
  strike(draft, ctx, o.from, o.to, terms(o));
}

function validateCancel(state, order, ctx) {
  const { tradeId } = order.payload;
  const t = Object.hasOwn(state.trades, tradeId) ? state.trades[tradeId] : null;
  return t && [t.from, t.to].includes(ctx.player.realmId) ? null : reject("UnknownTrade", "You have no such trade contract");
}

function applyCancel(draft, order, ctx) {
  endTrade(draft, ctx, draft.trades[order.payload.tradeId], "cancelled", ctx.player.realmId);
}

/** A deal is agreed: the first goods leave now. */
function strike(draft, ctx, from, to, { give, get, days }) {
  const route = tradeRoute(ctx.rules, ctx.world, draft, from, to);
  const id = days ? ctx.nextId("trade") : null;
  ctx.emit("TradeAgreed", { tradeId: id, from, to, give, get, days, km: route.km, hours: route.hours, loss: route.loss, toll: route.toll });
  if (!days) return send(draft, ctx, from, to, give, get, route, null);
  const both = Object.keys(give).length > 0 && Object.keys(get).length > 0;
  const t = {
    id, from, to, give, get, days, startedAt: draft.time, left: (days * 24) / T(ctx).shipmentHours, route, suspended: null, missed: { [from]: 0, [to]: 0 }, short: false,
    // Only one contract at a time between two realms can earn trust, or many small ones would.
    earnsTrust: both && days >= T(ctx).longContractDays && !Object.values(draft.trades).some((x) => x.earnsTrust && [x.from, x.to].includes(from) && [x.from, x.to].includes(to)),
    scheduleId: null,
  };
  draft.trades[id] = t;
  shipNext(draft, ctx, t);
}

const backwards = ({ hours, sail }) => ({ sail: sail.map((s) => ({ zone: s.zone, from: hours - s.to, to: hours - s.from })).reverse() });
const sailAt = ({ sail }, now) => sail.map((s) => ({ zone: s.zone, from: Math.round(now + s.from * MS_PER_HOUR), to: Math.round(now + s.to * MS_PER_HOUR) }));

/** Both sides' goods set out. */
function send(draft, ctx, from, to, give, get, route, tradeId) {
  for (const [a, b, goods] of [[from, to, give], [to, from, get]]) {
    if (!Object.keys(goods).length) continue;
    for (const [r, n] of Object.entries(goods)) draft.realms[a].resources[r] -= n;
    const id = ctx.nextId("shipment");
    const arriveAt = Math.ceil(draft.time + route.hours * MS_PER_HOUR);
    draft.shipments[id] = { id, tradeId, from: a, to: b, goods: times(goods, 1 - route.loss), sentAt: draft.time, arriveAt, sail: sailAt(a === from ? route : backwards(route), draft.time), raided: [], scheduleId: ctx.schedule(arriveAt, "ShipmentArrived", { shipmentId: id }) };
  }
}

function shipmentArrived(draft, item, ctx) {
  const s = draft.shipments[item.payload.shipmentId];
  if (!s) return;
  delete draft.shipments[s.id];
  const realm = draft.realms[s.to];
  if (realm.status !== "active") return; // nobody is left to take it
  for (const [r, n] of Object.entries(s.goods)) realm.resources[r] = (realm.resources[r] ?? 0) + n;
  // A contract's many shipments would flood the log: its events are its start, its troubles and its end.
  if (!s.tradeId) ctx.emit("ShipmentDelivered", { shipmentId: s.id, from: s.from, to: s.to, goods: s.goods });
}

/** A contract's next shipment is due. */
function shipNext(draft, ctx, t) {
  t.scheduleId = null;
  if (!allied(draft, t.from, t.to)) return endTrade(draft, ctx, t, "allianceOver");
  t.route = tradeRoute(ctx.rules, ctx.world, draft, t.from, t.to);
  if (!t.route) return suspend(draft, ctx, t);
  const h = T(ctx).shipmentHours;
  const give = times(t.give, h);
  const get = times(t.get, h);
  const short = [[t.from, give], [t.to, get]].filter(([r, goods]) => lacking(draft, r, goods).length).map(([r]) => r);
  for (const r of short) t.missed[r] += 1;
  if (!short.length) send(draft, ctx, t.from, t.to, give, get, t.route, t.id);
  else if (!t.short) ctx.emit("ShipmentMissed", { tradeId: t.id, from: t.from, to: t.to, short });
  t.short = short.length > 0;
  t.left -= 1;
  if (t.left > 0) t.scheduleId = ctx.schedule(draft.time + h * MS_PER_HOUR, "TradeShipment", { tradeId: t.id });
  else endTrade(draft, ctx, t, "completed");
}

function suspend(draft, ctx, t) {
  if (t.scheduleId) ctx.cancel(t.scheduleId);
  Object.assign(t, { scheduleId: null, route: null, suspended: draft.time });
  ctx.emit("TradeSuspended", { tradeId: t.id, from: t.from, to: t.to });
}

function endTrade(draft, ctx, t, reason, by = null) {
  if (t.scheduleId) ctx.cancel(t.scheduleId);
  delete draft.trades[t.id];
  ctx.emit("TradeEnded", { tradeId: t.id, from: t.from, to: t.to, give: t.give, get: t.get, reason, missed: { ...t.missed }, ...(by && { realm: by }) });
  if (reason !== "completed" || !t.earnsTrust) return;
  for (const r of [t.from, t.to]) if (!t.missed[r]) changeTrust(draft, ctx, r, "contractKept");
}

function tradeShipment(draft, item, ctx) {
  const t = draft.trades[item.payload.tradeId];
  if (t && t.scheduleId === item.id) shipNext(draft, ctx, t);
}

/** Economy-tick system: contracts whose route was cut look for another one or wait; those waiting go on once there is one. */
export function tradeTick(draft, ctx) {
  if (!ctx.world) return;
  for (const t of Object.values(draft.trades)) {
    if (!allied(draft, t.from, t.to)) endTrade(draft, ctx, t, "allianceOver");
    else if (t.suspended !== null) {
      if (!tradeRoute(ctx.rules, ctx.world, draft, t.from, t.to)) continue;
      ctx.emit("TradeResumed", { tradeId: t.id, from: t.from, to: t.to });
      t.suspended = null;
      shipNext(draft, ctx, t);
    } else if (!routeOpen(ctx.rules, draft, t.from, t.route)) {
      const route = tradeRoute(ctx.rules, ctx.world, draft, t.from, t.to);
      if (route) t.route = route;
      else suspend(draft, ctx, t);
    }
  }
}

const GOODS = { type: "amounts", optional: true, min: 0.01, max: 1e6 };

export const TRADE_ORDERS = {
  ProposeTrade: { schema: { realmId: { type: "id" }, give: GOODS, get: GOODS, days: { type: "integer", min: 1, optional: true } }, validate: validatePropose, apply: applyPropose },
  AcceptTrade: { schema: { proposalId: { type: "id" } }, validate: validateAccept, apply: applyAccept },
  CancelTrade: { schema: { tradeId: { type: "id" } }, validate: validateCancel, apply: applyCancel },
};

export const TRADE_SCHEDULED = { ShipmentArrived: shipmentArrived, TradeShipment: tradeShipment };
