// Recruit tab of the province window (M5, GDD §7, §9, D-092, D-107), for the
// player's own provinces: the recruitment queue and every unit of the realm's roster with its
// cost, manpower, training time and upkeep. Whether an order would be accepted, and why not,
// comes from engine.checkOrder. PC side panel and mobile bottom sheet share this content.

import { icon, resourceIcon, unitIcon } from "../parts/icons.js";
import { costHtml } from "../parts/cost.js";
import { foldHtml } from "../parts/window.js";
import { realmRoster, recruitCost, recruitHours, armyUpkeep, levyCost, levyStatus, readyLevies, seasonAt, trainingHeld, unitRequirement } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "../html.js";
import { hoursText } from "./build.js";
import { shipsHtml, shipsInfo } from "./ships.js";

/** Short, player-facing text for an engine rejection. */
function blockedText(rej, cost, resources) {
  switch (rej.code) {
    case "NotEnoughResources": {
      const short = Object.keys(cost).filter((r) => (resources[r] ?? 0) < cost[r]);
      return `Need ${short.map((r) => `${Math.ceil(cost[r] - (resources[r] ?? 0))} more ${r}`).join(", ")}`;
    }
    case "BuildingRequired": {
      const m = /needs (.+) (\d+) in/.exec(rej.reason);
      return m ? `Needs ${m[1]} ${m[2]}` : rej.reason;
    }
    case "CapitalOnly": return "Only in your capital";
    case "QueueFull": return "Queue full";
    case "RecruitingStopped": return "Upkeep unpaid: recruiting stopped";
    default: return rej.reason;
  }
}

const LOCKED = new Set(["BuildingRequired", "CapitalOnly"]);

/**
 * Every company of the realm's roster as an order for one own province.
 * @param {string} id
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function recruitOptions(id, { world, engine, state, playerId }) {
  const { rules } = engine;
  const prov = state.provinces[id];
  const { realmId } = state.players[playerId];
  const { resources } = state.realms[realmId];
  const check = (payload) => engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: state.time, type: "Recruit", payload });
  return realmRoster(rules.units, world.realms[realmId].culture).map((unit) => {
    const u = rules.units[unit];
    const cost = recruitCost(rules.units, unit);
    const rej = check({ provinceId: id, unit });
    return {
      unit, name: u.name, cost, icon: unitIcon(rules, unit, { cls: "icon-lg" }),
      hours: recruitHours(rules.units, rules.buildings, unit, prov.buildings),
      upkeep: armyUpkeep(rules, { units: { [unit]: 1 } }),
      unique: Boolean(u.culture),
      code: rej?.code ?? null,
      blocked: rej ? blockedText(rej, cost, resources) : null,
      /** Can never be trained here as the province is now: a building, or the capital, is missing. */
      locked: Boolean(rej) && LOCKED.has(rej.code),
    };
  });
}

/**
 * Everything the recruit menu shows for one province, or null if it isn't the player's.
 * @param {string} id
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function recruitInfo(id, { world, engine, state, playerId }) {
  const player = state.players[playerId];
  const prov = state.provinces[id];
  if (!player || !prov || prov.owner !== player.realmId) return null;
  const { rules } = engine;
  const resources = state.realms[player.realmId].resources;
  const now = state.time;
  const options = recruitOptions(id, { world, engine, state, playerId });
  // Units this province can train first, then the rest; roster order otherwise.
  options.sort((a, b) => Number(a.locked) - Number(b.locked));
  const queue = prov.recruitment.map((j) => {
    const active = j.startedAt !== null;
    const span = active ? j.finishAt - j.startedAt : 0;
    return {
      jobId: j.id, name: rules.units[j.unit]?.name ?? label(j.unit), icon: unitIcon(rules, j.unit, { cls: "icon-lg" }), active,
      progress: active && span > 0 ? Math.min(1, (now - j.startedAt) / span) : 0,
      hoursLeft: active ? Math.max(0, (j.finishAt - now) / MS_PER_HOUR) : null,
      refundPct: active ? rules.buildings.recruitment.cancelRefund : 1,
      held: !active && j === prov.recruitment[0] ? trainingHeld(rules, world, state, prov.owner, j.unit) : null,
    };
  });
  return { provinceId: id, stock: resources, queue, options, levies: levyInfo(id, { world, engine, state, playerId }), ships: shipsInfo(id, { world, engine, state, playerId }), max: rules.buildings.recruitment.activePerProvince + rules.buildings.recruitment.queuePerProvince };
}

/**
 * The levies part of the tab (D-114): the pool, who is mustering, what can be raised here, and what
 * the whole realm could raise at once.
 */
function levyInfo(id, { world, engine, state, playerId }) {
  const { rules } = engine;
  const prov = state.provinces[id];
  const s = levyStatus(rules, world, state, id);
  const check = (pid, unit, n) => engine.checkOrder(state, { orderId: "ui_check", playerId, issuedAt: state.time, type: "RaiseLevies", payload: { provinceId: pid, units: { [unit]: n } } });
  const roster = realmRoster(rules.units, world.realms[prov.owner].culture, "levy");
  const options = roster.map((unit) => {
    const rej = check(id, unit, 1);
    return { unit, name: rules.units[unit].name, icon: unitIcon(rules, unit, { cls: "icon-lg" }), hours: rules.units[unit].musterHours,
      blocked: !rej ? null : rej.code === "NotEnoughLevies" ? "No company ready" : blockedText(rej, {}, {}) };
  });
  const everywhere = roster.find((u) => !Object.keys(unitRequirement(rules.buildings, u).needs).length) ?? null;
  const realm = everywhere ? world.provinceIds.filter((pid) => state.provinces[pid].owner === prov.owner)
    .map((pid) => ({ pid, n: readyLevies(state.provinces[pid]) })).filter(({ pid, n }) => n > 0 && !check(pid, everywhere, n)) : [];
  const costOf = (pid) => levyCost(rules, world, state, pid);
  const realmLost = {};
  for (const { pid } of realm) {
    const c = costOf(pid);
    if (!c.active) for (const [r, v] of Object.entries(c.lost)) realmLost[r] = (realmLost[r] ?? 0) + v;
  }
  const muster = prov.muster.map((j) => ({
    id: j.id, text: Object.entries(j.units).map(([u, n]) => `${n} ${rules.units[u]?.name ?? label(u)}`).join(", "),
    progress: Math.min(1, (state.time - j.startedAt) / (j.finishAt - j.startedAt)), hoursLeft: Math.max(0, (j.finishAt - state.time) / MS_PER_HOUR),
  }));
  const season = seasonAt(rules.terrain, state.time, world.scenario.startSeason);
  const harvest = (rules.data.economy.levies.whileRaised.seasonMultiplier[season] ?? 1) > 1;
  return { ...s, options, muster, cost: costOf(id), harvest, grain: rules.data.units.economy.upkeep.levyGrainPerHour,
    realm: { unit: everywhere, name: everywhere ? rules.units[everywhere].name : "", provinces: realm, lost: realmLost, total: realm.reduce((sum, x) => sum + x.n, 0) } };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function levyOptionHtml(o, ready) {
  const button = (n, text) => `<button type="button" class="btn${n === 1 ? " btn-secondary" : ""}" data-raise="${esc(o.unit)}" data-count="${n}"${o.blocked ? " disabled" : ""} aria-label="Raise ${n} ${esc(o.name)}">${text}</button>`;
  return `<li class="build-option${o.blocked ? " is-blocked" : ""}" data-tip="unit:${esc(o.unit)}">${o.icon}<div class="build-text"><strong>${esc(o.name)}</strong>
<br><span class="muted">Musters in ${hoursText(o.hours)}</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<div class="raise-buttons">${button(1, "Raise 1")}${ready > 1 ? button(ready, `All ${ready}`) : ""}</div></li>`;
}

/** "gold 2.4 and grain 1.2", with icons in place of the words. */
const lostText = (lost) => Object.entries(lost).map(([r, v]) => `<span class="nowrap">${resourceIcon(r)}<span class="sr-only">${esc(label(r))} </span>${v.toFixed(1)}</span>`).join(" and ") || "nothing";

/** What raising costs the province, before and while levies are raised (D-115). */
function levyCostHtml(l) {
  const morale = `${Math.abs(l.cost.morale)} morale`;
  return `<p class="${l.cost.active ? "blocked" : "muted"}" id="levy-cost">${l.cost.active ? "While levies are raised this province loses" : "The first company raised costs this province"} ${lostText(l.cost.lost)} per hour and ${morale}${
    l.harvest ? ", double output loss at harvest" : ""}.${l.cost.active ? "" : " More companies add only their grain."}</p>`;
}

function leviesHtml(l, folds) {
  const next = l.paused === "enemy" ? "An enemy army is here: the pool doesn't refill." : l.nextDays === null ? "" : l.paused === "manpower" ? "Not refilling: your realm has no manpower."
    : `Next company in ${hoursText(l.nextDays * 24)}.`;
  const r = l.realm;
  const realm = r.total > 0 ? foldHtml("realm-levies", `Whole realm (${plural(r.total, "company", "companies")} ready)`, folds["realm-levies"] ?? false,
    `<div class="raise-realm"><p class="muted">Raises every ready company as ${esc(r.name)} in ${plural(r.provinces.length, "province", "provinces")}, for ${Math.round(r.total * l.grain)} more grain per hour. The provinces also lose ${lostText(r.lost)} per hour and morale.</p>
<button type="button" class="btn" data-raise-realm="${esc(r.unit)}">Raise all ${r.total}</button></div>`) : "";
  return `<h3 id="levies">Levies <span class="muted">${l.ready} ready${l.raised >= 0.05 ? ` · ${Number(l.raised.toFixed(1))} raised` : ""} · limit ${Math.floor(l.limit + 1e-9)}</span></h3>
<p class="muted">Free to raise, ${resourceIcon("grain")}${l.grain} per hour each while they serve. ${next}</p>
${levyCostHtml(l)}
${l.muster.length ? `<ul class="plain cards build-list">${l.muster.map((m) => `<li class="build-option" data-muster="${esc(m.id)}">${icon("flag", { cls: "icon-lg" })}<div class="build-text"><strong>${esc(m.text)}</strong><br><span class="muted">Mustering · ${hoursText(m.hoursLeft)} left<span class="meter build"><span style="width:${(m.progress * 100).toFixed(1)}%"></span></span></span></div></li>`).join("")}</ul>` : ""}
<ul class="plain cards build-list">${l.options.map((o) => levyOptionHtml(o, l.ready)).join("")}</ul>${realm}`;
}

const upkeepText = (u) => Object.entries(u).filter(([, v]) => v > 0).map(([r, v]) => `${resourceIcon(r)}<span class="sr-only">${esc(label(r))} </span>${v.toFixed(1)}`).join(" ");

function optionHtml(o, stock) {
  return `<li class="build-option${o.blocked ? " is-blocked" : ""}" data-tip="unit:${esc(o.unit)}">
${o.icon}<div class="build-text"><strong>${esc(o.name)}</strong>${o.unique ? ` <span class="badge">unique</span>` : ""}
<br>${costHtml(o.cost, stock)}
<br><span class="muted">${hoursText(o.hours)} · upkeep per h ${upkeepText(o.upkeep)}</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-recruit="${esc(o.unit)}"${o.blocked ? " disabled" : ""} aria-label="Recruit ${esc(o.name)}">Recruit</button>
</li>`;
}

function queueHtml(r) {
  if (!r.queue.length) return "";
  return `<h3>In training <span class="muted">${r.queue.length} of ${r.max}</span></h3><ul class="plain cards build-list">${r.queue.map((q) => {
    const state = q.active
      ? `${Math.floor(q.progress * 100)}% · ${hoursText(q.hoursLeft)} left<span class="meter build"><span style="width:${(q.progress * 100).toFixed(1)}%"></span></span>`
      : q.held ? `<span class="warn">Waits for your standing order: upkeep would be ${Number.isFinite(q.held.pct) ? `${Math.round(q.held.pct)}%` : "more than all"} of your gold, above ${q.held.maxPct}%</span>` : "waiting";
    const refund = ` (${Math.round(q.refundPct * 100)}% back)`;
    return `<li class="build-option">${q.icon}<div class="build-text"><strong>${esc(q.name)}</strong><br><span class="muted">${state}</span></div>
<button type="button" class="btn btn-secondary" data-cancel-recruit="${esc(q.jobId)}" aria-label="Cancel ${esc(q.name)}${refund}" data-hint="Cancel${refund}">Cancel</button></li>`;
  }).join("")}</ul>`;
}

/**
 * The Recruit tab's HTML. Buttons carry data-recruit, data-cancel-recruit, data-raise (with
 * data-count), data-raise-realm, data-ship, data-cancel-ship or data-fold.
 * @param {NonNullable<ReturnType<typeof recruitInfo>>} r
 * @param {string} [notice]  the last recruit order's problem, if any
 * @param {{folds?: Record<string, boolean>}} [view]
 */
export function recruitSectionHtml(r, notice = "", { folds = {} } = {}) {
  const list = (items) => `<ul class="plain cards build-list">${items.map((o) => optionHtml(o, r.stock)).join("")}</ul>`;
  const locked = r.options.filter((o) => o.locked);
  const open = r.options.filter((o) => !o.locked);
  return `<section class="build" id="recruit-section">${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
${queueHtml(r)}
${leviesHtml(r.levies, folds)}
<h3>Companies</h3>
${open.length ? list(open) : `<p class="muted">Nothing can be trained here yet. The Build tab has what the companies below need.</p>`}
${locked.length ? foldHtml("locked", `Not available here yet (${locked.length})`, folds.locked ?? !open.length, list(locked)) : ""}
${shipsHtml(r.ships, folds)}
</section>`;
}
