// The match told as a chronicle (D-257): one page for every day, and at the end one for the whole reign. All of
// it is worked out from the event log as the player sees it, so nothing is stored and saved games have it too.
// Pure: no DOM; panels/chronicle.js draws the pages.

import { matchEnd, placeName, realmRanking, seasonAt, sideRanking, vpHistory } from "../engine/index.js";
import { MS_PER_DAY } from "../engine/time.js";
import { companiesOf } from "../engine/units.js";
import { annals, armyName } from "./annals.js";
import { formatGameTime, listed, ordinal, plural, shortRealmName, withArticle } from "./format.js";
import { goalsTold } from "./goals.js";
import { label } from "./html.js";

/** @typedef {{world: any, rules: any, state: any, realmId: string, goals?: boolean}} Ctx  state: the player's view; goals: false when the council sets none (D-260) */
/** @typedef {{title: string, note: string, scene: string|null, land: {terrain: string, capital: boolean}|null, own: string[], others: string[], standing: string, battles: {id: string, text: string}[]}} Page */

const QUIET = ["A quiet day. Nothing worth the ink happened in our realm.", "Nothing stirred in our realm but the wind in the fields.", "The scribe had little to write about our realm today."];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Groups a list by a key, in the order they came. @returns {[string, any[]][]} */
const grouped = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); m.set(k, [...(m.get(k) ?? []), x]); } return [...m]; };
const TIMES = ["", "once", "twice"];
const times = (n) => TIMES[n] ?? `${n} times`;
const sideRealms = (s) => s.realms ?? [s.realm];

/** The day an event belongs to, from 1: what ends the match belongs to its last day. */
const dayOf = (time, days) => Math.min(days, Math.floor(time / MS_PER_DAY) + 1);
/** How many days the match has, or had when somebody won early. */
const matchDays = ({ rules, world, state }) => Math.max(1, Math.ceil(Math.min(matchEnd(rules, state), state.result?.at ?? Infinity) / MS_PER_DAY));

function tellers(ctx) {
  const { world, realmId } = ctx;
  const realm = (id) => withArticle(shortRealmName(world.realms[id]?.name ?? "the rebels"));
  const wars = ctx.state.events.filter((e) => e.type === "WarDeclared");
  return {
    realm,
    /** Who was called into a war: not the one the caller was already fighting. */
    called: (e) => {
      const { a, b, caller } = e.payload, fought = wars.slice(0, wars.indexOf(e)).flatMap(({ payload: w }) => (w.a === caller ? [w.b] : w.b === caller ? [w.a] : []));
      return fought.includes(a) ? { who: b, foe: a } : { who: a, foe: b };
    },
    work: (id) => world.realms[id].greatWork.name,
    place: (id) => placeName(world, id), mine: (id) => id === realmId,
    /** Everyone on the other side of a fight. */
    foes: (p) => listed(sideRealms(sideRealms(p.attacker).includes(realmId) ? p.defender : p.attacker).map(realm)),
  };
}

/** One battle, or several of the same name on one day. */
function battleText(list, foes, ctx) {
  const [b] = list, won = list.filter((x) => x.won).length;
  if (list.length > 1) return `The ${b.name} against ${foes} was fought ${times(list.length)}, and we won ${won === 0 ? "none of them" : won === list.length ? (won === 2 ? "both" : "them all") : times(won)}.`;
  const army = b.won ? b.winners.find((id) => annals(ctx, ctx.realmId).armies.has(id)) : null;
  if (b.won) return `${army ? `The ${armyName({ id: army }, ctx)}` : "Our side"} won the ${b.name} against ${foes}.`;
  return b.won === null ? `The ${b.name} against ${foes} decided nothing.` : `We lost the ${b.name} against ${foes}.`;
}

/** The fights of the day: the named ones each in a sentence, the smaller ones counted. */
function fights(events, ctx, t) {
  const named = new Map(annals(ctx, ctx.realmId).battles.map((b) => [b.id, b])), out = [], battles = [], fought = [];
  let small = 0;
  for (const e of events) {
    const p = e.payload;
    if (e.type === "SeaBattleResolved") {
      const at = t.place(p.zoneId), won = p.winnerRealm && sideRealms(sideRealms(p.attacker).includes(p.winnerRealm) ? p.attacker : p.defender).includes(ctx.realmId);
      out.push(!p.winnerRealm ? `Our ships fought ${t.foes(p)} at sea (${at}), and neither side won.` : won ? `Our ships beat ${t.foes(p)} at sea (${at}).` : `${t.foes(p)} beat our ships at sea (${at}).`);
      battles.push({ id: e.id, text: `At sea: ${at}` });
      continue;
    }
    if (e.type !== "BattleResolved" && e.type !== "SallyFought") continue;
    const b = named.get(e.id);
    if (!b) { small++; continue; }
    fought.push({ b, foes: t.foes(p) });
  }
  for (const [, same] of grouped(fought, (x) => `${x.b.name}|${x.foes}`)) {
    out.push(battleText(same.map((x) => x.b), same[0].foes, ctx));
    for (const { b } of same) battles.push({ id: b.id, text: same.length > 1 ? `${b.name} · ${formatGameTime(b.time).split(" · ")[1]}` : b.name });
  }
  if (small) out.push(small === 1 ? "There was one small fight." : `There were ${small} small fights.`);
  return { out, battles };
}

/** Land that changed hands: ours, and that of the others. */
function conquests(events, ctx, t) {
  const own = [], others = [], taken = [];
  for (const [provinceId, list] of grouped(events.filter((e) => e.type === "ProvinceCaptured").map((e) => e.payload), (p) => p.provinceId)) {
    const from = list[0].from, to = list.at(-1).to;
    if (from !== to) taken.push({ provinceId, from, to });
    else (list.some((p) => t.mine(p.from) || t.mine(p.to)) ? own : others).push(`${t.place(provinceId)} changed hands ${times(list.length)} and is ${t.mine(to) ? "ours" : `with ${t.realm(to)}`} again.`);
  }
  const whose = (id) => (ctx.world.realms[id]?.minor || !ctx.world.realms[id] ? "" : ` from ${t.realm(id)}`);
  const parts = (list) => listed(grouped(list, (p) => whose(p.from)).map(([f, ps]) => `${listed(ps.map((p) => t.place(p.provinceId)))}${f}`));
  const won = taken.filter((p) => t.mine(p.to));
  if (won.length) own.push(`We took ${parts(won)}.`);
  for (const [to, ps] of grouped(taken.filter((p) => t.mine(p.from)), (p) => p.to)) own.push(`We lost ${listed(ps.map((p) => t.place(p.provinceId)))} to ${t.realm(to)}.`);
  for (const [to, ps] of grouped(taken.filter((p) => !t.mine(p.to) && !t.mine(p.from)), (p) => p.to)) others.push(`${t.realm(to)} took ${parts(ps)}.`);
  for (const { payload: p } of events.filter((e) => e.type === "ProvinceRevolted")) (t.mine(p.realm) ? own : others).push(`${t.place(p.provinceId)} rose against ${t.mine(p.realm) ? "us" : t.realm(p.realm)}.`);
  return { own, others };
}

const DEATHS = { age: (n) => `at the age of ${n}`, battle: () => "in battle", executed: () => "by the executioner's sword" };
/** One sentence for one event of the courts; `us`: the player's realm took part. @type {Record<string, (p: any, t: ReturnType<typeof tellers>, e: any) => {us: boolean, text: string}|null>} */
const COURTS = {
  WarDeclared: (p, t, e) => {
    const us = t.mine(p.a) || t.mine(p.b), name = (id) => (t.mine(id) ? "us" : t.realm(id));
    if (p.cause !== "callToArms" || !p.caller) return { us, text: `${t.mine(p.a) ? "we" : t.realm(p.a)} declared war on ${name(p.b)}.` };
    const { who, foe } = t.called(e);
    return { us, text: `${t.mine(who) ? "we" : t.realm(who)} joined ${t.mine(p.caller) ? "our war" : `the war of ${t.realm(p.caller)}`} against ${name(foe)}.` };
  },
  PeaceMade: (p, t) => (t.mine(p.a) || t.mine(p.b) ? { us: true, text: `We made peace with ${t.realm(t.mine(p.a) ? p.b : p.a)}.` } : { us: false, text: `${t.realm(p.a)} and ${t.realm(p.b)} made peace.` }),
  AllianceFormed: (p, t) => {
    const us = p.members.some(t.mine), rest = p.members.filter((id) => !t.mine(id)).map(t.realm);
    return { us, text: us ? `We swore an alliance with ${listed(rest)}.` : `${rest[0]} swore an alliance with ${listed(rest.slice(1))}.` };
  },
  AllianceJoined: (p, t) => {
    const rest = p.members.filter((id) => id !== p.realm && !t.mine(id)).map(t.realm), us = p.members.some(t.mine);
    return { us, text: t.mine(p.realm) ? `We joined the alliance of ${listed(rest)}.` : us ? `${t.realm(p.realm)} joined our alliance.` : `${t.realm(p.realm)} joined the alliance of ${listed(rest)}.` };
  },
  AllianceLeft: (p, t) => (p.cause === "eliminated" ? null : t.mine(p.realm) ? { us: true, text: "We left our alliance." }
    : { us: p.members.some(t.mine), text: `${t.realm(p.realm)} left ${p.members.some(t.mine) ? "our alliance" : `the alliance of ${listed(p.members.filter((id) => id !== p.realm).map(t.realm))}`}.` }),
  RulerDied: (p, t) => ({ us: t.mine(p.realm), text: `${p.name}, ${t.mine(p.realm) ? "our ruler" : `ruler of ${t.realm(p.realm)}`}, died ${(DEATHS[p.cause] ?? (() => "suddenly"))(p.age)}.${p.heir ? ` ${p.heir.name} followed.` : ""}` }),
  GreatWorkCompleted: (p, t) => ({ us: t.mine(p.realm), text: `${t.mine(p.realm) ? "We" : t.realm(p.realm)} finished ${t.work(p.realm)} in ${t.place(p.provinceId)}.` }),
  RealmEliminated: (p, t) => ({ us: t.mine(p.realm), text: t.mine(p.realm) ? "Our realm is no more." : `${t.realm(p.realm)} is no more.` }),
  CapitalMoved: (p, t) => (t.mine(p.realm) ? { us: true, text: `Our court moved to ${t.place(p.to)}.` } : null),
  CommanderCaptured: (p, t) => ({ us: true, text: t.mine(p.realm) ? `${p.name} was taken prisoner${p.by ? ` by ${t.realm(p.by)}` : ""}.` : `We took ${p.name} of ${t.realm(p.realm)} prisoner.` }),
  // A ruler's death has its own news.
  CommanderKilled: (p, t) => (p.role === "ruler" ? null : { us: true, text: t.mine(p.realm) ? `${p.name} fell in battle.` : `${p.name} of ${t.realm(p.realm)} fell against us.` }),
};

/** Buildings and soldiers, in one sentence. */
function atHome(events, realmId) {
  const own = events.filter((e) => e.payload.realm === realmId), n = (type) => own.filter((e) => e.type === type).length;
  const levies = Math.round(own.filter((e) => e.type === "LeviesMustered").reduce((s, e) => s + companiesOf(e.payload.units), 0));
  const did = [[n("BuildingCompleted"), "building was finished", "buildings were finished"], [n("UnitRecruited"), "company was trained", "companies were trained"],
    [levies, "company of levies was raised", "companies of levies were raised"], [n("ShipBuilt"), "ship was launched", "ships were launched"]].filter(([c]) => c).map(([c, one, many]) => plural(c, one, many));
  return did.length ? [`At home ${listed(did)}.`] : [];
}

/** Where the realm stood at the end of a day, and what the day changed. */
function standing(ctx, t, day, done) {
  const steps = vpHistory(ctx.world, ctx.state), days = matchDays(ctx), at = (d) => (steps.findLast((s) => dayOf(s.time, days) <= d) ?? steps[0]).vp;
  const now = at(day), before = at(day - 1), mine = now[ctx.realmId], change = mine - before[ctx.realmId];
  const place = 1 + Object.values(now).filter((v) => v > mine).length, [first, most] = Object.entries(now).reduce((a, b) => (b[1] > a[1] ? b : a));
  const moved = change ? `, ${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than the day before` : "";
  return `${done ? "At nightfall we held" : "So far today we hold"} ${plural(mine, "victory point", "victory points")}${moved}: ${place === 1 ? "no realm has more" : `${ordinal(place)} of ${Object.keys(now).length} realms`}.${place > 1 ? ` ${cap(t.realm(first))} ${done ? "led" : "leads"} with ${most}.` : ""}`;
}

/** What picture fits the day: its fight, the land it won, or the capital. */
function picture(events, ctx, battles) {
  const last = battles.length ? events.find((e) => e.id === battles.at(-1).id) : null;
  if (last) return { scene: last.type === "SeaBattleResolved" ? "sea" : last.payload.assault ? "storm" : "battle", land: null };
  const won = events.findLast((e) => e.type === "ProvinceCaptured" && e.payload.to === ctx.realmId)?.payload.provinceId;
  if (won) return { scene: null, land: { terrain: ctx.world.provinces[won].terrain, capital: false } };
  return { scene: null, land: { terrain: "", capital: true } };
}

/** The days that have a page, and whether the reign can be looked back on. */
export function chronicleDays(ctx) {
  const days = matchDays(ctx), over = Boolean(ctx.state.result) || ctx.state.realms[ctx.realmId].status !== "active";
  return { days: ctx.state.result ? days : dayOf(ctx.state.time, days), over };
}

const SWORN = new Set(["AllianceFormed", "AllianceJoined"]);
/** More alliances than this among the others on one day are told in one sentence. */
const FEW_ALLIANCES = 2;

/** News of the other courts. On a day when many swear alliances only how many, and the largest. */
function otherCourts(court, t) {
  const list = court.filter((c) => !c.us), alliances = new Map();
  for (const { e } of list) if (SWORN.has(e.type)) alliances.set(e.payload.allianceId, e.payload.members);
  if (alliances.size <= FEW_ALLIANCES) return list.map((c) => c.text);
  const largest = [...alliances.values()].reduce((a, b) => (b.length > a.length ? b : a));
  return [`${alliances.size} alliances were sworn among the other realms, the largest by ${listed(largest.map(t.realm))}.`, ...list.filter(({ e }) => !SWORN.has(e.type)).map((c) => c.text)];
}

/** The page of one day, from 1. @param {number} day @param {Ctx} ctx @returns {Page} */
export function dayPage(day, ctx) {
  const { world, rules, state, realmId } = ctx, days = matchDays(ctx), t = tellers(ctx);
  const events = state.events.filter((e) => dayOf(e.time, days) === day);
  const { out, battles } = fights(events, ctx, t), land = conquests(events, ctx, t);
  const court = events.flatMap((e) => { const told = COURTS[e.type]?.(e.payload, t, e); return told ? [{ ...told, e }] : []; });
  const start = day === 1 ? [`Here begins the chronicle of ${t.realm(realmId)}.`] : [];
  const own = [...out, ...land.own, ...court.filter((c) => c.us).map((c) => c.text), ...atHome(events, realmId), ...(ctx.goals === false ? [] : goalsTold(ctx).onDay(day))];
  return {
    title: `Day ${day}`, note: label(seasonAt(rules.terrain, (day - 1) * MS_PER_DAY, world.scenario.startSeason)), ...picture(events, ctx, battles), battles,
    own: [...start, ...(own.length || start.length ? own : [QUIET[day % QUIET.length]])].map(cap), others: [...otherCourts(court, t), ...land.others].map(cap),
    standing: standing(ctx, t, day, state.time >= day * MS_PER_DAY || Boolean(state.result)),
  };
}

/** How many provinces the realm held over time: at the start, at most and when, now. */
function growth({ world, state, realmId }) {
  let n = world.provinceIds.filter((pid) => world.scenario.provinces[pid].owner === realmId).length;
  const g = { first: n, most: n, at: 0, last: n };
  for (const { type, time, payload: p } of state.events) {
    if (type === "ProvinceCaptured") n += Number(p.to === realmId) - Number(p.from === realmId);
    else if (type === "ProvinceRevolted" && p.realm === realmId) n -= 1;
    if (n > g.most) Object.assign(g, { most: n, at: time });
  }
  return { ...g, last: n };
}

/** The last page: the whole reign. @param {Ctx} ctx @returns {Page} */
export function reignPage(ctx) {
  const { world, state, realmId } = ctx, days = matchDays(ctx), t = tellers(ctx), g = growth(ctx), { armies, battles } = annals(ctx, realmId);
  const day = (time) => `day ${dayOf(time, days)}`, own = [], won = Boolean(state.result?.winners.includes(realmId));
  own.push(`${t.realm(realmId)} began with ${plural(g.first, "province", "provinces")} and ended with ${g.last || "none"}.${g.most > Math.max(g.first, g.last) ? ` At its largest, on ${day(g.at)}, it held ${g.most}.` : ""}`);
  const conquest = state.events.find((e) => e.type === "ProvinceCaptured" && e.payload.to === realmId);
  if (conquest) own.push(`The first conquest was ${t.place(conquest.payload.provinceId)}, on ${day(conquest.time)}.`);
  const byId = new Map(state.events.map((e) => [e.id, e.payload])), size = (b) => { const { start } = byId.get(b.id); return companiesOf(start.a) + companiesOf(start.b); };
  const greatest = battles.reduce((a, b) => (!a || size(b) > size(a) ? b : a), null);
  if (greatest) own.push(`The greatest battle was the ${greatest.name} on ${day(greatest.time)}, with ${Math.round(size(greatest))} companies in the field. ${greatest.won === null ? "Nobody won it." : greatest.won ? "We won it." : "We lost it."}`);
  const [famous, fame] = [...armies].reduce((a, b) => (b[1].honours.length > (a?.[1].honours.length ?? 0) ? b : a), /** @type {any} */ (null)) ?? [];
  if (famous && fame.honours.length > 1) own.push(`No army won more than the ${armyName({ id: famous }, ctx)}: ${fame.honours.length} battles.`);
  const [[foe, fought] = []] = grouped(battles.flatMap((b) => { const p = byId.get(b.id); return sideRealms(sideRealms(p.attacker).includes(realmId) ? p.defender : p.attacker); }).filter((id) => world.realms[id] && !world.realms[id].minor), (id) => id).sort((a, b) => b[1].length - a[1].length);
  if (foe && fought.length > 1) own.push(`The most stubborn enemy was ${t.realm(foe)}: we met in ${fought.length} battles.`);
  for (const e of state.events) if (e.type === "RulerDied" && e.payload.realm === realmId) own.push(`${COURTS.RulerDied(e.payload, t, e).text.replace(/ died /, ` died on ${day(e.time)} `)}`);
  const friends = (sideRanking(world, state).find((s) => s.realms.includes(realmId))?.realms ?? []).filter((id) => id !== realmId).map(t.realm);
  if (friends.length) own.push(`${listed(friends)} stood by us at the end.`);
  const goals = ctx.goals === false ? "" : goalsTold(ctx).inAll;
  if (goals) own.push(goals);
  const rank = realmRanking(world, state).findIndex((r) => r.realmId === realmId) + 1;
  return {
    title: "The whole reign", note: "", scene: won ? "victory" : "defeat", land: null, own: own.map(cap), others: [], battles: greatest ? [{ id: greatest.id, text: greatest.name }] : [],
    standing: state.result ? `${won ? (state.result.winners.length > 1 ? "We won, together with our allies." : "We won.") : cap(`${listed(state.result.winners.map(t.realm))} won.`)} Among the realms we came ${ordinal(rank)}.` : "The realm has fallen, but the match goes on.",
  };
}
