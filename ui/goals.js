// The council's goals (D-260): two small aims for every season, one about land and one at home. They bring no
// reward and change no rule. They are worked out from the scenario and the event log as the player sees it, so
// nothing is stored, saved games have them too, and the same match always gets the same goals.
// Pure: no DOM; panels/goals.js draws them, chronicle.js tells of them.

import { BORDER_FORT_ID, FORT_ID, matchEnd, placeName, seasonAt } from "../engine/index.js";
import { MS_PER_DAY } from "../engine/time.js";
import { plural, shortRealmName } from "./format.js";
import { label } from "./html.js";

/** @typedef {{world: any, rules: any, state: any, realmId: string}} Ctx  state: the player's view */
/** @typedef {{id: string, kind: string, season: string, from: number, to: number, icon: string, title: string, note: string, go: {kind: string, id: string}, need: number, have: number, status: "open"|"met"|"missed", at: number|null}} Goal  to: when it is too late; at: when it was met; note: more about it, or "" */

/** How much is asked for: a share of the provinces held, within limits. They are goals, not rules: no effect on play. */
const AMOUNTS = { works: { perProvince: 1.5, min: 4, max: 10 }, troops: { perProvince: 0.5, min: 2, max: 5 } };
const amount = ({ perProvince, min, max }, provinces) => Math.min(max, Math.max(min, Math.ceil(provinces * perProvince)));

const pairOf = (a, b) => [a, b].sort().join("|");

/** What the log says had happened before a moment: who held what, who fought whom, what was built. */
function past({ world, state, realmId: me }, until) {
  const p = { owner: Object.fromEntries(world.provinceIds.map((id) => [id, world.scenario.provinces[id].owner])), wars: new Set((world.scenario.startingWars ?? []).map((w) => pairOf(w.a, w.b))), allied: false, built: {} };
  for (const { type, time, payload: e } of state.events) {
    if (time >= until) break;
    if (type === "ProvinceCaptured" || type === "ProvinceRevolted") p.owner[e.provinceId] = e.to;
    else if (type === "WarDeclared") p.wars.add(pairOf(e.a, e.b));
    else if (type === "PeaceMade") p.wars.delete(pairOf(e.a, e.b));
    else if (type === "AllianceFormed" || type === "AllianceJoined") p.allied ||= e.members.includes(me);
    else if (type === "AllianceLeft") p.allied &&= e.realm !== me;
    else if (type === "AllianceEnded") p.allied &&= !e.members.includes(me);
    else if (type === "BuildingCompleted" && e.realm === me) (p.built[e.provinceId] ??= {})[e.building] = e.level;
  }
  return p;
}

const taken = (me, test) => (e) => e.type === "ProvinceCaptured" && e.payload.to === me && test(e.payload);
const finished = (me, test) => (e) => e.type === "BuildingCompleted" && e.payload.realm === me && test(e.payload);

/** The facts the goals are chosen by, at the start of a season. @param {{tried: Set<string>, land: string}} before  provinces already asked for, and the last goal about land */
function facts(ctx, from, before) {
  const { world, realmId: me } = ctx, p = past(ctx, from), S = world.scenario.provinces;
  const mine = world.provinceIds.filter((id) => p.owner[id] === me), home = mine.filter((id) => S[id].owner === me);
  const free = (id) => !before.tried.has(id) && isFree(id), isFree = (id) => !world.realms[p.owner[id]] || world.realms[p.owner[id]].minor;
  const best = (ids, worth) => [...ids].sort((a, b) => worth(b) - worth(a) || (a < b ? -1 : 1))[0] ?? null;
  /** The easiest to take first: weak walls, then many points. */
  const easiest = (ids) => best(new Set(ids), (id) => world.provinces[id].vp / 100 - (S[id].fortLevel ?? 0));
  const near = mine.flatMap((id) => world.provinces[id].neighbors.map((n) => n.id)).filter((id) => p.owner[id] !== me);
  const zones = new Set(mine.flatMap((id) => world.seas?.ofProvince[id] ?? []));
  return {
    ...ctx, me, p, before, mine, home, best, easiest, name: (id) => placeName(world, id),
    lost: world.provinceIds.filter((id) => S[id].owner === me && p.owner[id] !== me),
    near: near.filter(free), overseas: world.provinceIds.filter((id) => free(id) && world.seas?.ofProvince[id]?.some((z) => zones.has(z))),
    foes: near.filter((id) => !isFree(id) && p.wars.has(pairOf(me, p.owner[id]))),
    coast: home.filter((id) => world.seas?.ofProvince[id]?.length), fort: (id) => p.built[id]?.[FORT_ID] ?? S[id].fortLevel ?? 0,
  };
}

const conquer = (f, id, title) => id && {
  key: id, icon: "swords", title: `${title} ${f.name(id)}`, go: { kind: "province", id }, met: taken(f.me, (e) => e.provinceId === id),
  // Someone else was faster: the goal is gone, unless the player wins the province after all.
  gone: (e) => (e.type === "ProvinceCaptured" && e.payload.provinceId === id && e.payload.to !== f.me && f.world.realms[e.payload.to] ? `${shortRealmName(f.world.realms[e.payload.to].name)} took it first` : ""),
};

/** Goals about land, the first that fits is set. @type {[string, (f: ReturnType<typeof facts>) => any][]} */
const LAND = [
  ["winBack", (f) => conquer(f, f.best(f.lost, (id) => f.world.provinces[id].vp), "Win back")],
  ["take", (f) => conquer(f, f.easiest(f.near), "Take")],
  ["beat", (f) => {
    const id = f.easiest(f.foes), foe = id && f.p.owner[id];
    return id && { key: foe, icon: "swords", title: `Take a province from ${shortRealmName(f.world.realms[foe].name)}`, go: { kind: "province", id }, met: taken(f.me, (e) => e.from === foe) };
  }],
  ["ally", (f) => !f.p.allied && { icon: "hand", title: "Find an ally", go: { kind: "diplomacy", id: f.me }, met: (e) => (e.type === "AllianceFormed" || e.type === "AllianceJoined") && e.payload.members.includes(f.me) }],
  ["overseas", (f) => conquer(f, f.easiest(f.overseas), "Cross the sea and take")],
  // No free land left: a province from anyone, and in the season after that, keep what there is.
  ["grow", (f) => f.before.land !== "grow" && { icon: "flag", title: "Take one more province", go: { kind: "diplomacy", id: f.me }, met: taken(f.me, () => true) }],
  ["hold", (f) => ({ icon: "shield", title: "Lose none of your land", go: { kind: "province", id: f.mine[0] }, hold: f.mine })],
];

/** Goals at home, each kind once before any comes again; the first season asks for buildings. @type {[string, (f: ReturnType<typeof facts>) => any][]} */
const HOME = [
  ["troops", (f) => {
    const need = amount(AMOUNTS.troops, f.mine.length);
    return { icon: "swords", title: `Recruit ${plural(need, "company", "companies")}`, need, go: { kind: "recruit", id: f.best(f.mine, (id) => Number(f.world.scenario.provinces[id].capital === true)) }, met: (e) => e.type === "UnitRecruited" && e.payload.realm === f.me };
  }],
  ["port", (f) => {
    const id = f.coast.some((c) => f.p.built[c]?.port) ? null : f.best(f.coast, (c) => f.world.provinces[c].vp);
    return id && { key: id, icon: "anchor", title: `Build a Port in ${f.name(id)}`, go: { kind: "build", id }, met: finished(f.me, (e) => e.provinceId === id && e.building === "port") };
  }],
  ["fort", (f) => {
    const max = Math.max(...Object.keys(f.rules.buildings.fortifications.levels).map(Number));
    const border = f.home.filter((id) => f.fort(id) < max && f.world.provinces[id].neighbors.some((n) => f.p.owner[n.id] !== f.me));
    const id = f.best(border, (b) => f.world.provinces[b].vp / 100 - f.fort(b));
    return id && { key: id, icon: "castle", title: `${f.fort(id) ? "Strengthen the" : "Build a"} fort in ${f.name(id)}`, go: { kind: "build", id }, met: finished(f.me, (e) => e.provinceId === id && e.building === FORT_ID) };
  }],
  ["trade", (f) => f.p.allied && { icon: "scales", title: "Agree a trade with an ally", go: { kind: "trade", id: f.me }, met: (e) => e.type === "TradeAgreed" && [e.payload.from, e.payload.to].includes(f.me) }],
];
const works = (f) => {
  const need = amount(AMOUNTS.works, f.mine.length);
  return { icon: "build", title: `Finish ${plural(need, "building", "buildings")}`, need, go: { kind: "build", id: f.best(f.mine, (id) => Number(f.world.scenario.provinces[id].capital === true)) }, met: finished(f.me, (e) => e.building !== BORDER_FORT_ID) };
};

/** A number from a text, always the same one: only to vary the goals between realms and matches. */
const mix = (text) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** How a goal stands: what the log holds between its two ends. */
function judge(g, { state }, from, to) {
  const events = state.events.filter((e) => e.time >= from && e.time < to), over = state.time >= to || Boolean(state.result);
  if (g.hold) {
    const lost = new Set();
    for (const { type, payload: e } of events) if ((type === "ProvinceCaptured" || type === "ProvinceRevolted") && g.hold.includes(e.provinceId)) { if (e.to === g.me) lost.delete(e.provinceId); else lost.add(e.provinceId); }
    return { need: 1, have: 0, note: lost.size ? `${plural(lost.size, "province is", "provinces are")} lost` : "", status: !over ? "open" : lost.size ? "missed" : "met", at: over && !lost.size ? Math.min(to, state.time) - 1 : null };
  }
  const need = g.need ?? 1, hits = events.filter(g.met), note = events.map((e) => g.gone?.(e)).findLast(Boolean) ?? "", met = hits.length >= need;
  return { need, have: Math.min(need, hits.length), note: met ? "" : note, status: met ? "met" : over || note ? "missed" : "open", at: met ? hits[need - 1].time : null };
}

function work(ctx) {
  const { world, rules, state, realmId: me } = ctx, S = rules.terrain.seasons, length = S.lengthDays * MS_PER_DAY, end = matchEnd(rules, state);
  /** @type {Goal[]} */
  const out = [];
  const used = new Set(), before = { tried: new Set(), land: "" };
  for (let from = 0, k = 0; from < end && (from < state.time || k === 0); from += length, k++) {
    const f = facts(ctx, from, before), to = Math.min(end, from + length);
    if (!f.mine.length) break; // the realm has fallen
    const land = LAND.map(([kind, make]) => ({ kind, .../** @type {any} */ (make(f)) })).find((g) => g.title);
    const could = HOME.map(([kind, make]) => ({ kind, .../** @type {any} */ (make(f)) })).filter((g) => g.title), fresh = could.filter((g) => !used.has(g.kind));
    const pool = fresh.length ? fresh : could;
    const home = k === 0 ? { kind: "works", ...works(f) } : pool[mix(`${state.gameSeed}|${me}|${k}`) % pool.length];
    used.add(home.kind);
    before.land = land.kind;
    if (land.go.kind === "province") before.tried.add(land.key);
    for (const g of [land, home]) out.push({ id: `${k}:${g.kind}:${g.key ?? ""}`, kind: g.kind, season: seasonAt(rules.terrain, from, world.scenario.startSeason), from, to, icon: g.icon, title: g.title, go: g.go, ...judge({ ...g, me }, ctx, from, to) });
  }
  return out;
}

/** The last answer: the overview asks twice a second, and the log rarely grows in between. */
let last = { key: /** @type {any[]} */ ([]), goals: /** @type {Goal[]} */ ([]) };

/** Every goal set so far, the oldest first. @param {Ctx} ctx @returns {Goal[]} */
export function councilGoals(ctx) {
  const { world, rules, state, realmId } = ctx;
  const key = [world, realmId, state.gameSeed, state.events.length, state.events.at(-1), Math.ceil(state.time / (rules.terrain.seasons.lengthDays * MS_PER_DAY)), Math.floor(state.time / (rules.terrain.seasons.lengthDays * MS_PER_DAY)), Boolean(state.result)];
  if (key.some((v, i) => v !== last.key[i])) last = { key, goals: work(ctx) };
  return last.goals;
}

/** The goals of the season that runs now; none once the match is over or the realm has fallen. */
export function goalsNow(ctx) {
  const { state, realmId } = ctx;
  if (state.result || state.realms[realmId].status !== "active") return [];
  return councilGoals(ctx).filter((g) => state.time >= g.from && state.time < g.to);
}

/** The day a moment belongs to, from 1. */
export const dayOf = (time) => Math.floor(time / MS_PER_DAY) + 1;

/** What the chronicle says of the goals on one day, and at the end of all. @param {Ctx} ctx */
export function goalsTold(ctx) {
  const goals = councilGoals(ctx), low = (g) => g.title.charAt(0).toLowerCase() + g.title.slice(1), n = goals.filter((g) => g.status === "met").length;
  return {
    onDay: (day) => {
      const set = goals.filter((g) => dayOf(g.from) === day), met = goals.filter((g) => g.at !== null && dayOf(g.at) === day);
      return [...(set.length ? [`the council's goals for ${label(set[0].season)}: ${set.map(low).join(", and ")}.`] : []), ...met.map((g) => `we met a goal of the council: ${low(g)}.`)];
    },
    inAll: goals.length ? `Of the council's ${goals.length} goals we met ${n === goals.length ? "every one" : n || "none"}.` : "",
  };
}
