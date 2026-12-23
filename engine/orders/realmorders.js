// Standing orders of a whole realm (M12, GDD §23 X2, D-056, D-167).
//
//   SetRealmOrder {id?, kind, …}: a new one, or with id the change of an old one. Kinds:
//     SendLeviesHome {season}: when the season begins, the levies called up in the realm's provinces
//         go home from every army that stands in its own land. Armies abroad, marching, fighting or
//         facing an enemy army follow as soon as they can, as long as the season lasts. Levies
//         without a home stay: they cost no production, and many would be lost.
//     RaiseLevies {season, unit, provinceId?}: when the season begins, one province (or all) raises
//         every company that is ready; as another levy where the unit's building is missing. Not
//         where an enemy army stands.
//     LimitRecruiting {maxPct}: a company waits to be trained while it would take the realm's gold
//         upkeep above maxPct of the gold its provinces make. Those in training finish.
//   ClearRealmOrder {id}
//
// A match is short: a season that won't begin again is refused. Carried out by realmOrderTick.

import { reject } from "./validate.js";
import { rosterProblem, missingBuilding, realmRoster } from "../recruitment.js";
import { readyLevies } from "../levies.js";
import { battleOf } from "../battles.js";
import { nextStartOf, REALM_ORDER_FIELDS } from "../realmorders.js";
import { seasonBegun } from "../seasons.js";
import { enemyArmyIn } from "./construction.js";
import { raiseLevies, sendCalledHome } from "./levies.js";
import { ownProvince, resumeTraining } from "./recruitment.js";

const SET_SCHEMA = {
  id: { type: "id", optional: true }, kind: { type: "enum", values: Object.keys(REALM_ORDER_FIELDS) },
  season: { type: "id", optional: true }, unit: { type: "id", optional: true }, provinceId: { type: "id", optional: true }, maxPct: { type: "integer", optional: true },
};
const OPTIONAL = new Set(["provinceId"]);

/** The order without its id: only the fields of its kind. */
const contentOf = (o) => Object.fromEntries(["kind", ...REALM_ORDER_FIELDS[o.kind]].map((k) => [k, o[k] ?? null]));
const same = (a, b) => JSON.stringify(contentOf(a)) === JSON.stringify(contentOf(b));

function badFields(p) {
  const fields = REALM_ORDER_FIELDS[p.kind];
  const extra = Object.keys(p).find((k) => k !== "id" && k !== "kind" && p[k] !== undefined && !fields.includes(k));
  if (extra) return reject("BadPayload", `${p.kind} takes no ${extra}`);
  const missing = fields.find((k) => !OPTIONAL.has(k) && p[k] === undefined);
  return missing ? reject("BadPayload", `${p.kind} needs ${missing}`) : null;
}

function validateSet(state, order, ctx) {
  const p = order.payload;
  const { rules, world, player } = ctx;
  const { max, limitPct } = rules.data.economy.realmOrders;
  const bad = badFields(p);
  if (bad) return bad;
  const list = state.players[player.id].realmOrders;
  if (p.id !== undefined && !list.some((o) => o.id === p.id)) return reject("UnknownRealmOrder", "There is no such standing order any more");
  const others = list.filter((o) => o.id !== p.id);
  if (p.id === undefined && list.length >= max) return reject("TooManyOrders", `You can have at most ${max} standing orders`);
  if (list.some((o) => same(o, p))) return reject("AlreadySet", "You have this standing order already");
  if (p.kind === "LimitRecruiting") {
    if (p.maxPct < limitPct.min || p.maxPct > limitPct.max) return reject("BadPayload", `maxPct must be from ${limitPct.min} to ${limitPct.max}`);
    return others.some((o) => o.kind === p.kind) ? reject("OneLimit", "You have a limit on upkeep already: change that one") : null;
  }
  if (!rules.terrain.seasons.order.includes(p.season)) return reject("UnknownSeason", `Unknown season "${p.season}"`);
  if (nextStartOf(rules, world, state.time, p.season) === null) return reject("SeasonPast", "That season doesn't begin again in this match");
  if (others.some((o) => o.season === p.season && o.kind !== p.kind)) return reject("Contradiction", "You can't raise levies and send them home in the same season");
  if (p.kind !== "RaiseLevies") return null;
  const problem = rosterProblem(rules.units, p.unit, world.realms[player.realmId]?.culture ?? null, "levy");
  if (problem) return reject(problem, "Your realm doesn't raise such levies");
  return p.provinceId === undefined ? null : ownProvince(state, ctx, p.provinceId).error ?? null;
}

function applySet(draft, order, ctx) {
  const p = order.payload;
  const player = draft.players[ctx.player.id];
  const next = { id: p.id ?? ctx.nextId("rule"), ...contentOf(p), ...(p.kind === "SendLeviesHome" && { waiting: [] }) };
  const at = player.realmOrders.findIndex((o) => o.id === next.id);
  if (at < 0) player.realmOrders.push(next); else player.realmOrders[at] = next;
  resumeTraining(draft, ctx, player.realmId);
}

function validateClear(state, order, ctx) {
  return state.players[ctx.player.id].realmOrders.some((o) => o.id === order.payload.id) ? null : reject("UnknownRealmOrder", "There is no such standing order any more");
}

function applyClear(draft, order, ctx) {
  const player = draft.players[ctx.player.id];
  player.realmOrders = player.realmOrders.filter((o) => o.id !== order.payload.id);
  resumeTraining(draft, ctx, player.realmId);
}

export const REALM_ORDERS = {
  SetRealmOrder: { schema: SET_SCHEMA, validate: validateSet, apply: applySet },
  ClearRealmOrder: { schema: { id: { type: "id" } }, validate: validateClear, apply: applyClear },
};

const withCalled = (state, realmId) => Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field" && Object.keys(a.homes).length).map((a) => a.id);

/** Can an army's levies leave it now? */
const canLeave = (state, a) => !a.move && !a.wait && !a.road && state.provinces[a.location].owner === a.owner && !battleOf(state, a.id) && !enemyArmyIn(state, a.location, a.owner);

function sendHome(draft, ctx, o, realmId, begun) {
  let companies = 0;
  const provinces = new Set();
  o.waiting = o.waiting.filter((id) => {
    const a = draft.armies[id];
    if (!a || !Object.keys(a.homes).length) return false; // merged, beaten, or sent home by hand
    if (!canLeave(draft, a)) return true;
    for (const [pid, { back }] of Object.entries(sendCalledHome(draft, ctx, a))) { companies += back; provinces.add(pid); }
    return false;
  });
  if (companies || (begun && o.waiting.length)) report(ctx, realmId, o, { companies, provinces: provinces.size, waiting: o.waiting.length });
}

function raise(draft, ctx, o, realmId) {
  const { rules, world } = ctx;
  let companies = 0;
  let provinces = 0;
  for (const pid of o.provinceId ? [o.provinceId] : world.provinceIds) {
    const prov = draft.provinces[pid];
    const n = readyLevies(prov);
    if (prov.owner !== realmId || n < 1 || enemyArmyIn(draft, pid, realmId)) continue;
    const kinds = [o.unit, ...realmRoster(rules.units, world.realms[realmId].culture, "levy")];
    const unit = kinds.find((u) => !missingBuilding(rules.buildings, u, prov.buildings));
    if (!unit) continue;
    raiseLevies(draft, ctx, pid, { [unit]: n });
    companies += n;
    provinces += 1;
  }
  report(ctx, realmId, o, { companies, provinces, waiting: 0 });
}

const report = (ctx, realm, o, what) => ctx.emit("RealmOrderCarriedOut", { realm, orderId: o.id, kind: o.kind, season: o.season, ...what });

/** Economy-tick system, right after the season has turned. */
export function realmOrderTick(draft, ctx) {
  if (!ctx.world) return;
  const begun = seasonBegun(ctx.rules, ctx.world, draft.time);
  for (const player of Object.values(draft.players)) {
    const { realmId } = player;
    for (const o of player.realmOrders) {
      const now = begun?.season === o.season && !player.steward;
      if (o.kind === "SendLeviesHome") {
        if (begun) o.waiting = now ? withCalled(draft, realmId) : [];
        if (o.waiting.length && !player.steward) sendHome(draft, ctx, o, realmId, now);
      } else if (o.kind === "RaiseLevies" && now) raise(draft, ctx, o, realmId);
      else if (o.kind === "LimitRecruiting") resumeTraining(draft, ctx, realmId);
    }
  }
}
