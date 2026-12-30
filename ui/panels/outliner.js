// The outliner (M5.5, U6, D-109): the player's wars, armies, work in progress and provinces in one
// list, each a click away. outlinerInfo() gathers the facts, outlinerHtml() words them, both pure.
// On a PC it floats at the right of the map, with a switch between armies and provinces (D-288); on a phone the Realm and Armies tabs show its sections.

import { greatWorkState } from "../../engine/index.js";
import { patchHtml } from "../dom/patch.js";
import { allArmies, warsOf, occupationStatus, worksOf } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { FORT_ID, fortLevelDef } from "../../engine/forts.js";
import { borderFortName } from "../parts/borderForts.js";
import { esc, label } from "../html.js";
import { buildingIcon, icon, realmShield, unitIcon } from "../parts/icons.js";
import { armyName } from "../annals.js";
import { companies } from "../map/armies.js";
import { armyStatus } from "./army.js";
import { fleetStatus, isIdleFleet } from "./fleet.js";
import { fleetName, shipsIn } from "../map/fleets.js";
import { crisisInfo, crisisRows, unrestInfo, unrestRows } from "./succession.js";
import { dayPct, isHungry, lossesNow } from "./losses.js";
import { roughHours } from "./routePreview.js";

const COLOR_RE = /^#[0-9a-f]{6}$/i;
/** What the list can be cut to, in this order. */
const SECTIONS = ["crisis", "unrest", "wars", "armies", "fleets", "recruits", "work", "provinces"];
/** The two halves of the list on a PC (D-288). A crisis shows in both. */
export const LISTS = {
  armies: { name: "Armies", sections: ["crisis", "unrest", "wars", "armies", "fleets", "recruits"] },
  provinces: { name: "Provinces", sections: ["crisis", "unrest", "work", "provinces"] },
};

/** The switch between them, with how many there are. @param {ReturnType<typeof outlinerInfo>} o @param {string} list */
export const switchHtml = (o, list) => `<div class="out-switch" role="group" aria-label="What to list">${Object.entries(LISTS).map(([id, l]) =>
  `<button type="button" data-list="${id}" aria-pressed="${id === list}" data-hint="Switch between armies and provinces (E)">${icon(id === "armies" ? "flag" : "castle")}${l.name} <span class="muted">${o[id].length}</span></button>`).join("")}</div>`;

/**
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function outlinerInfo(ctx) {
  const { world, engine, state, playerId } = ctx;
  const realmId = state.players[playerId].realmId;
  const name = (pid) => world.provinces[pid]?.name ?? pid;
  const mine = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const wars = (mine.length ? warsOf(state, realmId) : [])
    .map((r) => warInfo(r, realmId, mine, ctx));
  const armies = allArmies(state).filter((a) => a.owner === realmId && a.role === "field").map((a) => {
    const s = armyStatus(a, ctx);
    const atSea = Boolean(state.voyages?.[a.id]);
    const loss = atSea ? null : lossesNow(a, ctx);
    return { losing: loss?.pctPerHour > 0 ? dayPct(loss.pctPerHour) : "", hungry: isHungry(loss), id: a.id, name: armyName(a, ctx), companies: companies(a), idle: !atSea && isIdle(a, s, state), fighting: s.fighting, moving: atSea || Boolean(a.move), raiding: Boolean(a.raiding),
      note: s.etaAt === null || a.wait ? s.text : `${s.text.replace(/^Marching to /, "To ")} · ${roughHours((s.etaAt - state.time) / MS_PER_HOUR)}` };
  });
  const fleets = Object.values(state.fleets ?? {}).filter((f) => f.owner === realmId).map((f) => {
    const s = fleetStatus(f, ctx);
    return { id: f.id, name: fleetName(f.id), ships: shipsIn(f.ships, f.lost), idle: isIdleFleet(f, ctx), fighting: s.fighting, moving: Boolean(f.move), raiding: f.task === "raid", note: s.etaAt === null ? s.text : `${s.text} · ${roughHours((s.etaAt - state.time) / MS_PER_HOUR)}` };
  });
  const jobs = [...mine.flatMap((pid) => jobsIn(pid, name(pid), engine.rules, state)), ...worksOfRealm(realmId, name, engine.rules, state), ...greatWorkJob(realmId, ctx)].sort((a, b) => a.hours - b.hours);
  // What is built belongs to the provinces, who is raised to the armies (D-292).
  const work = jobs.filter((j) => j.kind === "build"), recruits = jobs.filter((j) => j.kind !== "build");
  const capital = state.realms[realmId].capital;
  const provinces = mine.map((pid) => {
    const p = state.provinces[pid];
    const works = work.filter((w) => w.province === pid).length;
    const threat = threatTo(pid, realmId, state);
    return { id: pid, name: name(pid), capital: pid === capital, morale: p.morale, jobs: works, threat };
  }).sort((a, b) => Number(b.capital) - Number(a.capital) || a.name.localeCompare(b.name));
  return { crisis: crisisInfo(ctx), unrest: unrestInfo(ctx).filter((r) => r.cause === "conquest"), wars, armies, fleets, recruits, work, provinces };
}

/** An army that waits for orders at home: not marching, fighting, raiding or holding anything. */
export function isIdle(a, status, state) {
  return a.role === "field" && !a.move && !a.wait && !state.embarks?.[a.id] && !a.road && !a.raiding && !status.fighting && !a.standing && state.provinces[a.location]?.owner === a.owner;
}

/** What threatens an own province now: a battle, a siege or a raid by someone else, or "". */
export function threatTo(pid, realmId, state) {
  const p = state.provinces[pid];
  if (Object.values(state.battles ?? {}).some((b) => b.provinceId === pid)) return "Battle";
  if (p.occupation && p.occupation.realm !== realmId) return "Under siege";
  if (p.raid && p.raid.realm !== realmId) return "Raided";
  return "";
}

/** One war: who, and what is going on between the two now. */
function warInfo(enemy, realmId, mine, { world, engine, state }) {
  const realm = world.realms[enemy];
  const at = (list) => list.map((pid) => world.provinces[pid]?.name ?? pid).join(", ");
  const inMine = mine.filter((pid) => Object.values(state.armies).some((a) => a.owner === enemy && a.role === "field" && a.location === pid));
  const besieging = world.provinceIds.filter((pid) => state.provinces[pid].owner === enemy && occupationStatus(engine.rules, world, state, pid)?.realms.includes(realmId));
  const note = inMine.length ? `Their army is in ${at(inMine)}` : besieging.length ? `You hold ${at(besieging)}` : "No fighting now";
  return { realm: enemy, name: realm?.name ?? enemy, color: COLOR_RE.test(realm?.color ?? "") ? realm.color : "#888888",
    note, danger: inMine.length > 0, province: inMine[0] ?? besieging[0] ?? state.realms[enemy]?.capital ?? null };
}

/** Siege engines being built at the realm's sieges (D-124); a click selects the army that waits for them. */
function worksOfRealm(realmId, name, rules, state) {
  return Object.values(state.provinces).flatMap((p) => worksOf(p, realmId).map((j) => {
    const army = state.armies[j.armyId]?.owner === realmId ? j.armyId : Object.values(state.armies).find((a) => a.owner === realmId && a.location === p.id)?.id;
    return { ...progressOf(j, state.time), id: j.id, kind: "army", go: army ? `army:${army}` : `province:${p.id}`, name: rules.units[j.unit].name, glyph: unitIcon(rules, j.unit), province: p.id, provinceName: `Siege of ${name(p.id)}` };
  }));
}

/** The stage of the Great Work under way, if any (D-310). */
function greatWorkJob(realmId, { world, state }) {
  const { job } = greatWorkState(state, realmId);
  if (!job) return [];
  const { provinceId, name } = world.realms[realmId].greatWork;
  return [{ ...progressOf(job, state.time), id: job.id, kind: "build", go: `build:${provinceId}`, name: `${name}, stage ${job.stage}`, glyph: icon("build"), province: provinceId, provinceName: world.provinces[provinceId].name }];
}

/** How far a job is: waiting ones have no end yet. */
function progressOf(j, now) {
  const active = j.startedAt !== null;
  const span = active ? j.finishAt - j.startedAt : 0;
  return { active, hours: active ? Math.max(0, (j.finishAt - now) / MS_PER_HOUR) : Infinity, progress: span > 0 ? Math.max(0, Math.min(1, (now - j.startedAt) / span)) : 0 };
}

/** Construction and training in a province; waiting jobs come after everything that has started. */
function jobsIn(pid, provinceName, rules, state) {
  const p = state.provinces[pid];
  const job = (j, kind, name, glyph) => ({ ...progressOf(j, state.time), id: j.id, kind, go: `${kind}:${pid}`, name, glyph, province: pid, provinceName });
  const building = (j) => {
    const title = j.toward ? borderFortName(rules, j.level) : j.building === FORT_ID ? fortLevelDef(rules.buildings, j.level)?.name ?? "Fort" : `${rules.buildings.buildings[j.building]?.name ?? label(j.building)}${j.kind === "demolish" ? "" : ` ${j.level}`}`;
    return job(j, "build", j.kind === "demolish" ? `Demolish ${title}` : title, buildingIcon(j.building));
  };
  const mustering = (p.muster ?? []).map((j) => job(j, "recruit", "Levies mustering", icon("flag")));
  const slipway = (p.slipway ?? []).map((j) => job(j, "recruit", rules.sea.units[j.ship]?.name ?? label(j.ship), icon("ship")));
  return [...slipway, ...mustering, ...p.construction.map(building), ...p.recruitment.map((j) => job(j, "recruit", rules.units[j.unit]?.name ?? label(j.unit), unitIcon(rules, j.unit)))];
}

const row = (go, glyph, title, note, { cls = "", extra = "", end = "" } = {}) =>
  `<li><button type="button" class="out-row${cls ? ` ${cls}` : ""}" data-go="${esc(go)}"${extra}>${glyph}<span class="out-text"><strong>${title}</strong><span class="muted">${note}</span></span>${end}</button></li>`;

/** The number groups an army is in (D-184). */
const numbersHtml = (numbers = []) => numbers.map((n) => `<span class="army-number" aria-label="Group ${esc(n)}">${esc(n)}</span>`).join("");

/** Something under way: what, where, how long still. */
const jobRow = (w) => row(w.go, w.glyph, esc(w.name), `${esc(w.provinceName)} · ${w.active ? roughHours(w.hours) : "waiting"}`,
  { extra: ` data-job="${esc(w.id)}"`, end: w.active ? `<span class="meter build"><span style="width:${(w.progress * 100).toFixed(0)}%"></span></span>` : "" });

const BUILDERS = {
  wars: {
    title: "Wars", empty: "At peace with every realm.",
    rows: (o) => o.wars.map((w) => row(w.province ? `province:${w.province}` : "", realmShield(w.color), esc(w.name), esc(w.note), { cls: w.danger ? "danger" : "", extra: ` data-war="${esc(w.realm)}"` })),
  },
  crisis: { title: "Succession crisis", hideEmpty: true, count: (o) => o.crisis?.atRisk.length, rows: (o) => (o.crisis ? crisisRows(o.crisis) : []) },
  unrest: { title: "Unrest", hideEmpty: true, rows: (o) => unrestRows(o.unrest ?? []) },
  armies: {
    title: "Armies", empty: "No field armies. Recruit companies in a province.",
    rows: (o, v) => o.armies.map((a) => row(`army:${a.id}`, icon(a.fighting ? "swords" : a.raiding ? "flame" : a.moving ? "move" : "flag"), `${numbersHtml(v.numbers?.(a.id))}${esc(a.name)} · ${a.companies}`, `${a.idle ? "Idle " : ""}${esc(a.idle ? a.note.replace(/^In /, "in ") : a.note)}${a.losing ? `<br><span class="warn">${a.hungry ? "Short of supplies" : "Harsh weather"}: loses ${a.losing} a day</span>` : ""}`,
      { cls: a.fighting ? "danger" : "", extra: ` aria-pressed="${a.id === v.army || Boolean(v.group?.includes(a.id))}"` })),
  },
  fleets: {
    title: "Fleets", hideEmpty: true, empty: "",
    rows: (o, v) => o.fleets.map((f) => row(`fleet:${f.id}`, icon(f.fighting ? "swords" : "ship"), `${esc(f.name)} · ${f.ships}`, `${f.idle ? "Idle " : ""}${esc(f.idle ? f.note.replace(/^In /, "in ") : f.note)}`, { cls: f.fighting ? "danger" : "", extra: ` aria-pressed="${f.id === v.fleet}"` })),
  },
  recruits: { title: "Recruiting", empty: "Nobody is being recruited.", rows: (o) => o.recruits.map(jobRow) },
  work: { title: "In progress", empty: "Nothing is being built.", rows: (o) => o.work.map(jobRow) },
  provinces: {
    title: "Provinces", empty: "You hold no land.",
    rows: (o, v) => o.provinces.map((p) => row(`province:${p.id}`, icon(p.capital ? "crown" : "castle"), esc(p.name),
      `Morale ${Math.round(p.morale)}%${p.threat ? ` · ${p.threat}` : p.jobs ? ` · ${p.jobs} in progress` : ""}`, { cls: p.threat ? "danger" : "", extra: ` aria-pressed="${p.id === v.province}"` })),
  },
};

/**
 * @param {ReturnType<typeof outlinerInfo>} o
 * @param {object} [v]
 * @param {string[]} [v.sections]              which lists, in order
 * @param {Record<string, boolean>} [v.folds]  true = open, false = folded; Provinces starts folded
 * @param {boolean} [v.foldable]               headings fold their list (PC)
 * @param {string|null} [v.army]
 * @param {string[]} [v.group]
 * @param {(armyId: string) => string[]} [v.numbers]  the number groups of an army
 * @param {string|null} [v.province]
 */
export function outlinerHtml(o, v = {}) {
  const { sections = SECTIONS, folds = {}, foldable = true } = v;
  return sections.map((id) => {
    const b = BUILDERS[id];
    const rows = b.rows(o, v);
    if (b.hideEmpty && !rows.length) return "";
    const open = !foldable || (folds[id] ?? id !== "provinces");
    const n = b.count ? b.count(o) : rows.length;
    const count = n ? ` <span class="out-count">${n}</span>` : "";
    const head = foldable
      ? `<h3><button type="button" class="out-head" data-section="${id}" aria-expanded="${open}">${icon("chevron", { cls: "chev" })}${b.title}${count}</button></h3>`
      : `<h3>${b.title}${count}</h3>`;
    return `<section class="out-section" id="out-${id}">${head}${open ? (rows.length ? `<ul class="plain">${rows.join("")}</ul>` : `<p class="muted out-empty">${b.empty}</p>`) : ""}</section>`;
  }).join("");
}

/** localStorage key: which parts the player keeps open (an interface preference, not game state). */
const KEY = "medieval.outliner";

/**
 * @param {HTMLElement} el
 * @param {{ctx: () => any, view: () => {army: string|null, province: string|null}, onGo: (kind: string, id: string) => void, startOpen: boolean, storage?: Storage|null}} o
 */
export function mountOutliner(el, { ctx, view, onGo, startOpen, storage = safeStorage() }) {
  let prefs = { open: startOpen, folds: {}, list: "armies" };
  try { prefs = { ...prefs, ...JSON.parse(storage?.getItem(KEY) ?? "{}") }; } catch { /* unreadable: start afresh */ }
  if (!Object.hasOwn(LISTS, prefs.list)) prefs.list = "armies";
  let html = "";
  const keep = (next) => { prefs = { ...prefs, ...next }; storage?.setItem(KEY, JSON.stringify(prefs)); refresh(); };
  /** The open half. Its provinces are unfolded: they are what the switch is for. */
  function listsHtml() {
    const o = outlinerInfo(ctx());
    return `${switchHtml(o, prefs.list)}<div class="out-body">${outlinerHtml(o, { ...view(), sections: LISTS[prefs.list].sections, folds: { provinces: true, ...prefs.folds } })}</div>`;
  }
  const flip = (list) => { keep({ open: true, list }); const b = el.querySelector(".out-body"); if (b) b.scrollTop = 0; };
  function refresh() {
    if (document.body.dataset.layout === "mobile") return; // its lists are in the tabs (ui/mobile/tabBar.js)
    const next = `<h2 class="out-title"><button type="button" class="out-head" data-outliner aria-expanded="${prefs.open}" data-hint="Show or hide the list (G)">${icon("crown")}Your realm${icon("chevron", { cls: "chev" })}</button></h2>${
      prefs.open ? listsHtml() : ""}`;
    if (next === html) return;
    html = next;
    patchHtml(el, next);
  }
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    if (b.hasAttribute("data-outliner")) keep({ open: !prefs.open });
    else if (b.dataset.list) flip(b.dataset.list);
    else if (b.dataset.section) keep({ folds: { ...prefs.folds, [b.dataset.section]: b.getAttribute("aria-expanded") !== "true" } });
    else goFrom(b, onGo);
  });
  return {
    refresh, toggle: () => keep({ open: !prefs.open }),
    /** The other half: armies or provinces. */
    flip: () => flip(prefs.list === "armies" ? "provinces" : "armies"),
  };
}

/** Follow a row's data-go ("army:army_1"). */
export function goFrom(button, onGo) {
  const [kind, id] = (button.dataset.go ?? "").split(":");
  if (id) onGo(kind, id);
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
