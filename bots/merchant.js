// Trade with allies (M11, GDD §18, D-155). A bot wants a certain stock of every resource. How well it
// is supplied ("cover") is its stock as a share of that, after some hours of its contracts and of what
// it loses; income doesn't count, since a bot spends it as it comes. Once a day it offers an ally a
// contract: something it has plenty of for what it lacks most, near the fair rate; tradeEagerness
// decides how near. Offers are answered at once by the same measure. Contracts it can't keep, or whose
// road stays cut, are cancelled; a new road is found by the engine. If only the sea leads to an ally,
// it builds a Port. An ally's stock is his secret: what he has to sell is guessed from his land
// (realmProfile).
// A behaviour of bots/index.js.

import { alliesOf } from "../engine/diplomacy.js";
import { placementOk, workCost } from "../engine/buildings.js";
import { realmIncome } from "../engine/economy.js";
import { realmProfile } from "../engine/profile.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../engine/time.js";
import { matchEnd } from "../engine/victory.js";
import { dealFairness, fairPrice, fairValues, tradeRoute } from "../engine/trade.js";
import { realmUpkeep } from "../engine/upkeep.js";
import { itsHour, tradePerHour } from "./intel.js";

const round = (x, digits) => Number(x.toFixed(digits));
const goodsText = (goods) => Object.entries(goods).map(([r, n]) => `${round(n, 1)} ${r}`).join(" and ") || "nothing";

/** @param {import("./index.js").Bot} bot @returns {import("./index.js").Thought[]} */
export function merchant(bot) {
  const { state, realmId } = bot;
  setAside(bot);
  const mine = Object.values(state.trades).filter((t) => t.from === realmId || t.to === realmId);
  const offers = Object.values(state.proposals).filter((o) => o.kind === "trade" && o.to === realmId);
  if (!mine.length && !offers.length && !alliesOf(state, realmId).length) return [];
  const stock = supplies(bot);
  return [...cancel(bot, mine, stock), ...answer(bot, offers, stock), ...propose(bot, stock), ...harbour(bot)];
}

/** What a contract makes the realm send and get. */
const mySide = (t, me) => (t.from === me ? { give: t.give, get: t.get } : { give: t.get, get: t.give });

/** The next shipments are not for spending. */
function setAside({ rules, state, realmId, purse }) {
  const { shipmentHours } = rules.data.economy.trade;
  for (const t of Object.values(state.trades)) {
    if (t.suspended !== null || (t.from !== realmId && t.to !== realmId)) continue;
    for (const [r, n] of Object.entries(mySide(t, realmId).give)) purse.pay({ [r]: Math.min(Math.max(0, purse.left(r)), n * shipmentHours) });
  }
}

/**
 * How the realm is supplied with every resource that can be traded.
 * @returns {{cover: (r: string, more?: number) => number, net: Record<string, number>, spare: (r: string, days: number) => number}}
 *   cover: the stock (and `more`), after horizonHours of contracts and losses, ÷ the stock wanted. net: per hour, contracts included.
 *   spare: what it could send per hour for some days and still keep what it wants.
 */
function supplies({ rules, world, state, realmId }) {
  const { target, horizonHours } = rules.data.bots.global.trade;
  const have = state.realms[realmId].resources;
  const income = realmIncome(rules, world, state)[realmId] ?? {};
  const upkeep = realmUpkeep(rules, world, state)[realmId]?.total ?? {};
  const { resources } = rules.data.economy.trade;
  const trade = Object.fromEntries(resources.map((r) => [r, tradePerHour(state, realmId, r)]));
  const net = Object.fromEntries(resources.map((r) => [r, (income[r] ?? 0) - (upkeep[r] ?? 0) + trade[r]]));
  // What the land earns is spent as it comes in: only a loss, or goods under contract, change what the stock is worth.
  const ahead = (r) => trade[r] + Math.min(0, net[r] - trade[r]);
  return {
    net,
    cover: (r, more = 0) => (have[r] + ahead(r) * horizonHours + more) / target[r],
    spare: (r, days) => Math.max(0, net[r] + (have[r] - target[r]) / (days * 24)),
  };
}

// ---- Contracts that no longer work

function cancel({ rules, world, state, realmId, allowed }, mine, stock) {
  const { cutDays, missed } = rules.data.bots.global.trade;
  const { resources, upkeepUnpaid } = state.realms[realmId];
  return mine.flatMap((t) => {
    const other = world.realms[t.from === realmId ? t.to : t.from].name;
    const gives = Object.keys(mySide(t, realmId).give);
    const starved = gives.find((r) => upkeepUnpaid && resources[r] < 1 && stock.net[r] < 0);
    const why = t.suspended !== null ? (state.time - t.suspended >= cutDays * MS_PER_DAY ? "the road has been cut for too long" : null)
      : starved ? `we need our ${starved} ourselves` : t.short && t.missed[realmId] >= missed ? "we can't deliver what we promised" : null;
    const payload = { tradeId: t.id };
    return why && allowed("CancelTrade", payload) ? [{ type: "CancelTrade", payload, why: `End the trade with ${other}: ${why}` }] : [];
  });
}

/** Would goods come too late from (or to) an ally to be worth anything? */
function tooFar({ rules, world, state, realmId }, ally) {
  const route = tradeRoute(rules, world, state, realmId, ally);
  const ms = (route?.hours ?? 0) * MS_PER_HOUR;
  return ms > rules.data.bots.global.trade.maxRouteDays * MS_PER_DAY || state.time + ms > matchEnd(rules, world);
}

// ---- Offers to us

/** Why a deal is not for us, or null. */
function objection({ rules, world, weights }, { give, get, days }, stock) {
  const { band, horizonHours, enough, glut } = rules.data.bots.global.trade;
  const fairness = dealFairness(fairValues(rules, world), { give, get });
  if (fairness !== null && fairness < 1 - band * weights.tradeEagerness) return `it is ${Math.round((1 - fairness) * 100)}% below the fair rate`;
  const hours = days ? Math.min(days * 24, horizonHours) : 1;
  const short = Object.entries(give).find(([r, n]) => stock.cover(r, -n * hours) < enough);
  if (short) return `we can't spare the ${short[0]}`;
  const useless = Object.entries(get).every(([r]) => stock.cover(r) > glut);
  return useless ? `we have plenty of ${Object.keys(get).join(" and ")}` : null;
}

function answer(bot, offers, stock) {
  const { world, allowed } = bot;
  let taken = false;
  return offers.flatMap((o) => {
    const deal = { give: o.get, get: o.give, days: o.days };
    const payload = { proposalId: o.id };
    const name = world.realms[o.from].name;
    const no = objection(bot, deal, stock) ?? (o.days && tooFar(bot, o.from) ? "the goods would be too long on the way" : null) ?? (allowed("AcceptTrade", payload) ? null : "it can't be done now");
    if (no) return allowed("DeclineProposal", payload) ? [{ type: "DeclineProposal", payload, why: `No trade with ${name}: ${no}` }] : [];
    if (taken) return []; // the next one in an hour, with this one counted
    taken = true;
    return [{ type: "AcceptTrade", payload, why: `Trade with ${name}: our ${goodsText(deal.give)} for ${goodsText(deal.get)}${o.days ? ` an hour, for ${o.days} days` : ""}` }];
  });
}

// ---- Our own offers

/** Deals of ours refused or left unanswered lately: "realm|get|give". */
function refusedLately({ rules, state, realmId }) {
  const since = state.time - rules.data.bots.global.trade.againAfterDays * MS_PER_DAY;
  const offered = {};
  const out = new Set();
  for (const e of state.events) {
    const p = e.payload;
    if (p.kind !== "trade" || p.from !== realmId) continue;
    if (e.type === "ProposalMade") offered[p.proposalId] = dealKey(p.to, Object.keys(p.get)[0], Object.keys(p.give)[0]);
    else if (e.type === "ProposalClosed" && e.time >= since && offered[p.proposalId]) out.add(offered[p.proposalId]);
  }
  return out;
}
const dealKey = (ally, get, give) => `${ally}|${get}|${give}`;

/** Once a day: the deal that helps most, with the ally who is most likely to have what we lack. */
function propose(bot, stock) {
  const { rules, world, state, realmId, allowed } = bot;
  const { resources } = rules.data.economy.trade;
  const { plenty, sellsFrom } = rules.data.bots.global.trade;
  if (!itsHour(bot)) return [];
  const lack = resources.filter((r) => stock.cover(r) < 1);
  const offer = resources.filter((r) => stock.cover(r) >= plenty);
  if (!lack.length || !offer.length) return [];
  const refused = refusedLately(bot);
  const deals = [];
  for (const ally of alliesOf(state, realmId)) {
    const land = realmProfile(rules, world, state, ally)?.relative;
    if (!land || tooFar(bot, ally)) continue;
    for (const get of lack) for (const give of offer) {
      if (land[get] < sellsFrom || refused.has(dealKey(ally, get, give))) continue;
      deals.push({ ally, get, give, score: (1 - stock.cover(get)) * Math.min(2, land[get]) * (2 - Math.min(1.5, land[give])) });
    }
  }
  deals.sort((a, b) => b.score - a.score || (dealKey(a.ally, a.get, a.give) < dealKey(b.ally, b.get, b.give) ? -1 : 1));
  for (const d of deals) {
    const payload = terms(bot, d, stock);
    if (payload && allowed("ProposeTrade", payload)) return [{ type: "ProposeTrade", payload, why: `We lack ${d.get} and have ${d.give} to spare: offer ${world.realms[d.ally].name} ${goodsText(payload.give)} for ${goodsText(payload.get)} an hour, for ${payload.days} days` }];
  }
  return [];
}

/** How much, and at what price: enough to fill the gap, no more than we can pay all along. Null if it isn't worth a caravan. */
function terms({ rules, world, weights }, { ally, get, give }, stock) {
  const { target, horizonHours, band, days, minValue } = rules.data.bots.global.trade;
  const values = fairValues(rules, world);
  const wanted = Math.min(1, 1 - stock.cover(get)) * target[get] / horizonHours;
  const price = fairPrice(values, { [get]: 1 }, give) * (1 + band * (2 * weights.tradeEagerness - 1));
  const amount = round(Math.min(wanted, stock.spare(give, days) / price), 2);
  if (amount * values[get] < minValue) return null;
  return { realmId: ally, give: { [give]: round(amount * price, 2) }, get: { [get]: amount }, days };
}

// ---- Ports

/** The state as it would be with a Port in each of these provinces. */
function withPorts(state, port, pids) {
  const provinces = { ...state.provinces };
  for (const pid of pids) provinces[pid] = { ...provinces[pid], buildings: { ...provinces[pid].buildings, [port]: Math.max(1, provinces[pid].buildings?.[port] ?? 0) } };
  return { ...state, provinces };
}

/** Once a day: if goods can reach an ally only by sea, or a Port of ours saves the toll of a foreign harbour, build it at our end. He builds his. */
function harbour(bot) {
  const { rules, world, state, realmId, allowed, purse } = bot;
  const B = rules.buildings;
  if (!itsHour(bot) || state.realms[realmId].upkeepUnpaid) return [];
  const port = Object.keys(B.buildings).find((id) => B.buildings[id].effects?.enablesSeaTrade);
  if (!port) return [];
  const coast = (realm) => world.provinceIds.filter((pid) => state.provinces[pid].owner === realm && placementOk(B, rules.terrain, port, world.provinces[pid]));
  const mine = coast(realmId);
  const ready = mine.filter((pid) => state.provinces[pid].buildings[port] || state.provinces[pid].construction.some((j) => j.building === port));
  const way = (ally, ours) => tradeRoute(rules, world, withPorts(state, port, [...ours, ...coast(ally)]), realmId, ally);
  for (const ally of alliesOf(state, realmId)) {
    const now = way(ally, ready) ?? tradeRoute(rules, world, state, realmId, ally);
    if (now && !now.harbours.length) continue;
    const [best] = mine.map((pid) => ({ pid, route: way(ally, [...ready, pid]) })).filter((x) => x.route && (!now || x.route.harbours.length < now.harbours.length) && allowed("Build", { provinceId: x.pid, building: port }))
      .sort((a, b) => a.route.harbours.length - b.route.harbours.length || a.route.hours - b.route.hours || (a.pid < b.pid ? -1 : 1));
    if (!best) continue;
    const cost = workCost(rules, world.provinces[best.pid], state.provinces[best.pid], port, 1);
    if (!purse.covers(cost)) continue;
    purse.pay(cost);
    return [{ type: "Build", payload: { provinceId: best.pid, building: port }, why: `${B.buildings[port].name} in ${world.provinces[best.pid].name}: ${now ? `it saves the toll on goods for ${world.realms[ally].name}` : `our goods reach ${world.realms[ally].name} only by sea`}` }];
  }
  return [];
}
