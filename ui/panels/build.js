// Build tab of the province window (M4, GDD §7, §21, D-090, D-107), for the player's own provinces:
// the building slots as tiles, then what can be built, or the tile that was picked. Everything here is read from the engine's rules and state; whether an
// order would be accepted, and why not, comes from engine.checkOrder, so the menu can never
// disagree with the engine. PC side panel and mobile bottom sheet share this content.

import { buildingIcon, icon } from "../parts/icons.js";
import { costHtml } from "../parts/cost.js";
import { foldHtml } from "../parts/window.js";
import {
  FORT_ID, slotExempt, provinceSlots, placementOk, isRepair, workCost, workHours, winterTimeMultiplier, finishTime, paybackHours,
  usedSlots, fortLevelDef, maxFortLevel, fortLevelCost, fortLevelHours, buildingUpkeep, fortUpkeep, paceOf, seasonAt,
} from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "../html.js";

/**
 * @typedef {object} BuildOption
 * @property {string} building     building id (FORT_ID for the next fort level)
 * @property {string} name
 * @property {number} level        the level this order would build
 * @property {Record<string, number>} cost
 * @property {number} hours        game hours if it started now (terrain and season included)
 * @property {boolean} winter      the time includes winter slowdown
 * @property {number} upkeep       extra gold upkeep per hour once built
 * @property {number|null} payback hours to repay the cost at the current morale (economy buildings)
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
    case "NotEnoughResources": {
      const short = Object.keys(cost).filter((r) => (resources[r] ?? 0) < cost[r]);
      return `Need ${short.map((r) => `${Math.ceil(cost[r] - (resources[r] ?? 0))} more ${r}`).join(", ")}`;
    }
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

function sumGold(upkeep) {
  return upkeep.gold ?? 0;
}

/** Level a new Build would reach (built + queued + 1), as the engine counts it. */
function nextLevel(prov, bid) {
  const built = bid === FORT_ID ? prov.fortLevel : prov.buildings[bid] ?? 0;
  return built + prov.construction.filter((j) => j.kind === "build" && j.building === bid).length + 1;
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

  /** @type {BuildOption[]} */
  const options = [];
  const consider = (bid, name, maxLevel, costOf, hoursOf, upkeepOf, paybackOf) => {
    const level = nextLevel(prov, bid);
    if (level > maxLevel) return;
    const cost = costOf(level);
    const work = hoursOf(level) * paceOf(rules, state).buildTime;
    const winterMult = winterTimeMultiplier(B, T, geo.climate);
    const end = finishTime(T, now, work, winterMult, startSeason);
    const hours = (end - now) / MS_PER_HOUR;
    const rej = check("Build", { provinceId: id, building: bid });
    options.push({
      building: bid, name, level, cost, repair: bid !== FORT_ID && isRepair(prov, bid, level), hours, winter: hours > work + 1e-6,
      upkeep: sumGold(upkeepOf(level)) - sumGold(upkeepOf(level - 1)),
      payback: paybackOf(level),
      blocked: rej ? blockedText(rej, cost, resources) : null, code: rej?.code ?? null,
    });
  };
  for (const [bid, def] of Object.entries(B.buildings)) {
    if (!placementOk(B, T, bid, geo)) continue;
    consider(bid, def.name, def.maxLevel,
      (l) => workCost(rules, geo, prov, bid, l), (l) => workHours(rules, geo, prov, bid, l), (l) => buildingUpkeep(B, bid, l),
      (l) => paybackHours(rules, geo, bid, l, prov.morale));
  }
  consider(FORT_ID, "Fortifications", maxFortLevel(B),
    (l) => fortLevelCost(B, T, l, geo), (l) => fortLevelHours(B, T, l, geo), (l) => fortUpkeep(B, l), () => null);
  for (const o of options) if (o.building === FORT_ID) o.name = fortLevelDef(B, o.level).name;

  const queue = prov.construction.map((j) => {
    const name = B.buildings[j.building]?.name ?? label(j.building);
    const title = j.kind === "demolish" ? `Demolish ${name}`
      : j.repair ? `Repair ${name} ${j.level}`
      : j.building === FORT_ID ? fortLevelDef(B, j.level).name : `${name} ${j.level}`;
    const active = j.startedAt !== null;
    const span = active ? j.finishAt - j.startedAt : 0;
    return {
      jobId: j.id, kind: j.kind, building: j.building, title, active,
      progress: active && span > 0 ? Math.min(1, (now - j.startedAt) / span) : 0,
      hoursLeft: active ? Math.max(0, (j.finishAt - now) / MS_PER_HOUR) : null,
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
      building: bid, level, maxLevel, text: def?.description ?? "",
      name: fort ? (level ? fortLevelDef(B, level).name : "Fort") : def?.name ?? label(bid),
      work: job ? { active: job.active, progress: job.progress } : null,
      next: options.find((o) => o.building === bid) ?? null,
      demolish: fort || level === 0 ? null : { blocked: rej ? blockedText(rej, {}, resources) : null },
    };
  };
  const here = [...Object.keys(prov.buildings).filter((bid) => prov.buildings[bid] > 0), ...prov.construction.filter((j) => j.kind === "build").map((j) => j.building)]
    .filter((bid, i, all) => all.indexOf(bid) === i);
  const tiles = here.filter((bid) => bid !== FORT_ID && !slotExempt(B, bid)).map(tile);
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
    /** Buildings not here yet: those that pay back first, then those without a payback, then poor ones. */
    fresh: sortFresh(options.filter((o) => !known.has(o.building) && !o.repair), B.payback.poorInvestmentHours),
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
  const d = Math.floor(h / 24);
  const rest = Math.round(h - d * 24);
  return rest ? `${d} d ${rest} h` : `${d} d`;
}

/** @param {{verb?: string, quiet?: boolean}} [opts]  quiet: the reason it is blocked is shown elsewhere */
function optionHtml(o, poorHours, stock, { verb = "Build", quiet = false } = {}) {
  const facts = [
    `${hoursText(o.hours)}${o.winter ? " (winter)" : ""}`,
    o.upkeep > 0 ? `+${o.upkeep.toFixed(1)} gold/h upkeep` : null,
    o.payback === null ? null : Number.isFinite(o.payback) ? `pays back in ${hoursText(o.payback)}` : "adds nothing here",
  ].filter(Boolean).join(" · ");
  const slow = isPoor(o, poorHours);
  const title = o.building === FORT_ID ? esc(o.name) : verb === "Upgrade" ? `Level ${o.level}` : o.repair ? `${esc(o.name)} ${o.level}` : esc(o.name);
  return `<li class="build-option${o.blocked ? " is-blocked" : ""}" data-tip="building:${esc(o.building)}:${verb === "Upgrade" ? o.level - 1 : 0}">
${buildingIcon(o.building, { cls: "icon-lg" })}<div class="build-text"><strong>${title}</strong>
<br>${costHtml(o.cost, stock)}
<br><span class="muted${slow ? " warn" : ""}">${facts}${slow && verb === "Upgrade" ? " · poor investment" : ""}</span>${o.blocked && !quiet ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-build="${esc(o.building)}"${o.blocked ? " disabled" : ""} aria-label="${verb} ${esc(o.name)}${o.building === FORT_ID ? "" : ` level ${o.level}`}">${verb}</button>
</li>`;
}

function queueHtml(b) {
  if (!b.queue.length) return "";
  const items = b.queue.map((q) => {
    const state = q.active
      ? `${Math.floor(q.progress * 100)}% · ${hoursText(q.hoursLeft)} left<span class="meter build"><span style="width:${(q.progress * 100).toFixed(1)}%"></span></span>`
      : "waiting";
    const refund = q.kind === "demolish" ? "" : ` (${Math.round(q.refundPct * 100)}% back)`;
    return `<li class="build-option">${buildingIcon(q.building, { cls: "icon-lg" })}<div class="build-text"><strong>${esc(q.title)}</strong><br><span class="muted">${state}</span></div>
<button type="button" class="btn btn-secondary" data-cancel="${esc(q.jobId)}" aria-label="Cancel ${esc(q.title)}${refund}" data-hint="Cancel${refund}">Cancel</button></li>`;
  }).join("");
  return `<h3>In progress</h3><ul class="plain cards build-list">${items}</ul>`;
}

/** One building as a tile; an arrow marks one that can be upgraded right now. */
function tileHtml(t, picked) {
  const can = t.next && !t.next.blocked;
  const state = t.work ? (t.level ? "work in progress" : "under construction") : can ? "can be upgraded" : "";
  return `<button type="button" class="tile${t.level ? "" : " is-new"}" data-slot="${esc(t.building)}" data-tip="building:${esc(t.building)}:${t.level}" aria-pressed="${picked === t.building}" aria-label="${esc(t.name)}${t.level ? `, level ${t.level}` : ""}${state ? `, ${state}` : ""}">
${buildingIcon(t.building)}<span class="tile-name">${esc(t.name)}</span>${t.level ? `<span class="tile-level">${t.level}</span>` : ""}${can && t.level ? `<span class="tile-up">${icon("up")}</span>` : ""}${t.work ? `<span class="meter build"><span style="width:${(t.work.progress * 100).toFixed(1)}%"></span></span>` : ""}</button>`;
}

/** What a picked tile can do: its next level, and demolishing it. */
function tileDetailHtml(b, t) {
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

/** Buildings that aren't here yet; those that hardly pay back on this land are folded. */
function freshHtml(b, showPoor) {
  if (b.slots.used >= b.slots.total) return `<h3>New buildings</h3><p class="muted">Every slot is taken. Pick a building to upgrade or demolish it.</p>`;
  if (!b.fresh.length) return `<h3>New buildings</h3><p class="muted">Every building this land allows is here.</p>`;
  const all = b.fresh.every((o) => PROVINCE_WIDE.has(o.code)) ? b.fresh[0].blocked : "";
  const list = (items) => `<ul class="plain cards build-list">${items.map((o) => optionHtml(o, b.poorInvestmentHours, b.stock, { quiet: Boolean(all) })).join("")}</ul>`;
  const poor = b.fresh.filter((o) => isPoor(o, b.poorInvestmentHours));
  const good = b.fresh.filter((o) => !poor.includes(o));
  return `<h3>New buildings</h3>${all ? `<p class="blocked">${esc(all)}</p>` : ""}${good.length ? list(good) : ""}
${poor.length ? foldHtml("poor", `Poor investment here (${poor.length})`, showPoor || !good.length, list(poor)) : ""}`;
}

/**
 * The Build tab's HTML. Buttons carry data-build, data-cancel or data-demolish (orders), data-slot
 * (pick a tile, "new" for an empty slot) or data-fold.
 * @param {NonNullable<ReturnType<typeof buildInfo>>} b
 * @param {string} [notice]  the last order's problem, if any
 * @param {{picked?: string|null, folds?: Record<string, boolean>}} [view]  the picked tile and open folds
 */
export function buildSectionHtml(b, notice = "", { picked = null, folds = {} } = {}) {
  const detail = [...b.tiles, ...b.extras].find((t) => t.building === picked);
  const empty = Array.from({ length: Math.max(0, b.slots.total - b.slots.used) }, (_, i) =>
    `<button type="button" class="tile is-empty" data-slot="new" aria-pressed="${!detail && i === 0}" aria-label="Empty slot: choose a building">${icon("plus")}<span class="tile-name">Build</span></button>`).join("");
  return `<section class="build" id="build-section">${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
${queueHtml(b)}${damagedHtml(b)}
<h3>Building slots <span class="muted">${b.slots.used} of ${b.slots.total} used</span></h3>
<div class="tiles">${b.tiles.map((t) => tileHtml(t, detail?.building)).join("")}${empty}</div>
<h3>Fort and roads <span class="muted">no slot needed</span></h3>
<div class="tiles">${b.extras.map((t) => tileHtml(t, detail?.building)).join("")}</div>
<div id="build-detail">${detail ? tileDetailHtml(b, detail) : freshHtml(b, Boolean(folds.poor))}</div>
</section>`;
}
