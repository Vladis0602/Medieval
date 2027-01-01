// Build tab of the province window (M4, GDD §7, §21, D-090, D-107), for the player's own provinces:
// the building slots as tiles, then what can be built, or the tile that was picked. Everything here is read from the engine's rules and state; whether an
// order would be accepted, and why not, comes from engine.checkOrder, so the menu can never
// disagree with the engine. PC side panel and mobile bottom sheet share this content.

import { infoHtml } from "../parts/info.js";
import { buildingPicture, icon } from "../parts/icons.js";
import { seasName } from "../parts/roadNames.js";
import { costHtml, shortText, upkeepText } from "../parts/cost.js";
import { foldHtml } from "../parts/window.js";
import {
  FORT_ID, slotExempt, provinceSlots, placementOk, isRepair, workCost, workHours, winterTimeMultiplier, finishTime, buildingGain,
  usedSlots, nextLevel, BORDER_FORT_ID, borderFortCost, borderFortHours, borderFortDef, fortSites, isSea, portSeas, atWar, allied, speedIn, fortLevelDef, maxFortLevel, fortLevelCost, fortLevelHours, buildingUpkeep, fortUpkeep, paceOf, seasonAt, greatWorkUnderWay, realmCost, realmHours,
} from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "../html.js";
import { plural } from "../format.js";
import { borderFortName, buildKey, crewOf, isBorderFort } from "../parts/borderForts.js";

/**
 * @typedef {object} BuildOption
 * @property {string} building     building id (FORT_ID for the next fort level)
 * @property {string} name
 * @property {number} level        the level this order would build
 * @property {Record<string, number>} cost
 * @property {number} hours        game hours if it started now (terrain and season included)
 * @property {boolean} winter      the time includes winter slowdown
 * @property {Record<string, number>} upkeep  extra upkeep per hour once built
 * @property {number|null} payback hours to repay the cost once morale has settled, the morale it adds counted (D-317); Infinity: never; null: it doesn't earn by itself
 * @property {string|null} blocked why it can't be ordered now (null = it can)
 * @property {string|null} code    the engine's rejection code behind `blocked`
 */

/**
 * @typedef {object} Tile  a building that stands here or is being built; or the fort or road
 * @property {string} building
 * @property {string} name
 * @property {number} level     built level, 0 while the first is under construction
 * @property {number} maxLevel
 * @property {string} text      what it does, "" if the data has no description
 * @property {{active: boolean, progress: number}|null} work  its construction, if any
 * @property {BuildOption|null} next   the next level
 * @property {{blocked: string|null}|null} demolish  null when it can't ever be demolished
 */

/** Rejections that hold for every new building alike: said once instead of on every row. */
const PROVINCE_WIDE = new Set(["NoFreeSlot", "QueueFull", "ConstructionBlocked"]);

/** Short, player-facing text for an engine rejection. */
function blockedText(rej, cost, resources) {
  switch (rej.code) {
    case "NotEnoughResources": return shortText(cost, resources);
    case "NoFreeSlot": return "No free slot";
    case "QueueFull": return "Queue full";
    case "MaxLevel": return "Highest level queued";
    case "ConstructionBlocked": return "Enemy army in the province";
    case "DemolishPending": return "Being demolished";
    case "BuildingQueued": return "Construction queued";
    case "CannotDemolishFort": return "Forts can't be demolished";
    default: return rej.reason;
  }
}

/** What a level costs to keep more than the one before it. */
const moreUpkeep = (next, now) => Object.fromEntries(Object.entries(next).map(([r, v]) => [r, v - (now[r] ?? 0)]).filter(([, v]) => v > 1e-9));

/** Is this a fort of either kind: named by its level, never demolished? */
const isFort = (bid) => bid === FORT_ID || isBorderFort(bid);

/** What a road level does for armies on foot in this province, in summer and in winter: it takes away part of what land and season cost, so on plains it only helps in bad weather. */
export function roadText(T, geo, level) {
  const faster = (season) => Math.round((speedIn(T, geo, "heavy_infantry", 1, season, level) / speedIn(T, geo, "heavy_infantry", 1, season, 0) - 1) * 100);
  const say = (pct) => (pct >= 100 ? `${(1 + pct / 100).toFixed(1)} times as fast` : pct > 0 ? `${pct}% faster` : "no faster");
  return `Level ${level} here: heavy infantry marches ${say(faster("summer"))} in summer, ${say(faster("winter"))} in winter.`;
}

/**
 * Everything the build menu shows for one province, or null if it isn't the player's.
 * @param {string} id
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function buildInfo(id, { world, engine, state, playerId }) {
  const player = state.players[playerId];
  const prov = state.provinces[id];
  if (!player || !prov || prov.owner !== player.realmId) return null;
  const { rules } = engine;
  const B = rules.buildings;
  const T = rules.terrain;
  const geo = world.provinces[id];
  const resources = state.realms[player.realmId].resources;
  const startSeason = world.scenario.startSeason;
  const now = state.time;
  const check = (type, payload) => engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: now, type, payload });

  const price = (goods) => Object.entries(goods).reduce((s, [r, v]) => s + v * (rules.data.economy.resourceValue[r] ?? 0), 0);
  const payback = (cost, gain) => (gain === null ? null : gain > 1e-9 ? price(cost) / gain : Infinity);

  /** @type {BuildOption[]} */
  const options = [];
  const consider = (bid, name, maxLevel, costOf, hoursOf, upkeepOf, gainOf, toward = null) => {
    const level = nextLevel(prov, bid, toward);
    if (level > maxLevel) return;
    const cost = realmCost(rules, world, state, player.realmId, "build", costOf(level));
    const work = realmHours(rules, world, state, player.realmId, "build", hoursOf(level)) * paceOf(rules, state).buildTime;
    const winterMult = winterTimeMultiplier(B, T, geo.climate);
    const end = finishTime(T, now, work, winterMult, startSeason);
    const hours = (end - now) / MS_PER_HOUR;
    const rej = check("Build", { provinceId: id, building: bid, ...(toward && { toward }) });
    options.push({
      building: bid, toward, key: buildKey(bid, toward), name, level, cost, repair: !isFort(bid) && isRepair(prov, bid, level), hours, winter: hours > work + 1e-6,
      upkeep: moreUpkeep(upkeepOf(level), upkeepOf(level - 1)),
      payback: payback(cost, gainOf(level)), text: B.buildings[bid]?.description ?? "",
      blocked: rej ? blockedText(rej, cost, resources) : null, code: rej?.code ?? null,
    });
  };
  for (const [bid, def] of Object.entries(B.buildings)) {
    if (!placementOk(B, T, bid, geo)) continue;
    consider(bid, def.name, def.maxLevel,
      (l) => workCost(rules, geo, prov, bid, l), (l) => workHours(rules, geo, prov, bid, l), (l) => buildingUpkeep(B, bid, l),
      (l) => buildingGain(rules, world, state, id, bid, l));
  }
  consider(FORT_ID, "Fort", maxFortLevel(B),
    (l) => fortLevelCost(B, T, l, geo), (l) => fortLevelHours(B, T, l, geo), (l) => fortUpkeep(B, l), () => null);
  const facing = fortSites(geo, B);
  for (const to of facing) {
    const upkeep = (l) => (l ? borderFortDef(B, l).upkeep : {});
    consider(BORDER_FORT_ID, "", B.borderForts.levels.length, (l) => borderFortCost(B, T, l, geo), (l) => borderFortHours(B, T, l, geo), upkeep, () => null, to);
  }
  for (const o of options) if (o.toward) o.name = borderFortName(rules, o.level);
  for (const o of options) if (o.building === FORT_ID) o.name = fortLevelDef(B, o.level).name;

  const queue = prov.construction.map((j) => {
    const name = B.buildings[j.building]?.name ?? label(j.building);
    const title = j.kind === "demolish" ? `Demolish ${name}`
      : j.repair ? `Repair ${name} ${j.level}`
      : j.toward ? `${borderFortName(rules, j.level)} towards ${seasName(world, j.toward, id)}`
      : j.building === FORT_ID ? fortLevelDef(B, j.level).name : `${name} ${j.level}`;
    const active = j.startedAt !== null;
    const span = active ? j.finishAt - j.startedAt : 0;
    return {
      jobId: j.id, kind: j.kind, building: j.building, level: j.level, toward: j.toward, title, active,
      progress: active && span > 0 ? Math.min(1, (now - j.startedAt) / span) : 0,
      hoursLeft: active ? Math.max(0, (j.finishAt - now) / MS_PER_HOUR) : null,
      behindWork: greatWorkUnderWay(world, state, id),
      refundPct: active ? B.construction.cancelRefund : 1,
    };
  });

  /** @returns {Tile} */
  const tile = (bid) => {
    const fort = bid === FORT_ID;
    const def = B.buildings[bid];
    const level = fort ? prov.fortLevel : prov.buildings[bid] ?? 0;
    const maxLevel = fort ? maxFortLevel(B) : def?.maxLevel ?? level;
    const job = queue.find((q) => q.building === bid);
    const rej = !fort && level > 0 ? check("Demolish", { provinceId: id, building: bid }) : null;
    return {
      building: bid, level, maxLevel, text: [def?.description, def?.effects?.movementPenaltyReductionPct && roadText(T, geo, Math.min(level + 1, maxLevel))].filter(Boolean).join(" "),
      name: fort ? (level ? fortLevelDef(B, level).name : "Fort") : def?.name ?? label(bid),
      work: job ? { active: job.active, progress: job.progress } : null,
      next: options.find((o) => o.building === bid) ?? null,
      demolish: fort || level === 0 ? null : { blocked: rej ? blockedText(rej, {}, resources) : null },
    };
  };
  /** Is there a hostile coast on a sea this port serves? */
  const hostileSea = (port) => portSeas(geo, port).flatMap((z) => world.seas.zones[z].coasts).some((pid) => !world.realms[state.provinces[pid].owner]?.minor && atWar(state, state.provinces[pid].owner, player.realmId));
  /** A border by land or a shore: the fort there, or the place for one. Borders with others come first, enemies before all. */
  const border = (to) => {
    const sea = isSea(world, to);
    const owner = sea ? null : state.provinces[to].owner;
    const own = !sea && owner === player.realmId || allied(state, owner, player.realmId);
    const level = prov.borderForts[to]?.level ?? 0;
    const job = queue.find((q) => q.toward === to);
    return {
      building: BORDER_FORT_ID, key: buildKey(BORDER_FORT_ID, to), toward: to, level, maxLevel: B.borderForts.levels.length, demolish: null,
      name: seasName(world, to, id), sea, fort: level ? borderFortName(rules, level) : "", inner: own, rank: (sea ? hostileSea(to) : atWar(state, owner, player.realmId) && !world.realms[owner]?.minor) ? 0 : own ? 2 : 1,
      crew: level ? crewOf(world, state, id, to) : [], text: "",
      work: job ? { active: job.active, progress: job.progress } : null, next: options.find((o) => o.toward === to) ?? null,
    };
  };
  const here = [...Object.keys(prov.buildings).filter((bid) => prov.buildings[bid] > 0), ...prov.construction.filter((j) => j.kind === "build").map((j) => j.building)]
    .filter((bid, i, all) => all.indexOf(bid) === i);
  const tiles = here.filter((bid) => !isFort(bid) && !slotExempt(B, bid)).map(tile);
  /** The fort, and buildings that use no slot. */
  const extras = [FORT_ID, ...Object.keys(B.buildings).filter((bid) => bid !== FORT_ID && slotExempt(B, bid))].map(tile);
  const known = new Set([...tiles, ...extras].map((x) => x.building));

  return {
    provinceId: id,
    slots: { used: usedSlots(B, prov), total: provinceSlots(B, geo, state.realms[prov.owner].capital === id) },
    season: seasonAt(T, now, startSeason),
    stock: resources,
    queue,
    options,
    tiles,
    extras,
    borders: facing.map(border).sort((a, b) => a.rank - b.rank || (a.name < b.name ? -1 : 1)),
    /** Buildings not here yet: those that pay back first, then those without a payback, then poor ones. */
    fresh: sortFresh(options.filter((o) => !known.has(o.building) && !o.toward && !o.repair), B.payback.poorInvestmentHours),
    /** Levels lost to raiders or a pillage: cheaper to put up again (D-181). */
    damaged: options.filter((o) => o.repair),
    repairPct: B.construction.repair.costPct,
    demolishHours: B.construction.demolishHours,
    poorInvestmentHours: B.payback.poorInvestmentHours,
  };
}

/** Takes too long to pay back on this land. */
export const isPoor = (o, poorHours) => o.payback !== null && !(o.payback <= poorHours); // Infinity too: it adds nothing here

function sortFresh(options, poorHours) {
  const rank = (o) => (isPoor(o, poorHours) ? 2 : o.payback === null ? 1 : 0);
  return [...options].sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? 0 : (a.payback === b.payback ? 0 : a.payback - b.payback)));
}

/** Game hours as "45 min", "6.5 h" or "2 d 4 h". */
export function hoursText(h) {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h * 10) / 10} h`;
  const whole = Math.round(h);
  const d = Math.floor(whole / 24);
  const rest = whole % 24;
  return rest ? `${d} d ${rest} h` : `${d} d`;
}

/** "pays back in 4 d 17 h", why it never does, or null for a building that doesn't earn by itself. */
export const paybackText = (o) => (o.payback === null ? null : Number.isFinite(o.payback) ? `pays back in ${hoursText(o.payback)}` : Object.keys(o.upkeep).length ? "earns less than its upkeep" : "adds nothing here");

/** @param {{verb?: string, quiet?: boolean}} [opts]  quiet: the reason it is blocked is shown elsewhere */
function optionHtml(o, poorHours, stock, { verb = "Build", quiet = false } = {}) {
  const facts = [
    `${hoursText(o.hours)}${o.winter ? " (winter)" : ""}`,
    Object.keys(o.upkeep).length ? `+${upkeepText(o.upkeep)}/h upkeep` : null,
    paybackText(o),
  ].filter(Boolean).join(" · ");
  const slow = isPoor(o, poorHours);
  const title = isFort(o.building) ? esc(o.name) : verb === "Upgrade" ? `Level ${o.level}` : o.repair ? `${esc(o.name)} ${o.level}` : esc(o.name);
  return `<li class="build-option${o.blocked ? " is-blocked" : ""}" data-tip="building:${esc(o.building)}:${verb === "Upgrade" ? o.level - 1 : 0}">
${buildingPicture(o.building, o.level)}<div class="build-text"><strong>${title}</strong>
<br>${costHtml(o.cost, stock)}
<br><span class="muted${slow ? " warn" : ""}">${facts}${slow ? " · poor investment" : ""}</span>${o.blocked && !quiet ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-build="${esc(o.key)}"${o.blocked ? " disabled" : ""} aria-label="${verb} ${esc(o.name)}${isFort(o.building) ? "" : ` level ${o.level}`}">${verb}</button>
</li>`;
}

function queueHtml(b) {
  if (!b.queue.length) return "";
  const items = b.queue.map((q) => {
    const state = q.active
      ? `${Math.floor(q.progress * 100)}% · ${hoursText(q.hoursLeft)} left<span class="meter build"><span style="width:${(q.progress * 100).toFixed(1)}%"></span></span>`
      : q.behindWork ? "waits for the Great Work" : "waiting";
    const refund = q.kind === "demolish" ? "" : ` (${Math.round(q.refundPct * 100)}% back)`;
    return `<li class="build-option">${buildingPicture(q.building, q.level)}<div class="build-text"><strong>${esc(q.title)}</strong><br><span class="muted">${state}</span></div>
<button type="button" class="btn btn-secondary" data-cancel="${esc(q.jobId)}" aria-label="Cancel ${esc(q.title)}${refund}" data-hint="Cancel${refund}">Cancel</button></li>`;
  }).join("");
  return `<h3>In progress</h3><ul class="plain cards build-list">${items}</ul>`;
}

/** One building as a tile; an arrow marks one that can be upgraded right now. */
function tileHtml(t, picked) {
  const can = t.next && !t.next.blocked;
  const state = t.work ? (t.level ? "work in progress" : "under construction") : can ? "can be upgraded" : "";
  return `<button type="button" class="tile${t.level ? "" : " is-new"}" data-slot="${esc(t.building)}" data-tip="building:${esc(t.building)}:${t.level}" aria-pressed="${picked === t.building}" aria-label="${esc(t.name)}${t.level ? `, level ${t.level}` : ""}${state ? `, ${state}` : ""}">
${buildingPicture(t.building, t.level || 1)}<span class="tile-name">${esc(t.name)}</span>${t.level ? `<span class="tile-level">${t.level}</span>` : ""}${can && t.level ? `<span class="tile-up">${icon("up")}</span>` : ""}${t.work ? `<span class="meter build"><span style="width:${(t.work.progress * 100).toFixed(1)}%"></span></span>` : ""}</button>`;
}

/** One border: the neighbour's name, and the fort's level if there is one. */
function borderTileHtml(t, picked) {
  const state = t.work ? "work in progress" : t.level ? `${t.fort}, ${t.crew.length ? "manned" : "empty"}` : "no fort";
  return `<button type="button" class="tile${t.level ? "" : " is-new"}" data-slot="${esc(t.key)}" data-tip="building:${esc(t.building)}:${t.level}" aria-pressed="${picked === t.key}" aria-label="${t.sea ? "Coastal fort towards the" : "Border fort towards"} ${esc(t.name)}: ${state}">
${buildingPicture(t.building, t.level || 1)}<span class="tile-name">${esc(t.name)}</span>${t.level ? `<span class="tile-level">${t.level}</span>` : ""}${t.crew.length ? `<span class="tile-up">${icon("flag")}</span>` : ""}${t.work ? `<span class="meter build"><span style="width:${(t.work.progress * 100).toFixed(1)}%"></span></span>` : ""}</button>`;
}

function bordersHtml(b, picked, open) {
  const tiles = (list) => `<div class="tiles">${list.map((t) => borderTileHtml(t, picked)).join("")}</div>`;
  const outer = b.borders.filter((t) => !t.inner), inner = b.borders.filter((t) => t.inner);
  const fold = inner.length ? foldHtml("borders", `Border forts towards your own and allied land (${inner.length})`, open, tiles(inner)) : "";
  return { outer: outer.length ? `<h3>Border and coastal forts <span class="muted">no slot needed</span></h3>${tiles(outer)}` : "", inner: fold };
}

/** What a picked tile can do: its next level, and demolishing it. */
function tileDetailHtml(b, t) {
  if (t.toward) {
    const now = !t.level ? t.sea ? "Empty, it only looks out. With an army in it, it holds up enemies who land here from this sea." : "Empty, it only looks out. With an army in it, it holds up enemies on this road."
      : t.crew.length ? `Manned by ${t.crew.join(" and ")}: it holds up ${t.sea ? "whoever lands here from this sea" : "whoever comes down this road"}.` : "Empty: it looks out, but holds nobody up.";
    const how = t.level && !t.crew.length ? `To man it, select an army and aim at the tower on the map${t.sea ? "" : `, or at ${t.name} and choose "Man the fort"`}.` : "";
    return `<h3>${t.level ? `${esc(t.fort)} towards ${t.sea ? "the " : ""}${esc(t.name)}` : `${t.sea ? "Coastal fort towards the" : "Border fort towards"} ${esc(t.name)}`} <span class="muted">${t.level ? `level ${t.level} of ${t.maxLevel}` : t.work ? "under construction" : "not built"}</span></h3><p class="muted">${esc(now)}${infoHtml(how)}</p>
<ul class="plain cards build-list">${t.next ? optionHtml(t.next, b.poorInvestmentHours, b.stock, { verb: t.level || t.work ? "Upgrade" : "Build" }) : `<li class="muted">Highest level${t.work ? " queued" : ""}.</li>`}</ul>`;
  }
  const top = `<h3>${esc(t.name)} <span class="muted">${t.level ? `level ${t.level} of ${t.maxLevel}` : t.work ? "under construction" : "not built"}</span></h3>${t.text ? `<p class="muted">${esc(t.text)}</p>` : ""}`;
  const next = t.next ? optionHtml(t.next, b.poorInvestmentHours, b.stock, { verb: t.next.repair ? "Repair" : t.level || t.work ? "Upgrade" : "Build" }) : `<li class="muted">Highest level${t.work ? " queued" : ""}.</li>`;
  const demolish = t.demolish ? `<li class="build-option"><div class="build-text">Demolish<br><span class="muted">${hoursText(b.demolishHours)}, no refund, frees the slot</span>${t.demolish.blocked ? `<br><span class="blocked">${esc(t.demolish.blocked)}</span>` : ""}</div>
<button type="button" class="btn btn-danger" data-demolish="${esc(t.building)}"${t.demolish.blocked ? " disabled" : ""} aria-label="Demolish ${esc(t.name)}">Demolish</button></li>` : "";
  return `${top}<ul class="plain cards build-list">${next}${demolish}</ul>`;
}

/** What raiders or a pillage destroyed, each with a Repair button. */
function damagedHtml(b) {
  if (!b.damaged.length) return "";
  return `<h3>${icon("build")} Damaged <span class="muted">repairs cost ${Math.round(b.repairPct * 100)}% of the price and time</span></h3>
<ul class="plain cards build-list">${b.damaged.map((o) => optionHtml(o, b.poorInvestmentHours, b.stock, { verb: "Repair" })).join("")}</ul>`;
}

/** Buildings that aren't here yet, as tiles, and the picked one with its price; without a pick the first that can be built. */
function freshHtml(b, picked) {
  const heading = (more = "") => `<h3>New buildings${more ? ` <span class="muted">${more}</span>` : ""}</h3>`;
  if (b.slots.used >= b.slots.total) return `${heading()}<p class="muted">Every slot is taken. Pick a building to upgrade or demolish it.</p>`;
  if (!b.fresh.length) return `${heading()}<p class="muted">Every building this land allows is here.</p>`;
  const all = b.fresh.every((o) => PROVINCE_WIDE.has(o.code)) ? b.fresh[0].blocked : "";
  const open = b.fresh.find((o) => o.building === picked) ?? b.fresh.find((o) => !o.blocked) ?? b.fresh[0];
  const tile = (o) => {
    const poor = isPoor(o, b.poorInvestmentHours);
    const state = [poor && "poor investment here", !all && o.blocked].filter(Boolean).join(". ");
    return `<button type="button" class="tile${o.blocked ? " is-blocked" : ""}${poor ? " is-new" : ""}" data-slot="${esc(o.building)}" data-tip="building:${esc(o.building)}:0" aria-pressed="${o === open}" aria-label="${esc(o.name)}${state ? `. ${esc(state)}` : ""}">
${buildingPicture(o.building, o.level)}<span class="tile-name">${esc(o.name)}</span></button>`;
  };
  return `${heading("best investment first")}${all ? `<p class="blocked">${esc(all)}</p>` : ""}<div class="tiles">${b.fresh.map(tile).join("")}</div>
<div id="fresh-detail"><ul class="plain cards build-list">${optionHtml(open, b.poorInvestmentHours, b.stock, { quiet: Boolean(all) })}</ul><p class="muted">${esc(open.text)}</p></div>`;
}

/**
 * The Build tab's HTML. Buttons carry data-build, data-cancel or data-demolish (orders), data-slot
 * (pick a tile, "new" for an empty slot) or data-fold.
 * @param {NonNullable<ReturnType<typeof buildInfo>>} b
 * @param {string} [notice]  the last order's problem, if any
 * @param {{picked?: string|null, folds?: Record<string, boolean>, work?: {top?: string, end?: string}}} [view]  the picked tile and open folds; work: the Great Work, ready made: its card, or its line once finished
 */
export function buildSectionHtml(b, notice = "", { picked = null, folds = {}, work = {} } = {}) {
  const detail = [...b.tiles, ...b.extras, ...b.borders].find((t) => (t.key ?? t.building) === picked);
  const free = Math.max(0, b.slots.total - b.slots.used);
  const empty = free ? `<button type="button" class="tile is-empty" data-slot="new" aria-pressed="${!detail}" aria-label="${plural(free, "free slot", "free slots")}: choose a building">${icon("plus")}<span class="tile-name">Free</span><span class="tile-level">${free}</span></button>` : "";
  const borders = bordersHtml(b, detail?.key, Boolean(folds.borders));
  return `<section class="build" id="build-section">${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
${queueHtml(b)}${damagedHtml(b)}${work.top ?? ""}
<h3 data-hint="The fort and the road need no slot.">Buildings <span class="muted">${b.slots.used} of ${b.slots.total} slots</span></h3>
<div class="tiles">${[...b.extras, ...b.tiles].map((t) => tileHtml(t, detail?.building)).join("")}${empty}</div>
${borders.outer}
<div id="build-detail">${detail ? tileDetailHtml(b, detail) : freshHtml(b, picked)}</div>
${borders.inner}${work.end ?? ""}
</section>`;
}
