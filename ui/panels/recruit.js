// Recruit tab of the province window (M5, GDD §7, §9, D-092, D-107), for the
// player's own provinces: the recruitment queue and every unit of the realm's roster with its
// cost, manpower, training time and upkeep. Whether an order would be accepted, and why not,
// comes from engine.checkOrder. PC side panel and mobile bottom sheet share this content.

import { infoHtml } from "../parts/info.js";
import { icon, resourceIcon, unitIcon, unitPicture } from "../parts/icons.js";
import { costHtml, shortText, upkeepText } from "../parts/cost.js";
import { foldHtml } from "../parts/window.js";
import { realmCost, realmHours, realmRoster, recruitCost, recruitHours, armyUpkeep, levyCost, levyStatus, readyLevies, seasonAt, trainingHeld, unitRequirement, placementOk } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { esc, label } from "../html.js";
import { hoursText } from "./build.js";
import { shipOptionHtml, shipsInfo } from "./ships.js";
import { listed, plural } from "../format.js";

/** Short, player-facing text for an engine rejection. */
function blockedText(rej, cost, resources) {
  switch (rej.code) {
    case "NotEnoughResources": return shortText(cost, resources);
    case "BuildingRequired": return rej.needs ? `Needs ${rej.needs.name} ${rej.needs.level}` : rej.reason;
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
    const cost = realmCost(rules, world, state, realmId, "force", recruitCost(rules.units, unit));
    const rej = check({ provinceId: id, unit });
    return {
      unit, name: u.name, cost, icon: unitPicture(rules, unit),
      hours: realmHours(rules, world, state, realmId, "force", recruitHours(rules.units, rules.buildings, unit, prov.buildings)),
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
 * What the realm must build before it can train the companies it can't train anywhere yet, cheapest way first:
 * the province that lacks the fewest levels counts, of equals the capital. Units that need the same stand together.
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @returns {{building: string, text: string, units: {id: string, name: string}[], missing: number}[]}  building, pid: what to build first, and where
 */
export function soldierNeeds({ world, engine: { rules }, state, playerId }) {
  const { realmId } = state.players[playerId], { capital } = state.realms[realmId];
  const mine = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId).sort((a, b) => Number(b === capital) - Number(a === capital));
  const byNeed = new Map();
  for (const unit of realmRoster(rules.units, world.realms[realmId].culture)) {
    const { needs, capitalOnly } = unitRequirement(rules.buildings, unit);
    const lacks = mine.filter((pid) => !capitalOnly || pid === capital).map((pid) => {
      const have = state.provinces[pid].buildings;
      const open = Object.entries(needs).filter(([b, level]) => (have[b] ?? 0) < level);
      const possible = open.every(([b]) => placementOk(rules.buildings, rules.terrain, b, world.provinces[pid]));
      return { pid, open, missing: !possible ? Infinity : open.reduce((n, [b, level]) => n + level - (have[b] ?? 0), 0) };
    });
    if (!lacks.length || lacks.some((x) => !x.missing)) continue;
    const best = lacks.reduce((a, b) => (b.missing < a.missing ? b : a));
    if (best.missing === Infinity) continue;
    const text = listed(best.open.map(([b, level]) => `${rules.buildings.buildings[b].name} ${level}`)) + (capitalOnly ? " in your capital" : "");
    if (!byNeed.has(text)) byNeed.set(text, { pid: best.pid, building: best.open[0][0], text, units: [], missing: best.missing });
    byNeed.get(text).units.push({ id: unit, name: rules.units[unit].name });
  }
  return [...byNeed.values()].sort((a, b) => a.missing - b.missing);
}

/**
 * The levies one own province can raise, as rows for the realm's list.
 * @param {string} id
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function levyOptions(id, ctx) {
  const l = levyInfo(id, ctx);
  return l.options.map((o) => ({ ...o, code: o.blocked ? "Levies" : null, ready: l.ready, grain: l.grain, cost: l.cost, harvest: l.harvest }));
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
    return { unit, name: rules.units[unit].name, icon: unitPicture(rules, unit), hours: rules.units[unit].musterHours,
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


/** One unit as a tile, like the buildings of the Build tab; the picked one is explained below. */
export function unitTileHtml(o, picked, { mark = "", kind = "unit" } = {}) {
  return `<button type="button" class="tile${o.blocked ? " is-blocked" : ""}${o.locked ? " is-new" : ""}${o.unique ? " is-unique" : ""}" data-slot="${esc(o.unit)}" data-tip="${kind}:${esc(o.unit)}" aria-pressed="${o.unit === picked}" aria-label="${esc(o.name)}${o.blocked ? `. ${esc(o.blocked)}` : ""}">
${o.icon}<span class="tile-name">${esc(o.name)}</span>${mark ? `<span class="tile-level">${mark}</span>` : ""}</button>`;
}

/** "gold 2.4 and grain 1.2", with icons in place of the words. */
const lostText = (lost) => Object.entries(lost).map(([r, v]) => `<span class="nowrap">${resourceIcon(r)}<span class="sr-only">${esc(label(r))} </span>${v.toFixed(1)}/h</span>`).join(" ") || "nothing";

/** What raising costs the province, before and while levies are raised (D-115). */
export function levyCostHtml(l, { info = true } = {}) {
  const cost = `${lostText(l.cost.lost)} and ${Math.abs(l.cost.morale)} morale${l.harvest ? ", double at harvest" : ""}`;
  return `<p class="${l.cost.active ? "blocked" : "muted"}"${info ? ` id="levy-cost"` : ""}>${l.cost.active ? `Levies raised: this province loses ${cost}` : `The first costs this province ${cost}${info ? infoHtml("More of them cost only grain.") : ""}`}</p>`;
}

/** A picked levy: the buttons that raise it, what that costs, and the whole realm at once. */
function levyDetailHtml(o, l, folds) {
  const button = (n, text) => `<button type="button" class="btn${n === 1 ? " btn-secondary" : ""}" data-raise="${esc(o.unit)}" data-count="${n}"${o.blocked ? " disabled" : ""} aria-label="Raise ${n} ${esc(o.name)}">${text}</button>`;
  const r = l.realm;
  const realm = r.total > 0 ? foldHtml("realm-levies", `Whole realm (${plural(r.total, "company", "companies")} ready)`, folds["realm-levies"] ?? false,
    `<div class="raise-realm"><p class="muted">${esc(r.name)}, ${plural(r.provinces.length, "province", "provinces")}: ${resourceIcon("grain")}<span class="sr-only">Grain </span>${Math.round(r.total * l.grain)}/h, and the land loses ${lostText(r.lost)} and morale</p>
<button type="button" class="btn" data-raise-realm="${esc(r.unit)}">Raise all ${r.total}</button></div>`) : "";
  return `<ul class="plain cards build-list"><li class="build-option${o.blocked ? " is-blocked" : ""}" data-tip="unit:${esc(o.unit)}">${o.icon}<div class="build-text"><strong>${esc(o.name)}</strong>
<br><span class="muted">Free · ${hoursText(o.hours)} · upkeep ${resourceIcon("grain")}<span class="sr-only">Grain </span>${l.grain}/h</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<div class="raise-buttons">${button(1, "Raise 1")}${l.ready > 1 ? button(l.ready, `All ${l.ready}`) : ""}</div></li></ul>${levyCostHtml(l)}${realm}`;
}

function optionHtml(o, stock) {
  return `<ul class="plain cards build-list"><li class="build-option${o.blocked ? " is-blocked" : ""}" data-tip="unit:${esc(o.unit)}">
${o.icon}<div class="build-text"><strong>${esc(o.name)}</strong>${o.unique ? ` <span class="badge">unique</span>` : ""}
<br>${costHtml(o.cost, stock)}
<br><span class="muted">${hoursText(o.hours)} · upkeep ${upkeepText(o.upkeep)}/h</span>${o.blocked ? `<br><span class="blocked">${esc(o.blocked)}</span>` : ""}</div>
<button type="button" class="btn" data-recruit="${esc(o.unit)}"${o.blocked ? " disabled" : ""} aria-label="Recruit ${esc(o.name)}">Recruit</button></li></ul>`;
}

/** What is on its way: levies gathering, companies in training and ships being built. */
function queueHtml(r) {
  const row = (attr, mark, name, state, button = "") => `<li class="build-option"${attr}>${mark}<div class="build-text"><strong>${esc(name)}</strong><br><span class="muted">${state}</span></div>${button}</li>`;
  const bar = (share) => `<span class="meter build"><span style="width:${(share * 100).toFixed(1)}%"></span></span>`;
  const muster = r.levies.muster.map((m) => row(` data-muster="${esc(m.id)}"`, icon("flag", { cls: "icon-lg" }), m.text, `Mustering · ${hoursText(m.hoursLeft)} left${bar(m.progress)}`));
  const cancel = (what, q) => `<button type="button" class="btn btn-secondary" data-cancel-${what}="${esc(q.jobId)}" aria-label="Cancel ${esc(q.name)} (${Math.round(q.refundPct * 100)}% back)" data-hint="Cancel (${Math.round(q.refundPct * 100)}% back)">Cancel</button>`;
  const at = (q) => (q.active ? `${Math.floor(q.progress * 100)}% · ${hoursText(q.hoursLeft)} left${bar(q.progress)}`
    : q.held ? `<span class="warn">Waits for your standing order: upkeep would be ${Number.isFinite(q.held.pct) ? `${Math.round(q.held.pct)}%` : "more than all"} of your gold, above ${q.held.maxPct}%</span>` : "waiting");
  const training = r.queue.map((q) => row("", q.icon, q.name, at(q), cancel("recruit", q)));
  const ships = (r.ships?.queue ?? []).map((q) => row("", icon("ship", { cls: "icon-lg" }), q.name, `${q.port ? `For the Port on the ${esc(q.port)} · ` : ""}${at(q)}`, cancel("ship", q)));
  const all = [...muster, ...training, ...ships];
  return all.length ? `<h3>In progress${r.queue.length ? ` <span class="muted">${r.queue.length} of ${r.max} companies</span>` : ""}</h3><ul class="plain cards build-list">${all.join("")}</ul>` : "";
}

/** The tile that is open: the one picked, or else the first the player can order now. */
function openTile(r, picked) {
  const all = [...r.options, ...r.levies.options, ...(r.ships?.options ?? [])];
  return all.find((o) => o.unit === picked) ?? all.find((o) => !o.blocked) ?? all.find((o) => !o.locked) ?? all[0];
}

/**
 * The Recruit tab's HTML: every unit as a tile, the picked one with its price below. Buttons carry
 * data-slot (pick a tile), data-recruit, data-cancel-recruit, data-raise (with data-count),
 * data-raise-realm, data-ship ("raider" or "raider:<port>"), data-port, data-cancel-ship or data-fold.
 * @param {NonNullable<ReturnType<typeof recruitInfo>>} r
 * @param {string} [notice]  the last recruit order's problem, if any
 * @param {{picked?: string|null, folds?: Record<string, boolean>, port?: string|null}} [view]
 */
export function recruitSectionHtml(r, notice = "", { picked = null, folds = {}, port = null } = {}) {
  const l = r.levies, open = openTile(r, picked);
  const tiles = (list, more = () => ({})) => `<div class="tiles">${list.map((o) => unitTileHtml(o, open?.unit, more(o))).join("")}</div>`;
  const next = l.paused === "enemy" ? "an enemy army is here: no new ones" : l.nextDays === null ? "" : l.paused === "manpower" ? "no manpower for new ones" : `next in ${hoursText(l.nextDays * 24)}`;
  const levies = [`${l.ready} of ${Math.floor(l.limit + 1e-9)} ready`, l.raised >= 0.05 && `${Number(l.raised.toFixed(1))} raised`, next].filter(Boolean).join(" · ");
  const detail = !open ? "" : l.options.includes(open) ? levyDetailHtml(open, l, folds) : r.options.includes(open) ? optionHtml(open, r.stock) : shipOptionHtml(open, r.ships.stock, r.ships.ports, port);
  return `<section class="build" id="recruit-section">${notice ? `<p class="blocked" role="alert">${esc(notice)}</p>` : ""}
${queueHtml(r)}
<h3 id="levies">Levies <span class="muted">${levies}</span></h3>${tiles(l.options, (o) => ({ mark: o.blocked ? "" : String(l.ready) }))}
<h3>Companies</h3>${tiles(r.options)}
${r.ships ? `<h3 id="ships">Ships</h3>${tiles(r.ships.options, () => ({ kind: "ship" }))}` : ""}
<div id="recruit-detail">${detail}</div>
</section>`;
}
