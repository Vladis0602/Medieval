// The Build page of the realm (M12.5, D-183): pick a building or a unit, see every own province
// where it can be ordered, and order it there. What is possible, and why not, comes from build.js
// and recruit.js, so from engine.checkOrder. worksInfo() and worksHtml() are pure.

import { greatWorkHtml, greatWorkInfo } from "./greatWork.js";
import { costHtml, upkeepText } from "../parts/cost.js";
import { buildingPicture, icon, shipPicture } from "../parts/icons.js";
import { infoHtml } from "../parts/info.js";
import { foldHtml } from "../parts/window.js";
import { placeName, BORDER_FORT_ID, FORT_ID } from "../../engine/index.js";
import { buildPayload, isBorderFort } from "../parts/borderForts.js";
import { esc } from "../html.js";
import { buildInfo, hoursText, isPoor } from "./build.js";
import { recruitOptions } from "./recruit.js";
import { portChoices, portsHtml, shipOptions } from "./ships.js";

/** The tile that lists what raiders and pillage destroyed. */
const REPAIR = "repair";
/** A second click this soon would order what has moved under the mouse. */
const DOUBLE_CLICK_MS = 300;
/** Not enough in stock passes by itself: the row stays in its place, so the list doesn't jump. */
const stays = (o) => !o.blocked || o.code === "NotEnoughResources";

/** What the page starts with. blocked: is the list of what isn't possible open? null: only if there is no other. ports: {province: the port chosen for its new ships} (D-294). */
export const newWorks = () => ({ kind: "build", pick: null, blocked: null, ports: {}, at: -Infinity });

const byTime = (a, b) => a.hours - b.hours || a.province.localeCompare(b.province);
/** Soonest repaid first; without a payback the lowest level first. */
const byPayback = (a, b) => (a.payback === null || b.payback === null || a.payback === b.payback ? a.level - b.level || byTime(a, b) : a.payback - b.payback);

/** @returns {{id: string, name: string, glyph: string, tip: string, rows: any[]}[]} */
function buildTiles(mine, ctx) {
  const { buildings } = ctx.engine.rules.buildings;
  const rows = mine.flatMap((pid) => {
    const b = buildInfo(pid, ctx);
    // A fort towards our own or an ally's land is built in the province's window.
    const inner = new Set(b?.borders.filter((t) => t.inner).map((t) => t.toward));
    return (b?.options ?? []).filter((o) => !inner.has(o.toward)).map((o) => ({ ...o, pid, facing: o.toward ? placeName(ctx.world, o.toward) : "", province: ctx.world.provinces[pid].name, poor: isPoor(o, b.poorInvestmentHours) }));
  });
  const tile = (id, name, list) => ({ id, name, glyph: id === REPAIR ? icon("build") : buildingPicture(id), tip: id === REPAIR ? "" : `building:${id}:0`, rows: list.sort(byPayback) });
  return [
    tile(REPAIR, "Repairs", rows.filter((r) => r.repair)),
    ...Object.entries(buildings).map(([id, def]) => tile(id, def.name, rows.filter((r) => r.building === id && !r.repair))),
    tile(FORT_ID, "Fort", rows.filter((r) => r.building === FORT_ID)),
    tile(BORDER_FORT_ID, "Border fort", rows.filter((r) => r.toward)),
  ].filter((t) => t.rows.length);
}

function unitTiles(mine, ctx) {
  const rows = mine.flatMap((pid) => recruitOptions(pid, ctx).map((o) => ({ ...o, pid, province: ctx.world.provinces[pid].name, queued: ctx.state.provinces[pid].recruitment.length })));
  return [...new Set(rows.map((r) => r.unit))].map((id) => {
    const list = rows.filter((r) => r.unit === id).sort(byTime);
    return { id, name: list[0].name, glyph: list[0].icon, tip: `unit:${id}`, rows: list };
  });
}

function shipTiles(mine, ctx, chosen) {
  const ports = Object.fromEntries(mine.map((pid) => [pid, portChoices(ctx.world, pid)]));
  const portOf = (pid) => ports[pid].find((p) => p.id === chosen[pid])?.id ?? ports[pid][0]?.id ?? null;
  const rows = mine.flatMap((pid) => shipOptions(pid, ctx).map((o) => ({ ...o, pid, ports: ports[pid], port: portOf(pid), province: ctx.world.provinces[pid].name, queued: ctx.state.provinces[pid].slipway.length })));
  return [...new Set(rows.map((r) => r.ship))].map((id) => {
    const list = rows.filter((r) => r.ship === id).sort(byTime);
    return { id, name: list[0].name, glyph: shipPicture(ctx.engine.rules, id), tip: `ship:${id}`, rows: list };
  });
}
const TILES = { build: buildTiles, recruit: unitTiles, ships: shipTiles };

/**
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @param {ReturnType<typeof newWorks>} works
 */
export function worksInfo(ctx, works) {
  const { world, state, playerId } = ctx;
  const { realmId } = state.players[playerId];
  const mine = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const tiles = TILES[works.kind](mine, ctx, works.ports).map((t) => ({ ...t, ready: t.rows.filter((r) => !r.blocked).length }));
  return { work: works.kind === "build" ? greatWorkInfo(ctx) : null, kind: works.kind, coast: mine.some((pid) => world.seas?.ofProvince[pid]), tiles, picked: tiles.find((t) => t.id === works.pick) ?? null, stock: state.realms[realmId].resources };
}

function tileHtml(t, picked) {
  return `<button type="button" class="tile${t.ready ? "" : " is-empty"}" data-works="pick:${esc(t.id)}"${t.tip ? ` data-tip="${esc(t.tip)}"` : ""} aria-pressed="${picked?.id === t.id}" aria-label="${esc(t.name)}: ${t.ready ? `possible in ${t.ready}` : "not possible now"}">
${t.glyph}<span class="tile-name">${esc(t.name)}</span>${t.ready ? `<span class="tile-level">${t.ready}</span>` : ""}</button>`;
}

/** What the order would do there: "Level 2", "Stone Keep", "Farmland 1". */
const whatHtml = (r, id) => (r.unit ? (r.queued ? `${r.queued} ${r.ship ? "on the slipway" : "being recruited"}` : "") : id === REPAIR ? `${esc(r.name)} ${r.level}` : r.toward ? `${esc(r.name)} towards ${esc(r.facing)}` : r.building === FORT_ID ? esc(r.name) : r.level > 1 ? `Level ${r.level}` : "New");

function rowHtml(r, id, stock) {
  const what = whatHtml(r, id);
  const facts = [
    `${hoursText(r.hours)}${r.winter ? " (winter)" : ""}`,
    !r.unit && Object.keys(r.upkeep).length ? `+${upkeepText(r.upkeep)}/h upkeep` : null,
    r.unit || r.payback === null ? null : Number.isFinite(r.payback) ? `pays back in ${hoursText(r.payback)}` : "adds nothing here",
  ].filter(Boolean).join(" · ");
  const verb = r.ship ? "Build" : r.unit ? "Recruit" : r.repair ? "Repair" : r.level > 1 && r.building !== FORT_ID && !isBorderFort(r.building) ? "Upgrade" : "Build";
  return `<li class="build-option${r.blocked ? " is-blocked" : ""}"><div class="build-text"><button type="button" class="link" data-go="look:${esc(r.pid)}" data-hint="Show it on the map"><strong>${esc(r.province)}</strong></button>${what ? ` <span class="muted">${what}</span>` : ""}
<br>${costHtml(r.cost, stock)}
<br><span class="muted${r.poor ? " warn" : ""}">${facts}${r.poor && Number.isFinite(r.payback) ? " · poor investment" : ""}</span>${r.blocked ? `<br><span class="blocked">${esc(r.blocked)}</span>` : ""}${
    r.ports && stays(r) ? portsHtml(r.ports, r.port, (z) => `data-works="port:${esc(r.pid)}:${esc(z)}"`) : ""}</div>
<button type="button" class="btn" data-works="${r.ship ? "ship" : r.unit ? "recruit" : "build"}:${esc(r.pid)}:${esc(r.unit ?? r.key)}${r.port ? `:${esc(r.port)}` : ""}"${r.blocked ? " disabled" : ""} aria-label="${verb} ${esc(r.name)} in ${esc(r.province)}">${verb}</button></li>`;
}

function listHtml(w, t, open) {
  const list = (rows) => `<ul class="plain cards build-list">${rows.map((r) => rowHtml(r, t.id, w.stock)).join("")}</ul>`;
  const now = t.rows.filter(stays);
  const not = t.rows.filter((r) => !stays(r));
  return `<h3>${esc(t.name)}</h3>${now.length ? list(now) : `<p class="muted">Not possible in any of your provinces now.</p>`}${
    not.length ? foldHtml("works", `Not possible now (${not.length})`, open ?? !now.length, list(not)) : ""}`;
}

/**
 * Buttons carry data-works: "kind:build", "pick:farmland", "build:<province>:<building>",
 * "recruit:<province>:<unit>", "ship:<province>:<ship>[:<port>]", "port:<province>:<port>".
 * @param {ReturnType<typeof worksInfo>} w
 * @param {{works: ReturnType<typeof newWorks>, worksNotice?: string}} view
 */
export function worksHtml(w, { works, worksNotice = "" }) {
  const kind = (id, name) => `<button type="button" class="btn btn-secondary" data-works="kind:${id}" aria-pressed="${w.kind === id}">${name}</button>`;
  return `<section class="court works"><div class="acts" role="group" aria-label="What to order">${kind("build", "Buildings")}${kind("recruit", "Companies")}${w.coast ? kind("ships", "Ships") : ""}</div>
${worksNotice ? `<p class="blocked" role="alert">${esc(worksNotice)}</p>` : ""}${w.work ? greatWorkHtml(w.work, { away: true }) : ""}
<p class="muted">${w.kind === "build" ? "Pick a building" : w.kind === "ships" ? "Pick a ship" : "Pick a company"}${infoHtml("The number says in how many of your provinces you can order it now.")}</p>
<div class="tiles">${w.tiles.map((t) => tileHtml(t, w.picked)).join("")}</div>
<div id="works-list">${w.picked ? listHtml(w, w.picked, works.blocked) : ""}</div></section>`;
}

/**
 * Follow a data-works button, or the fold of the list.
 * @param {HTMLElement} button
 * @param {{selection: any, orders: any, refresh: () => void, now?: () => number}} o
 * @returns {boolean} it was one of these buttons
 */
export function pressWorks(button, { selection, orders, refresh, now = () => performance.now() }) {
  const { works } = selection;
  if (button.dataset.fold === "works") { selection.works = { ...works, blocked: button.getAttribute("aria-expanded") !== "true" }; refresh(); return true; }
  if (button.dataset.great) { orders.give({ type: button.dataset.great, payload: {}, section: "works" }); return true; }
  if (!button.dataset.works) return false;
  const [what, a, ...rest] = button.dataset.works.split(":");
  const b = rest.join(":");
  if (what === "kind" || what === "pick") {
    orders.clearNotice("works");
    selection.works = what === "kind" ? { ...newWorks(), kind: a } : { ...works, pick: a, blocked: null };
    refresh();
    return true;
  }
  if (what === "port") { selection.works = { ...works, ports: { ...works.ports, [a]: b } }; refresh(); return true; }
  const at = now();
  const again = what === "build" && at - works.at < DOUBLE_CLICK_MS;
  selection.works = { ...works, at };
  if (!again) orders.give(what === "build" ? { type: "Build", payload: buildPayload(a, b), section: "works" } : what === "ship" ? { type: "BuildShip", payload: { provinceId: a, ship: rest[0], ...(rest[1] && { port: rest[1] }) }, section: "works" } : { type: "Recruit", payload: { provinceId: a, unit: b }, section: "works" });
  return true;
}
