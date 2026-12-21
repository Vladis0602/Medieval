// Build menu (M4, GDD §7, §21, D-090): the "Build" section of the province panel for the
// player's own provinces. Everything here is read from the engine's rules and state; whether an
// order would be accepted, and why not, comes from engine.checkOrder, so the menu can never
// disagree with the engine. PC side panel and mobile bottom sheet share this content.

import { buildingIcon } from "../parts/icons.js";
import { costHtml } from "../parts/cost.js";
import {
  FORT_ID, provinceSlots, placementOk, levelCost, levelHours, winterTimeMultiplier, finishTime, paybackHours,
  usedSlots, fortLevelDef, maxFortLevel, fortLevelCost, fortLevelHours, buildingUpkeep, fortUpkeep, seasonAt,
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
 */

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
    const work = hoursOf(level);
    const winterMult = winterTimeMultiplier(B, T, geo.climate);
    const end = finishTime(T, now, work, winterMult, startSeason);
    const hours = (end - now) / MS_PER_HOUR;
    const rej = check("Build", { provinceId: id, building: bid });
    options.push({
      building: bid, name, level, cost, hours, winter: hours > work + 1e-6,
      upkeep: sumGold(upkeepOf(level)) - sumGold(upkeepOf(level - 1)),
      payback: paybackOf(level),
      blocked: rej ? blockedText(rej, cost, resources) : null,
    });
  };
  for (const [bid, def] of Object.entries(B.buildings)) {
    if (!placementOk(B, T, bid, geo)) continue;
    consider(bid, def.name, def.maxLevel,
      (l) => levelCost(B, T, bid, l, geo), (l) => levelHours(B, T, bid, l, geo), (l) => buildingUpkeep(B, bid, l),
      (l) => paybackHours(rules, geo, bid, l, prov.morale));
  }
  consider(FORT_ID, "Fortifications", maxFortLevel(B),
    (l) => fortLevelCost(B, T, l, geo), (l) => fortLevelHours(B, T, l, geo), (l) => fortUpkeep(B, l), () => null);
  for (const o of options) if (o.building === FORT_ID) o.name = fortLevelDef(B, o.level).name;

  const queue = prov.construction.map((j) => {
    const name = B.buildings[j.building]?.name ?? label(j.building);
    const title = j.kind === "demolish" ? `Demolish ${name}`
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

  const built = Object.entries(prov.buildings).filter(([, l]) => l > 0).map(([bid, level]) => {
    const rej = check("Demolish", { provinceId: id, building: bid });
    return { building: bid, name: B.buildings[bid]?.name ?? label(bid), level, maxLevel: B.buildings[bid]?.maxLevel ?? level, blocked: rej ? blockedText(rej, {}, resources) : null };
  });

  return {
    provinceId: id,
    slots: { used: usedSlots(B, prov), total: provinceSlots(B, geo, state.realms[prov.owner].capital === id) },
    season: seasonAt(T, now, startSeason),
    stock: resources,
    queue,
    options,
    built,
    demolishHours: B.construction.demolishHours,
    poorInvestmentHours: B.payback.poorInvestmentHours,
  };
}

/** Game hours as "45 min", "6.5 h" or "2 d 4 h". */
export function hoursText(h) {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h * 10) / 10} h`;
  const d = Math.floor(h / 24);
  const rest = Math.round(h - d * 24);
  return rest ? `${d} d ${rest} h` : `${d} d`;
}

function optionHtml(o, poorHours, stock) {
  const facts = [
    `${hoursText(o.hours)}${o.winter ? " (winter)" : ""}`,
    o.upkeep > 0 ? `+${o.upkeep.toFixed(1)} gold/h upkeep` : "no upkeep",
    o.payback === null ? null : Number.isFinite(o.payback) ? `pays back in ${hoursText(o.payback)}` : "adds nothing here",
  ].filter(Boolean).join(" · ");
  // Infinity counts as poor too: the building adds nothing in this province.
  const slow = o.payback !== null && o.payback > poorHours;
  return `<li class="build-option${o.blocked ? " is-blocked" : ""}">
${buildingIcon(o.building, { cls: "icon-lg" })}<div class="build-text"><strong>${esc(o.name)}</strong>${o.building === FORT_ID ? "" : ` <span class="muted">level ${o.level}</span>`}
<br>${costHtml(o.cost, stock)}
<br><span class="muted${slow ? " warn" : ""}">${facts}${slow ? " · poor investment" : ""}</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-build="${esc(o.building)}"${o.blocked ? " disabled" : ""} aria-label="Build ${esc(o.name)}${o.building === FORT_ID ? "" : ` level ${o.level}`}">Build</button>
</li>`;
}

function queueHtml(b) {
  if (!b.queue.length) return `<p class="muted">Nothing under construction.</p>`;
  const items = b.queue.map((q) => {
    const state = q.active
      ? `${Math.floor(q.progress * 100)}% · ${hoursText(q.hoursLeft)} left<span class="meter build"><span style="width:${(q.progress * 100).toFixed(1)}%"></span></span>`
      : "waiting";
    const refund = q.kind === "demolish" ? "" : ` (${Math.round(q.refundPct * 100)}% back)`;
    return `<li class="build-option">${buildingIcon(q.building, { cls: "icon-lg" })}<div class="build-text"><strong>${esc(q.title)}</strong><br><span class="muted">${state}</span></div>
<button type="button" class="btn btn-secondary" data-cancel="${esc(q.jobId)}" aria-label="Cancel ${esc(q.title)}${refund}" title="Cancel${refund}">Cancel</button></li>`;
  }).join("");
  return `<ul class="plain cards build-list">${items}</ul>`;
}

function builtHtml(b) {
  if (!b.built.length) return "";
  const items = b.built.map((x) => `<li class="build-option">${buildingIcon(x.building, { cls: "icon-lg" })}<div class="build-text">${esc(x.name)} <span class="muted">level ${x.level}${x.level >= x.maxLevel ? " (max)" : ""}</span>${x.blocked ? `<br><span class="muted">${esc(x.blocked)}</span>` : ""}</div>
<button type="button" class="btn btn-danger" data-demolish="${esc(x.building)}"${x.blocked ? " disabled" : ""} aria-label="Demolish ${esc(x.name)}" title="Demolish: ${hoursText(b.demolishHours)}, no refund, frees the slot">Demolish</button></li>`).join("");
  return `<h4>Built</h4><ul class="plain cards build-list">${items}</ul>`;
}

/**
 * The Build section's HTML. Buttons carry data-build, data-cancel or data-demolish.
 * @param {NonNullable<ReturnType<typeof buildInfo>>} b
 * @param {string} [notice]  the last order's problem, if any
 */
export function buildSectionHtml(b, notice = "") {
  return `<section class="build" id="build-section"><h3>Build <span class="muted">· slots ${b.slots.used} / ${b.slots.total} · ${esc(label(b.season))}</span></h3>
${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
<h4>Under construction</h4>
${queueHtml(b)}
<h4>Can build here</h4>
<ul class="plain cards build-list">${b.options.map((o) => optionHtml(o, b.poorInvestmentHours, b.stock)).join("")}</ul>
${builtHtml(b)}
</section>`;
}
