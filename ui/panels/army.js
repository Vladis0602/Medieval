// The army bar's content (D-108): who the selected army belongs to, its companies, where it is (a
// city, or holding a road) or going and when it arrives, and its commands: Move, Halt, Split,
// Merge, Disband (its levies, D-114), Raid (D-099) and Retreat to (the standing order, D-102). Picking a target, companies or
// an army to join replaces the companies and commands until it is confirmed or cancelled.
// Pure: armyInfo() gathers the facts, armyBarHtml() words them; armyBar.js puts them on the page.
// Whether an order would be accepted, and why not, comes from engine.checkOrder. The route (D-095)
// and the battle forecast (D-101) come from routePreview.js. PC and mobile share it.

import { ADD_PROMPT, aimLineHtml, messagesHtml } from "../parts/aimBar.js";
import { icon, unitIcon, unitPicture, shieldIcon } from "../parts/icons.js";
import { engineDamagePerHour } from "../../engine/siege.js";
import { realmCost, realmHours, siteEngines, siteCost, siteHours, siteEngineer, worksOf, placeName } from "../../engine/index.js";
import { costHtml } from "../parts/cost.js";
import { armyAnywhere, canMan, fortPoint, isAshore, planMove, samePoint, leviesIn, disbandPlan, armyProvince, provinceSupply, siegeStatus, forecastAssault, unitsRecovering, hasRoom, maxCompanies } from "../../engine/index.js";
import { MS_PER_DAY, MS_PER_HOUR } from "../../engine/time.js";
import { packHorsesPerDay } from "../../engine/pack.js";
import { packHtml } from "./packs.js";
import { forcedCost, previewMove, standingAt } from "../../engine/movement.js";
import { formatGameTime, listed, plural } from "../format.js";
import { esc, label, NO_COLOR, hexColor } from "../html.js";
import { armyName, honoursOf } from "../annals.js";
import { companies, strength, wholeCompanies } from "../map/armies.js";
import { battleOf, sideOf } from "../../engine/battles.js";
import { passNoteHtml, rosterCards, rosterHtml } from "../parts/unitCard.js";
import { infoHtml } from "../parts/info.js";
import { fedText, lossesNow, lossText, recoveryText } from "./losses.js";
import { daysText } from "./capture.js";
import { forecastHtml, forecastInfo } from "./forecast.js";
import { fortLevelDef } from "../../engine/forts.js";
import { commandCardHtml, commandInfo, leaderInfo } from "./commander.js";
import { holdingText, roadName } from "../parts/roadNames.js";
import { fortText } from "../parts/borderForts.js";
import { missionHtml, missionOffer } from "./agents.js";
import { refusal } from "./refusal.js";
import { roughArmy } from "./sight.js";
import { roughHours, routePreviewInfo, strengthPct, routeStopsHtml } from "./routePreview.js";
import { crossingStatus, voyageAhead, wayDetailsHtml, wayInfo, waySwitchHtml } from "./crossing.js";

/** "Hold the road" stops this far along the last road: just short of the border. */
const HOLD_SHARE = 0.45;

/**
 * @param {string} armyId
 * @param {import("../selection.js").Target|string|null} target  where it may be sent: a province or a road point
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @param {{near?: any, hold?: boolean, assault?: boolean, commander?: boolean, by?: "land"|"sea"|null}} [aim]  the road beside the target, whether to hold it instead; assault: work out storming the castle; commander: who could lead it
 */
export function armyInfo(armyId, target, ctx, { near = null, hold = false, assault = false, commander = false, by = null } = {}) {
  const { world, engine, state, playerId } = ctx;
  const a = armyAnywhere(state, armyId);
  if (!a) return null;
  const atSea = Boolean(state.voyages?.[armyId]);
  const rules = engine.rules;
  const own = a.owner === state.players?.[playerId]?.realmId;
  const now = state.time;
  const owner = world.realms[a.owner];
  const provName = (pid) => world.provinces[pid]?.name ?? pid;
  const units = Object.entries(a.units ?? {}).filter(([, n]) => n > 0)
    .map(([id, n]) => ({ id, name: rules.units[id]?.name ?? label(id), count: n, lost: a.lost?.[id] ?? 0, icon: unitIcon(rules, id), picture: unitPicture(rules, id), cards: rosterCards(rules, a, id), unique: Boolean(rules.units[id]?.culture) }));
  if (own && !atSea) for (const id of unitsRecovering(rules, world, state, a)) { const u = units.find((x) => x.id === id); if (u) u.recovering = true; }
  const { text: status, etaAt, fighting } = armyStatus(a, ctx);
  const goal = typeof target === "string" ? { province: target } : target;
  const straight = goal ? wayInfo(armyId, goal, ctx, by) : null;
  const road = goal && own && !atSea && !straight?.sea ? holdOption(a, goal, near, straight, ctx) : null;
  const pid = goal?.province ?? null;
  const order = hold && road ? road : straight;
  const onLand = own && !atSea && a.role === "field" && !fighting;
  const losses = onLand ? lossesNow(a, ctx) : null, fedMs = onLand && !a.move ? foodLeft(a, ctx) : null;
  return {
    id: armyId, name: armyName(a, ctx), honours: own ? honoursText(armyId, ctx) : "", own, ownerName: owner?.name ?? a.owner, color: hexColor(owner?.color, NO_COLOR),
    companies: companies(a), rough: roughArmy(a), strength: a.units ? strength(a) : 1, units, status, fighting, etaAt,
    hoursLeft: etaAt === null ? null : (etaAt - now) / MS_PER_HOUR,
    province: atSea || !world.provinces[a.location] ? null : { id: a.location, name: provName(a.location) },
    atSea, ashore: isAshore(state, a) ? { damage: a.ashore.damage, hours: (a.ashore.until - now) / MS_PER_HOUR } : null, recovery: own && !atSea ? recoveryText(a, ctx) : null,
    spy: own || atSea || a.role !== "field" ? null : missionOffer("shadow", armyId, ctx),
    order, here: Boolean(near), holdRoad: road, hold: Boolean(hold && road), aimedAt: goal ? { ...goal, name: pid ? provName(pid) : "that road" } : null,
    ...leaderInfo(a, ctx), command: commander && own && a.role === "field" ? commandInfo(a, ctx, refusal) : null,
    commandable: own && a.role === "field", pass: own && a.role === "field" && !atSea && !fighting, raiding: Boolean(a.raiding), pack: Boolean(a.pack), packs: own && a.role === "field" && !fighting && !atSea ? { on: Boolean(a.pack), perDay: packHorsesPerDay(rules, a.units), rules: rules.terrain.packHorses } : null, forced: Boolean(a.forced), force: own && a.role === "field" && !fighting && !atSea && !order?.sea ? forceInfo(a, order, ctx) : null, slowedPct: rules.buildings.raiding.raiderSlowedPct,
    blocked: own && a.role === "field" ? (atSea ? atSeaCommands(state.voyages[armyId]) : blockedCommands(a, fighting, ctx)) : {},
    together: own && !atSea ? armiesTogether(a, state).map((b) => ({ id: b.id, name: armyName(b, ctx), companies: companies(b), fits: hasRoom(rules, a, b) })) : [],
    max: maxCompanies(rules),
    levies: own && !atSea && a.role === "field" ? leviesOf(a, ctx) : null,
    losing: losses ? lossText(losses, "here") : "", losingPct: (losses?.pctPerHour ?? 0) * 24,
    food: fedMs === null ? "" : `The land here feeds it for ${fedText(fedMs)}`, foodShort: fedMs === null ? "" : fedMs < MS_PER_DAY ? "<1 day" : plural(Math.round(fedMs / MS_PER_DAY), "day", "days"),
    siege: own && !atSea && a.role === "field" && !fighting ? siegeInfo(a, ctx, assault) : null,
    siegeOrder: a.siegeOrder, stormMinPct: Math.round(rules.buildings.fortifications.stormOrder.minStrengthLeft * 100),
    standing: a.standing ? { provinceId: a.standing.provinceId, name: provName(a.standing.provinceId) } : null,
    retreatTo: own && pid && !atSea ? { provinceId: pid, name: provName(pid), blocked: refusal("SetStandingOrder", { armyId, kind: "RetreatIfStronger", provinceId: pid }, ctx)?.reason ?? "" } : null,
  };
}

/**
 * What a forced march would change (D-177): on the march being aimed, or the one under way or planned.
 * @returns {{hours: number, usual: number, pct: number}|null}  hours from now with and without it, and the strength it costs; null: no march
 */
function forceInfo(a, order, { world, engine, state }) {
  const goal = order ? (order.blocked ? null : order.road ? { province: order.road.a, toward: order.road.b, frac: order.road.f, via: order.via } : { province: order.provinceId, via: order.via })
    : a.move ? marchGoal(a) : a.wait?.target ?? null;
  if (!goal) return null;
  const { rules } = engine;
  // From where it stands: the stretch under way would be timed anew too.
  const here = a.move ? { ...a, move: null, ...standingAt(a, state.time) } : a;
  const [usual, fast] = [false, true].map((forced) => planMove(rules, world, state, { ...here, forced }, state.time, goal));
  if (!usual || !fast) return null;
  const hours = (p) => (p.arriveAt - state.time) / MS_PER_HOUR;
  return { hours: hours(fast), usual: hours(usual), pct: forcedCost(rules, world, state, { ...here, forced: true }, state.time, fast) };
}

/** How long others' land still feeds an army that stays (D-120), in ms; null at home or when it is hungry already. */
const foodLeft = (a, { world, engine, state }) => provinceSupply(engine.rules, world, state, armyProvince(a, state.time), a.owner, a).fedMs;

/**
 * What an army is doing, in words, and when a march of the player's own arrives.
 * @returns {{text: string, etaAt: number|null, fighting: boolean}}
 */
export function armyStatus(a, { world, engine, state, playerId }) {
  const provName = (pid) => world.provinces[pid]?.name ?? pid;
  const battle = battleOf(state, a.id);
  const ships = battle ? null : crossingStatus(a, { world, engine, state, playerId });
  if (ships) return { ...ships, fighting: false };
  if (a.move) {
    const goal = marchGoal(a);
    const r = a.owner === state.players?.[playerId]?.realmId ? planMove(engine.rules, world, state, a, state.time, goal) ?? planMove(engine.rules, world, state, a, state.time, { ...goal, via: [] }) : null;
    const fort = goal.toward === undefined ? "" : fortText(engine.rules, world, state, { a: goal.province, b: goal.toward, f: goal.frac });
    const where = fort ? `the ${fort}` : goal.toward === undefined ? provName(goal.province) : roadName(world, { a: goal.province, b: goal.toward, f: goal.frac });
    return { text: `${a.move.retreat ? "Retreating to" : r || !state.sight ? a.forced ? "Hurrying to" : "Marching to" : "On the road to"} ${where}`, etaAt: r ? r.arriveAt : null, fighting: Boolean(battle) };
  }
  const text = battle ? `Fighting a battle ${battle.road ? `on ${roadName(world, battle.road)}` : `in ${provName(battle.provinceId)}`}`
    : a.road ? (fortText(engine.rules, world, state, a.road) && `In the ${fortText(engine.rules, world, state, a.road)}`) || holdingText(world, a.road, a.location) : `In ${provName(a.location)}`;
  if (a.wait && !battle) { // it leaves later, to arrive with others (D-171)
    const t = a.wait.target;
    const where = t.toward === undefined ? provName(t.province) : roadName(world, { a: t.province, b: t.toward, f: t.frac });
    return { text: `Leaves in ${roughHours((a.wait.leaveAt - state.time) / MS_PER_HOUR)} for ${where}`, etaAt: a.wait.arriveAt, fighting: false };
  }
  return { text, etaAt: null, fighting: Boolean(battle) };
}

/** The siege this army takes part in, for its stance buttons (D-121), or null. */
function siegeInfo(a, ctx, assault) {
  const { world, engine, state } = ctx;
  const s = a.move ? null : siegeStatus(engine.rules, world, state, a.location);
  if (!s?.armies.includes(a.id)) return null;
  return {
    leader: s.realm === a.owner ? "" : world.realms[s.realm]?.name ?? s.realm,
    allies: s.realms.filter((r) => r !== a.owner).map((r) => world.realms[r]?.name ?? r),
    name: world.provinces[a.location]?.name ?? a.location, fort: fortLevelDef(engine.rules.buildings, s.fortLevel)?.name ?? "fort",
    stance: s.stance, breached: s.breached, walls: s.hp / s.fullHp, breachAt: s.breachAt, armies: s.armies.filter((id) => state.armies[id].owner === a.owner).length,
    food: state.provinces[a.location].food / s.speed, engines: s.perHour > 0,
    noBombard: s.stance === "bombard" ? "" : refusal("SiegeStance", { armyId: a.id, stance: "bombard" }, ctx)?.reason ?? "",
    works: worksInfo(a, s, ctx),
    forecast: assault ? forecastInfo(forecastAssault(engine.rules, world, state, a.id), { world, state, rules: engine.rules }) : null,
  };
}

/** The realm's yard at the siege (D-124): engines on order, and what else it can build there. */
function worksInfo(a, siege, { world, engine, state, playerId }) {
  const { rules } = engine;
  const { terrain } = world.provinces[a.location];
  const engineer = siteEngineer(state, siege.armies.map((id) => state.armies[id]).filter((b) => b.owner === a.owner));
  const S = rules.terrain.siegeOnSite;
  const fx = sideOf(rules, state, siege.armies, a.location).effects;
  return {
    max: S.activePerSiege + S.queuePerSiege, engineer, terrain: label(terrain).toLowerCase(), stock: state.realms[a.owner].resources,
    jobs: worksOf(state.provinces[a.location], a.owner).map((j) => ({
      id: j.id, name: rules.units[j.unit].name, icon: unitIcon(rules, j.unit, { cls: "icon-lg" }), active: j.startedAt !== null,
      hoursLeft: j.startedAt === null ? null : Math.max(0, (j.finishAt - state.time) / MS_PER_HOUR),
      progress: j.startedAt === null ? 0 : Math.max(0, Math.min(1, (state.time - j.startedAt) / (j.finishAt - j.startedAt))),
      refundPct: j.startedAt === null ? 1 : rules.buildings.recruitment.cancelRefund,
    })),
    options: siteEngines(rules.units, world.realms[a.owner]?.culture ?? null).map((unit) => {
      const perHour = engineDamagePerHour(rules, { [unit]: 1 }, siege.fortLevel, terrain, fx);
      return {
        unit, name: rules.units[unit].name, icon: unitIcon(rules, unit, { cls: "icon-lg" }), cost: realmCost(rules, world, state, a.owner, "force", siteCost(rules, unit, terrain)), hours: realmHours(rules, world, state, a.owner, "force", siteHours(rules, unit, terrain, engineer)),
        breachHours: siege.breached || !(perHour > 0) ? null : siege.hp / perHour,
        blocked: refusal("BuildEngine", { armyId: a.id, unit }, { engine, state, playerId })?.reason ?? "",
      };
    }),
  };
}

/** The army's levy companies and where they would go if disbanded (D-114). */
function leviesOf(a, { world, engine, state }) {
  const units = Object.entries(leviesIn(engine.rules, a)).map(([id, n]) => ({ id, name: engine.rules.units[id].name, count: n, icon: unitIcon(engine.rules, id) }));
  if (!units.length) return null;
  const home = state.provinces[a.location].owner === a.owner; // elsewhere they can't be disbanded
  const homes = !home ? [] : Object.entries(disbandPlan(engine.rules, world, state, a)).map(([pid, h]) => ({ name: world.provinces[pid]?.name ?? pid, kept: h.kept, lost: h.back - h.kept }));
  return { units, homes, all: units.length === Object.keys(a.units).length };
}

/** The player's other field armies standing in the same place. */
function armiesTogether(a, state) {
  if (a.move) return [];
  return Object.values(state.armies).filter((b) => b.id !== a.id && b.owner === a.owner && b.role === "field" && !b.move
    && (a.road || b.road ? Boolean(a.road && b.road) && samePoint(a.road, b.road) : a.location === b.location));
}

/** At sea an army can only be sent to another coast. */
function atSeaCommands(v) {
  const why = "It is at sea";
  return { ...(v.retreat && { move: "These ships are turning back" }), halt: why, split: why, merge: why, disband: why, raid: why, orders: why, commander: why, force: why, pack: why };
}

/** For each command that can't be used now, the reason in words. */
function blockedCommands(a, fighting, ctx) {
  const out = {};
  const busy = fighting ? "It is fighting a battle" : a.move ? "Halt the army first" : "";
  if (fighting || a.move?.retreat) out.move = fighting ? busy : "It is retreating";
  if ((!a.move && !a.wait && !ctx.state.embarks?.[a.id]) || fighting) out.halt = fighting ? busy : "It isn't marching";
  else out.halt = refusal("Halt", { armyId: a.id }, ctx)?.reason ?? "";
  const whole = Object.entries(a.units).find(([, n]) => n >= 1);
  out.split = busy || (companies(a) < 2 || !whole ? "One company can't be split" : refusal("Split", { armyId: a.id, units: { [whole[0]]: 1 } }, ctx)?.reason ?? "");
  const near = armiesTogether(a, ctx.state), { rules } = ctx.engine;
  out.merge = busy || (!near.length ? "No other army of yours is here" : near.some((b) => hasRoom(rules, a, b)) ? "" : `An army holds at most ${maxCompanies(rules)} companies. Split some off first`);
  const home = refusal("Disband", { armyId: a.id }, ctx);
  if (!siegeStatus(ctx.engine.rules, ctx.world, ctx.state, a.location)?.armies.includes(a.id)) out.assault = "It isn't besieging a fort";
  else if (busy) out.assault = busy;
  if (busy) out.commander = busy;
  if (fighting) out.force = busy;
  out.disband = busy || (home?.reason ?? "");
  return Object.fromEntries(Object.entries(out).filter(([, why]) => why));
}

/**
 * Stopping on a road instead of marching all the way: the point picked on a road (D-249), else on the last
 * road of the route: in a border fort there that the realm may man (D-208), or just short of the border. Null when the engine wouldn't allow it.
 */
function ownFort({ state, playerId }, a, b) {
  const { realmId } = state.players[playerId];
  const [pid, to] = [[b, a], [a, b]].find(([p, q]) => canMan(state, realmId, p) && fortPoint(state, p, q)) ?? [];
  return pid ? fortPoint(state, pid, to) : null;
}
function holdOption(a, goal, near, straight, ctx) {
  if (goal.road || goal.via) return null;
  const next = ctx.world.provinces[a.location]?.neighbors.some((n) => n.id === goal.province);
  const path = straight?.path ?? [];
  const last = path.slice(-2);
  const ends = last.length === 2 ? last : next ? [a.location, goal.province] : null;
  const road = near ?? (ends && ownFort(ctx, ...ends)) ?? (last.length === 2 ? { a: last[0], b: last[1], f: HOLD_SHARE } : next ? { a: a.location, b: goal.province, f: HOLD_SHARE } : null);
  const preview = road && routePreviewInfo(a.id, { road }, ctx);
  return preview && !preview.blocked ? preview : null;
}

/** Where a moving army is going and through which cities, as a planMove target: a city, or the road point it halts at. */
export function marchGoal(a) {
  const m = a.move;
  const way = m.leg ? [m.leg.toFrac === 1 ? m.leg.b : m.leg.a, ...m.path] : m.path;
  if (m.point) return { province: m.point.a, toward: m.point.b, frac: m.point.f, via: way };
  if (!m.path.length && m.leg && m.leg.toFrac > 0 && m.leg.toFrac < 1) return { province: m.leg.a, toward: m.leg.b, frac: m.leg.toFrac };
  return { province: m.dest, via: way.slice(0, -1) };
}

/**
 * What the map writes at the end of the way of an army of the player's: the place, when it arrives, and when it comes
 * to each city before (D-296); with ships ordered also the voyage before it. Null for one that goes nowhere.
 * @returns {{name: string, eta: number, startAt?: number, times?: number[], voyage?: ReturnType<typeof voyageAhead>}|null}
 */
export function wayTold(armyId, ctx) {
  const { world, engine, state } = ctx;
  const a = armyAnywhere(state, armyId);
  if (!a) return null;
  const { etaAt } = armyStatus(a, ctx);
  const dest = state.voyages?.[armyId]?.dest ?? state.embarks?.[armyId]?.dest;
  const goal = a.move ? marchGoal(a) : a.wait?.target;
  if (etaAt === null || (!dest && !goal)) return null;
  const name = world.provinces[dest ?? goal.province]?.name ?? "";
  if (state.embarks?.[armyId]) return { name, eta: etaAt, voyage: voyageAhead(a, ctx) };
  if (dest || a.wait || a.move.retreat) return { name, eta: etaAt };
  const p = previewMove(engine.rules, world, state, a, state.time, goal);
  return p ? { name: goal.toward === undefined ? name : "On the road", eta: p.arriveAt, startAt: p.startAt, times: [...p.steps.map((s) => s.arriveAt), ...(goal.toward === undefined ? [] : [p.arriveAt])] } : { name, eta: etaAt };
}

/** The same for several armies: at the end of the way of the last to arrive, if all go to the same place. */
export function groupTold(ids, ctx) {
  const told = ids.map((id) => /** @type {const} */ ([id, wayTold(id, ctx)])).filter(([, t]) => t);
  if (!told.length || new Set(told.map(([, t]) => t.name)).size > 1) return {};
  return Object.fromEntries([told.reduce((a, b) => (b[1].eta > a[1].eta ? b : a))]);
}

/** @typedef {NonNullable<ReturnType<typeof armyInfo>>} ArmyInfo */

const companyText = (n) => plural(n, "company", "companies");
const cancelBtn = `<button type="button" class="btn btn-secondary" data-army-cancel>Cancel</button>`;
const backBtn = cancelBtn.replace("Cancel", "Back");

/** "Victor at Nyitra and Brno", with how many more. */
function honoursText(id, ctx) {
  const places = [...new Set(honoursOf(id, ctx).map((b) => placeName(ctx.world, b.provinceId)))];
  return places.length ? `Victor at ${listed(places.length > 2 ? [...places.slice(0, 2), `${places.length - 2} more`] : places)}` : "";
}

/** Name, owner, size, and what it is doing. */
function headHtml(a, stepper, marks = "") {
  const eta = a.etaAt === null ? "" : ` · arrives ${esc(formatGameTime(a.etaAt))}`;
  const facts = [a.own ? "" : esc(a.ownerName), a.rough || companyText(a.companies), a.own && a.companies >= a.max ? "full" : "", a.strength < 0.995 ? `${Math.round(a.strength * 100)}% strength` : ""].filter(Boolean).join(" · ");
  return `<header class="army-head"><span class="army-shield" style="--realm:${esc(a.color)}">${shieldIcon(a.color)}</span>
<div class="army-title"><h2 id="army-title">${esc(a.name)} <span class="muted">${facts}</span></h2>
<p class="${a.fighting ? "fight" : "muted"}">${a.fighting ? `${icon("swords")} ` : ""}${esc(a.status)}${eta}</p></div>${marks && `<div class="army-marks">${marks}</div>`}
${a.province ? `<button type="button" class="btn btn-secondary btn-icon" data-province="${esc(a.province.id)}" aria-label="Open ${esc(a.province.name)}" data-hint="Open ${esc(a.province.name)}">${icon("castle")}</button>` : ""}${stepper}<button type="button" class="btn btn-secondary btn-icon" data-deselect-army aria-label="Deselect ${esc(a.name)}" data-hint="Deselect (Esc)">${icon("close")}</button></header>`;
}

/** The head's marks (D-342): a sign, a word or number, and the whole story in its tooltip. */
const markHtml = (cls, glyph, short, text) => `<span class="army-mark ${cls}" role="note" tabindex="0" data-hint="${esc(text)}" aria-label="${esc(text)}">${icon(glyph)}${short ? `<span aria-hidden="true">${esc(short)}</span>` : ""}</span>`;

/** What wears the army down or restores it (D-117, D-179), and what it is told to do besides marching. */
function marksHtml(a) {
  const r = a.recovery, told = a.commandable;
  return [
    a.losing && markHtml("is-bad", "warning", `−${a.losingPct < 1 ? "<1" : Math.round(a.losingPct)}%/day`, `${a.losing}.`),
    a.ashore && markHtml("is-bad", "ship", `${Math.round(a.ashore.damage * 100)}%`, `Just off the ships: fights at ${Math.round(a.ashore.damage * 100)}% here for another ${roughHours(a.ashore.hours)}.`),
    r && (r.days === null ? markHtml("is-off", "cross", "", `${r.text}. ${r.hint}`) : markHtml("is-good", "cross", r.days < 1 ? "<1 day" : plural(Math.round(r.days), "day", "days"), `${r.text}. ${r.hint}`)),
    a.food && markHtml("", "grain", a.foodShort, `${a.food}.`),
    told && a.raiding && markHtml("is-bad", "flame", "Raiding", `Raiding: loots enemy provinces where it stands, doesn't besiege, and marches ${Math.round(a.slowedPct * 100)}% slower.`),
    told && a.siegeOrder !== "blockade" && markHtml("", a.siegeOrder === "assault" ? "swords" : "trebuchet", "", a.siegeOrder === "assault" ? "Storms forts when it would win. Change it under Orders." : "Bombards forts when it has an engine. Change it under Orders."),
    told && a.standing && markHtml("", "retreat", "", `Falls back to ${a.standing.name} before a stronger army. Change it under Orders.`),
    a.honours && markHtml("is-proud", "crown", "", a.honours),
  ].filter(Boolean).join("");
}

function unitsHtml(a) {
  if (a.rough) return `<p class="army-note muted">${icon("eye")} Too far away to count${infoHtml("An army counts companies to half the distance it sees (the dashed ring when you select it), light cavalry as far as it sees.")}</p>`;
  return rosterHtml(a.units, { leader: a.leader, rider: a.rider && { name: a.rider.name, hours: roughHours(a.rider.hours) }, empty: a.commandable ? a.noLeader : "", color: a.color, change: a.commandable && !a.blocked.commander, pass: a.pass });
}

/** The siege: food and walls, and what the besiegers do (D-121). */
function siegeHtml(a, mode) {
  const s = a.siege;
  if (!s) return "";
  const food = s.food > 0 ? `food for ${daysText(s.food)}` : "the garrison is starving";
  const walls = s.breached ? "walls breached" : `walls ${Math.ceil(s.walls * 100)}%${s.breachAt === null ? "" : `, breached about ${esc(formatGameTime(s.breachAt))}`}`;
  const lead = s.leader ? `${s.leader} leads this siege` : "";
  const btn = (id, name, glyph, why = lead) => `<button type="button" class="btn btn-secondary" data-siege="${id}" aria-pressed="${s.stance === id}"${why || s.stance === id ? " disabled" : ""}>${icon(glyph)} ${name}</button>`;
  return `<section class="army-siege" aria-label="Siege of ${esc(s.name)}"><p>${icon("castle")} <strong>Siege of ${esc(s.name)}</strong> <span class="muted">${esc(s.fort)}: ${food}, ${walls}</span></p>${s.allies.length ? `<p class="muted">With ${esc(s.allies.join(" and "))}. ${lead ? `${esc(lead)}${infoHtml("The leader picks the stance and gets the province.")}` : `You lead${infoHtml("The leader picks the stance and gets the province.")}`}</p>` : ""}
<div class="siege-stances">${btn("blockade", "Blockade", "hand")}${btn("bombard", "Bombard", "trebuchet", lead || s.noBombard)}<button type="button" class="btn btn-secondary" data-command="assault" aria-pressed="${mode === "assault"}">${icon("swords")} Storm the fort</button><button type="button" class="btn btn-secondary" data-command="engines" aria-pressed="${mode === "engines"}">${icon("gear")} Build engines</button></div>${worksLine(s.works)}${
    s.noBombard && !lead && !s.breached ? `<p class="muted">${esc(s.noBombard)}.</p>` : ""}</section>`;
}

/** "Building Battering Ram: 4 h left, 1 more waiting", under the stances. */
function worksLine({ jobs }) {
  const now = jobs.find((j) => j.active);
  if (!now) return "";
  const waiting = jobs.length - 1;
  return `<p class="muted">${icon("gear")} Building ${esc(now.name)}: ${roughHours(now.hoursLeft)} left${waiting ? `, ${waiting} more waiting` : ""}.</p>`;
}

/** The siege engines being built at the siege, and the ones that can be ordered (D-124). */
function enginesCard(a) {
  if (!a.siege) return { body: `<p class="blocked">This army isn't besieging a fort.</p>`, foot: backBtn };
  const w = a.siege.works;
  const job = (j) => {
    const refund = ` (${Math.round(j.refundPct * 100)}% back)`;
    return `<li class="build-option" data-job="${esc(j.id)}">${j.icon}<div class="build-text"><strong>${esc(j.name)}</strong><br><span class="muted">${j.active ? `${roughHours(j.hoursLeft)} left<span class="meter build"><span style="width:${(j.progress * 100).toFixed(1)}%"></span></span>` : "waiting"}</span></div>
<button type="button" class="btn btn-secondary" data-cancel-engine="${esc(j.id)}" aria-label="Cancel ${esc(j.name)}${refund}" data-hint="Cancel${refund}">Cancel</button></li>`;
  };
  const option = (o) => `<li class="build-option${o.blocked ? " is-blocked" : ""}" data-tip="unit:${esc(o.unit)}">${o.icon}<div class="build-text"><strong>${esc(o.name)}</strong><br>${costHtml(o.cost, w.stock)}
<br><span class="muted">${roughHours(o.hours)} to build${o.breachHours === null ? "" : ` · one alone breaches these walls in ${roughHours(o.breachHours)}`}</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-build-engine="${esc(o.unit)}"${o.blocked ? " disabled" : ""} aria-label="Build ${esc(o.name)}">Build</button></li>`;
  return {
    body: `<h3>Siege engines for ${esc(a.siege.name)}${w.jobs.length ? ` <span class="muted">${w.jobs.length} of ${w.max}</span>` : ""}${infoHtml(`Timber and time are for ${w.terrain}.${w.engineer ? " Your Siege Engineer builds faster." : ""} Finished engines join this army; unfinished ones are refunded when the siege ends.`)}</h3>
${w.jobs.length ? `<ul class="plain cards build-list">${w.jobs.map(job).join("")}</ul>` : ""}<ul class="plain cards build-list">${w.options.map(option).join("")}</ul>`,
    foot: backBtn,
  };
}

/** The confirm card of an assault: the expected result from the real combat code. */
function assaultCard(a) {
  const s = a.siege;
  if (!s) return { body: `<p class="blocked">This army isn't besieging a fort.</p>`, foot: cancelBtn };
  const who = s.armies > 1 ? `All ${s.armies} of your armies here attack.` : "The army attacks at once.";
  const camp = s.allies.length ? " Your allies attack only if they choose to." : "";
  return {
    body: `<h3>Storm ${esc(s.name)}</h3>${forecastHtml(s.forecast, { full: true })}<p class="muted">${who}${camp} If it breaks, it retreats to your own land and ${s.allies.length ? "your allies carry on the siege" : "the siege ends"}.</p>`,
    foot: `${cancelBtn}<button type="button" class="btn btn-danger" data-assault-go>${icon("swords")} Storm the walls</button>`,
  };
}

/** The switch of the forced march, with what it brings and costs; "" without a march. */
function forceHtml(a) {
  const f = a.force;
  if (!f) return "";
  const text = f.pct > 0 ? `${roughHours(f.hours)}, not ${roughHours(f.usual)}; costs ${strengthPct(f.pct)} strength` : "Only in your own and your allies' land";
  return `<button type="button" class="switch army-switch" data-command="force" aria-pressed="${a.forced}"${f.pct > 0 || a.forced ? "" : " disabled"} data-hint="Hurry through your own and your allies' land, until this march ends (Q)."><span>Forced march <span class="muted">${text}</span></span></button>`;
}

/** What each command does, for its tooltip. */
const COMMAND_HINTS = {
  move: "Pick a province, or any point on a road. Or right-click there, or drag the army there.", halt: "Stop marching.",
  split: "Send some companies off as a new army.", merge: "Join another of your armies standing here. An army holds a limited number of companies, and its commander.",
  disband: "Send this army's levies home.",
  raid: "Loot enemy provinces where the army stands instead of besieging them.", orders: "What to do at a fort, and where to fall back to when a stronger army attacks.",
};

/** The row of commands. One that can't be used stays pressable: it says why. */
function commandsHtml(a, mode) {
  const cmd = (id, name, glyph, key, extra = "") => {
    const why = a.blocked[id];
    return `<button type="button" class="btn btn-secondary command" data-command="${id}"${why ? ` aria-disabled="true"` : ""}${extra} data-hint="${esc(why ?? `${COMMAND_HINTS[id]}${key ? ` (${key})` : ""}`)}">${icon(glyph)}<span>${name}</span></button>`;
  };
  const on = (m) => ` aria-pressed="${mode === m}"`;
  return `<div class="army-commands" role="group" aria-label="Commands">${cmd("move", "Move", "move", "M", on("move"))}${cmd("halt", "Halt", "halt", "H")}${
    cmd("split", "Split", "split", "")}${cmd("merge", "Merge", "merge", "")}${
    cmd("disband", "Disband", "home", "", on("disband"))}${cmd("raid", a.raiding ? "Stop raid" : "Raid", "flame", "P", ` aria-pressed="${a.raiding}"`)}${cmd("orders", "Orders", "flag", "", on("orders"))}</div>`;
}

/** What an army can be ordered to do at a castle (D-126). */
const SIEGE_ORDERS = {
  blockade: { name: "Blockade", glyph: "hand", text: () => "Starve the garrison out." },
  bombard: { name: "Bombard", glyph: "trebuchet", text: () => "Batter the walls once it has a siege engine; starve the garrison meanwhile." },
  assault: { name: "Storm", glyph: "swords", text: (a) => `Storm once the forecast says you win with ${a.stormMinPct}% strength left; until then bombard or blockade. All your armies there attack together.` },
};

/** The three siege orders as buttons, and what the chosen one means. */
function siegeOrderHtml(a) {
  return `<div class="order-choice" role="group" aria-label="What to do at a fort">${Object.entries(SIEGE_ORDERS).map(([id, o]) =>
    `<button type="button" class="btn btn-secondary" data-siege-order="${id}" aria-pressed="${a.siegeOrder === id}"${a.siegeOrder === id ? " disabled" : ""}>${icon(o.glyph)} ${o.name}</button>`).join("")}</div>
<p class="muted">${esc(SIEGE_ORDERS[a.siegeOrder].text(a))}</p>`;
}

/** The card of the army's standing orders: at a castle (D-126) and against a stronger army (D-102). */
function ordersCard(a) {
  return {
    body: `<h3>At a fort</h3>${siegeOrderHtml(a)}
<h3>If a stronger army attacks</h3><p class="muted">${a.standing ? `Retreat to <strong>${esc(a.standing.name)}</strong> without a fight.` : "Stand and fight."}</p>
<div class="order-retreat"><button type="button" class="btn btn-secondary" data-command="retreat">${icon("retreat")} ${a.standing ? "Choose another province" : "Choose where to retreat"}</button>${
  a.standing ? `<button type="button" class="btn btn-secondary" data-standing="clear" aria-label="Cancel the standing order of ${esc(a.name)}">Stand and fight</button>` : ""}</div>`,
    foot: backBtn,
  };
}

/** The confirm card of a march: where, how long, what to expect, and the two ways to do it. */
function moveCard(a, adding) {
  const o = a.order;
  if (!o) return { body: `<h3>${esc(a.name)} is already there or on its way</h3>`, foot: cancelBtn };
  const attack = o.forecast?.kind === "battle";
  const verb = attack ? "Attack" : o.type === "Redirect" ? "Redirect" : o.type === "Embark" ? "Cross" : o.type === "RedirectVoyage" ? "Sail" : "Move";
  const title = o.road ? `${attack ? "Attack on" : o.fort ? "Man" : "Hold"} ${o.provinceName}` : `${verb}${attack ? "" : " to"} ${o.provinceName}`;
  const choice = a.holdRoad
    ? `<div class="army-choice" role="group" aria-label="Where to stop">
<button type="button" class="btn btn-secondary" data-hold="0" aria-pressed="${!a.hold}">Go to ${esc(a.aimedAt.name)}</button>
<button type="button" class="btn btn-secondary" data-hold="1" aria-pressed="${a.hold}">${icon(a.holdRoad.fort ? "tower" : "road")} ${a.holdRoad.fort ? "Man the fort" : a.here ? "Stop at this point" : "Hold the road"}</button></div>` : "";
  const stops = a.atSea ? "" : routeStopsHtml(a.aimedAt?.via ?? null, adding);
  const side = o.road && !o.blocked && o.sideName ? `<br><span class="muted">Stops on ${esc(o.sideName)}'s side of the border</span>` : "";
  return {
    body: `<h3>${esc(title)}</h3>${stops}${waySwitchHtml(o)}${choice}<div class="army-route">${o.blocked ? `<p class="blocked">${esc(o.blocked)}</p>` : `${wayDetailsHtml(o).replace(/^<br>/, "")}${side}`}</div>${o.forecast?.kind === "walls" && !o.blocked && !a.raiding ? `<h3>When it arrives</h3>${siegeOrderHtml(a)}` : ""}`,
    foot: `${cancelBtn}<button type="button" class="btn" data-move="${o.type}" data-target="${esc(o.target)}"${o.blocked ? " disabled" : ""}>${icon(attack ? "swords" : o.sea ? "ship" : "move")} ${verb}</button>`,
  };
}

/** The confirm card of "Retreat to" (D-102). */
function retreatCard(a) {
  const r = a.retreatTo;
  if (!r) return { body: `<p class="blocked">Pick a province, not a road.</p>`, foot: cancelBtn };
  return {
    body: `<h3>Retreat to ${esc(r.name)} if attacked by a stronger army</h3>
<p class="muted">${a.standing ? `Replaces the order to fall back to ${esc(a.standing.name)}. ` : ""}It marches off as soon as it sees a much stronger enemy coming, and at the latest when one attacks and the forecast says it would lose.</p>${r.blocked ? `<p class="blocked">${esc(r.blocked)}</p>` : ""}`,
    foot: `${cancelBtn}<button type="button" class="btn" data-standing="set" data-target="${esc(r.provinceId)}"${r.blocked ? " disabled" : ""}>${icon("retreat")} Set order</button>`,
  };
}

/** Pick companies for a new army. Only whole companies can leave. */
function splitCard(a, split) {
  const picked = Object.values(split).reduce((s, n) => s + n, 0);
  const total = a.units.reduce((s, u) => s + u.count, 0);
  const rows = a.units.map((u) => {
    const n = split[u.id] ?? 0, max = Math.floor(u.count + 1e-9);
    const step = (by, glyph, word) => `<button type="button" class="btn btn-secondary btn-icon" data-split-unit="${esc(u.id)}" data-by="${by}" data-max="${max}"${(by < 0 ? n <= 0 : n >= max) ? " disabled" : ""} aria-label="${word} ${esc(u.name)}">${icon(glyph)}</button>`;
    return `<li><span class="unit">${u.icon}${esc(u.name)}</span><span class="stepper">${step(-1, "minus", "One fewer")}<output>${n} / ${wholeCompanies(u.count)}</output>${step(1, "plus", "One more")}</span></li>`;
  }).join("");
  const all = picked >= total;
  return {
    body: `<h3>Companies for the new army</h3><ul class="plain split-list">${rows}</ul>${all ? `<p class="blocked">At least one company must stay.</p>` : ""}`,
    foot: `${cancelBtn}<button type="button" class="btn" data-split-go${!picked || all ? " disabled" : ""}>${icon("split")} Split off${picked ? ` ${companyText(picked)}` : ""}</button>`,
  };
}

/** Pick which army joins, when several stand together. */
function mergeCard(a) {
  if (!a.together.length) return { body: `<p class="blocked">${esc(a.blocked.merge ?? "No other army of yours is here")}</p>`, foot: cancelBtn };
  return {
    body: `<h3>Which army joins ${esc(a.name)}?</h3><ul class="plain merge-list">${a.together.map((b) =>
      `<li><button type="button" class="btn btn-secondary" data-merge="${esc(b.id)}"${b.fits ? "" : " disabled"}>${icon("merge")} ${esc(b.name)} · ${companyText(b.companies)}${b.fits ? "" : " · too large together"}</button></li>`).join("")}</ul>`,
    foot: cancelBtn,
  };
}

/** The confirm card of Disband: which levies go home, and where. */
function disbandCard(a) {
  const l = a.levies;
  if (!l || a.blocked.disband) return { body: `<p class="blocked">${esc(a.blocked.disband ?? "This army has no levies")}</p>`, foot: cancelBtn };
  const n = (x) => Number(x.toFixed(1));
  const home = l.homes.filter((h) => h.kept >= 0.05);
  const lost = l.homes.filter((h) => h.lost >= 0.05);
  return {
    body: `<h3>Send the levies home</h3><p>${l.units.map((u) => `${n(u.count)} ${esc(u.name)}`).join(", ")}</p>
${lost.length ? `<p class="blocked">Lost, because the pool is full: ${lost.map((h) => `${n(h.lost)} in ${esc(h.name)}`).join(", ")}.</p>` : ""}
<p class="muted">${home.length ? `Back to ${home.map((h) => `${esc(h.name)} (${n(h.kept)})`).join(", ")}, ready to be raised again.` : ""}${l.all ? ` ${esc(a.name)} will be gone.` : " Professionals stay."}</p>`,
    foot: `${cancelBtn}<button type="button" class="btn" data-disband-go>${icon("home")} Disband levies</button>`,
  };
}

/** What the bar asks for while it waits for a click on the map. */
const PROMPTS = {
  move: { pc: "Click a province or a road", touch: "Tap a province or a road" },
  retreat: { pc: "Click the province to fall back to", touch: "Tap the province to fall back to" },
};

/**
 * The army bar's HTML.
 * @param {ArmyInfo} a
 * @param {object} [view]
 * @param {import("../selection.js").ArmyMode} [view.mode]
 * @param {Record<string, number>} [view.split]  companies picked for the new army
 * @param {string} [view.notice]                 why the last order was refused
 * @param {string} [view.done]                   what the last order did
 * @param {boolean} [view.undo]                  a march that can still be taken back
 * @param {"land"|"sea"|null} [view.by]          how to get there, if the player chose
 * @param {boolean} [view.adding]               every click sets a stop
 * @param {"pc"|"touch"} [view.input]
 * @param {string} [view.stepper]                the arrows to the next army (ui/parts/stepper.js)
 */
export function armyBarHtml(a, { mode = null, split = {}, notice = "", done = "", undo = false, by = null, adding = false, input = "pc", stepper = "" } = {}) {
  const card = !a.commandable ? null
    : mode === "move" && a.aimedAt ? moveCard(a, adding)
      : mode === "retreat" && a.aimedAt ? retreatCard(a)
        : mode === "split" ? splitCard(a, split)
          : mode === "merge" ? mergeCard(a)
            : mode === "disband" ? disbandCard(a)
              : mode === "assault" ? assaultCard(a)
                : mode === "engines" ? enginesCard(a)
                  : mode === "orders" ? ordersCard(a)
                    : mode === "commander" && a.command ? { body: a.blocked.commander ? `<p class="blocked">${esc(a.blocked.commander)}</p>` : commandCardHtml(a.name, a.command), foot: backBtn } : null;
  const messages = messagesHtml({ notice, done, undo });
  if (card) return `${headHtml(a, stepper)}<div class="army-body army-card">${card.body}</div>${mode === "move" ? `<div class="army-switches">${forceHtml(a)}${packHtml(a.packs)}</div>` : ""}${messages}<div class="army-foot">${card.foot}</div>`;
  const prompt = a.commandable && PROMPTS[mode];
  if (prompt) return `${aimLineHtml({ name: a.name, prompt: adding ? ADD_PROMPT[input] : prompt[input], ...(mode === "move" && !a.atSea && { by, adding }) })}${messages}`;
  const below = a.commandable ? commandsHtml(a, mode) : "";
  return `${headHtml(a, stepper, marksHtml(a) + passNoteHtml(a.units, a.pass))}<div class="army-body">${a.commandable ? siegeHtml(a, mode) : ""}${unitsHtml(a)}${missionHtml(a.spy)}</div>${a.commandable ? `<div class="army-switches">${forceHtml(a)}${packHtml(a.packs)}</div>` : ""}${messages}${below}`;
}
