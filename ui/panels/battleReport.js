// The report of a battle that is over (D-229): what both sides brought and what was left, as unit cards, how the
// fight went round by round, and what became of the commanders. Read from the event log, so it also works for every
// battle of a saved game. Battles on land, storms, sallies and battles at sea share it.

import { battlefield } from "../../engine/combat.js";
import { annals } from "../annals.js";
import { patchHtml } from "../dom/patch.js";
import { esc, hexColor, label, NO_COLOR } from "../html.js";
import { formatGameTime, listed, percent, plural, shortRealmName } from "../format.js";
import { icon, realmShield, shipPicture, unitPicture } from "../parts/icons.js";
import { sceneHtml } from "../parts/pictures.js";
import { placeOf } from "../map/battlefields.js";
import { unitCardsHtml } from "../parts/unitCard.js";
import { windowHead } from "../parts/window.js";
import { noticeFor } from "../notifications/rules.js";
import { fmtSupply } from "./losses.js";

const SIDES = /** @type {const} */ ([["a", "attacker"], ["b", "defender"]]);
const FATES = { CommanderCaptured: "captured", CommanderKilled: "killed", CommanderEscaped: "escaped" };
const CHART = { width: 480, height: 115, left: 48, right: 8, top: 8, bottom: 20 };

/** What was left of a side, in a word or two. */
function outcomeOf(e, k, left) {
  const p = e.payload;
  if (left === 0) return "destroyed";
  if (e.type === "SallyFought") return k === "a" ? "back behind the walls" : p.besiegersBroke ? "fell back" : "held the siege";
  if (!p.winnerRealm) return p.decided === false ? "held" : "fell back";
  if (p[k === "a" ? "attacker" : "defender"].realm === p.winnerRealm) return "won";
  return p.assault && k === "b" ? "destroyed" : "fell back";
}

function sideInfo(e, k, role, { world, rules, realmId }) {
  const p = e.payload, side = p[role], sea = e.type === "SeaBattleResolved";
  const units = sea ? rules.sea.units : rules.units;
  const goneBelow = (sea ? rules.sea : rules).combat.companyGoneBelow;
  const cards = Object.entries(p.start[k]).filter(([, n]) => n > 0).map(([id, start]) => {
    const end = p.end[k][id] ?? 0, count = end < goneBelow ? 0 : end; // what is left of a spent company goes home
    return { id, name: units[id]?.name ?? label(id), count, lost: start - count, gone: count === 0, picture: sea ? shipPicture(rules, id) : unitPicture(rules, id), unique: Boolean(units[id]?.culture) };
  });
  const sum = (f) => cards.reduce((s, u) => s + f(u), 0);
  const left = sum((u) => u.count), realms = [...new Set([side.realm, ...(side.realms ?? []), ...(side.allies ?? [])])];
  return {
    key: k, role: label(role), mine: realms.includes(realmId), names: listed(realms.map((id) => shortRealmName(world.realms[id]?.name ?? id))),
    colors: realms.map((id) => hexColor(world.realms[id]?.color, NO_COLOR)), cards, start: sum((u) => u.count + u.lost), left, outcome: outcomeOf(e, k, left),
  };
}

/** What became of the lords who fought: told right after the battle, before anything else happens. */
function fatesOf(events, at, { world }) {
  const out = [];
  for (let i = at + 1; i < events.length && events[i].time === events[at].time && !events[i].payload.battleId; i++) {
    const { type, payload: p } = events[i];
    if (FATES[type]) out.push(`${p.name}${p.role === "ruler" ? ", ruler" : ""} of ${world.realms[p.realm]?.name ?? p.realm}: ${FATES[type]}`);
  }
  return out;
}

/** Where it was fought, and what that did for the defender. */
function groundOf(e, { rules }) {
  const p = e.payload;
  if (e.type === "SeaBattleResolved") return [];
  const saved = 1 - 1 / battlefield(rules, p).defDiv;
  return [
    `${label(p.terrain)}${p.river ? ", across a river" : ""}`,
    saved > 0.005 && `Defenders took ${percent(saved)} less damage`,
    p.breached && "Walls breached",
    p.timedOut && "It dragged on, and the attacker gave up",
  ].filter(Boolean);
}

/** The picture over the report: ships, walls stormed or defended, or a battle in the open. */
const sceneOf = (e) => (e.type === "SeaBattleResolved" ? "sea" : e.type === "SallyFought" || e.payload.assault || e.payload.fort ? "storm" : "battle");

/**
 * @param {string} id  the event's id
 * @param {{world: any, rules: any, state: any, realmId: string}} ctx  state: what the player may see
 * @returns {null | {title: string, scene: ReturnType<typeof sceneOf>, time: number, place: string|null, rounds: number, ground: string[], fates: string[], others: {id: string, text: string}[],
 *   sides: ReturnType<typeof sideInfo>[], course: number[][]}}  null: no such battle, or not the player's
 */
export function battleReport(id, ctx) {
  const at = ctx.state.events.findIndex((e) => e.id === id);
  const e = ctx.state.events[at];
  const notice = e?.payload.start ? noticeFor(e, ctx) : null;
  if (!notice?.report) return null;
  // The player's side comes first.
  const sides = SIDES.map(([k, role]) => sideInfo(e, k, role, ctx)).sort((x, y) => Number(y.mine) - Number(x.mine));
  const rounds = e.payload.rounds ?? [];
  return {
    title: notice.title, scene: sceneOf(e), time: e.time, place: notice.provinceId, rounds: rounds.length, ground: groundOf(e, ctx), fates: fatesOf(ctx.state.events, at, ctx),
    others: battlesThere(id, ctx).filter((b) => b.id !== id).map((b) => ({ id: b.id, text: [b.name, dayOf(b.time), RESULT(b)].filter(Boolean).join(" · ") })),
    sides, course: sides.map((s) => [1, ...rounds.map((r) => r.hpShare[s.key])]),
  };
}

/** Strength after every round: the player's side and the other. */
function courseHtml(r) {
  if (r.rounds < 2) return ""; // one round is no course
  const { width, height, left, right, top, bottom } = CHART;
  const x = (i) => left + (i / r.rounds) * (width - left - right), y = (v) => top + (1 - v) * (height - top - bottom);
  const line = (vs) => vs.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const step = Math.max(1, Math.ceil(r.rounds / 8));
  const ticks = Array.from({ length: Math.floor(r.rounds / step) + 1 }, (_, i) => i * step);
  const cls = ["is-me", "is-first"];
  const text = r.sides.map((s, i) => `${s.names} ${percent(r.course[i].at(-1))}`).join(", ");
  return `<section class="chart"><h3>Strength <span class="muted">round by round</span></h3>
<div class="chart-keys">${r.sides.map((s, i) => `<span class="chart-key ${cls[i]}"><i></i>${esc(s.names)} ${percent(r.course[i].at(-1))}</span>`).join("")}</div>
<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Strength after ${r.rounds} rounds: ${esc(text)}">
<g class="chart-grid">${[0, 0.5, 1].map((v) => `<line x1="${left}" x2="${width - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 5}" y="${y(v) + 4}" text-anchor="end">${percent(v)}</text>`).join("")}
${ticks.map((i) => `<text x="${x(i).toFixed(1)}" y="${height - 5}" text-anchor="middle">${i}</text>`).join("")}</g>
<g class="chart-lines">${[1, 0].map((i) => `<path class="${cls[i]}" d="${line(r.course[i])}"/>`).join("")}</g></svg></section>`;
}

const sideHtml = (s, kind) => `<section class="report-side${s.outcome === "won" ? " has-won" : ""}" data-side="${s.key}">
<h3>${s.colors.map((c) => realmShield(c)).join("")}${esc(s.names)}</h3>
<p class="muted">${s.role} · <strong>${s.outcome}</strong></p>
<p>${fmtSupply(s.left)} of ${plural(Number(fmtSupply(s.start)), kind.one, kind.many)} left</p>
${unitCardsHtml(s.cards, kind.tip, kind.title)}</section>`;

/** @param {NonNullable<ReturnType<typeof battleReport>>} r @param {boolean} [sea] */
export function battleReportHtml(r, sea = false) {
  const kind = sea ? { tip: "ship", one: "ship", many: "ships", title: "Ships" } : { tip: "unit", one: "company", many: "companies", title: "Companies" };
  return `${windowHead({ titleId: "report-title", title: r.title, closeLabel: "Close the report" })}
${sceneHtml(r.scene)}
<p class="muted">${[formatGameTime(r.time), plural(r.rounds, "round", "rounds"), ...r.ground].map(esc).join(" · ")}</p>
<div class="report-sides">${r.sides.map((s) => sideHtml(s, kind)).join("")}</div>
${r.fates.length ? `<section><h3>Commanders</h3><ul class="plain">${r.fates.map((f) => `<li>${icon("crown")} ${esc(f)}</li>`).join("")}</ul></section>` : ""}
${courseHtml(r)}
${r.others.length ? `<section><h3>Also fought here</h3><div class="btn-row">${r.others.map((b) => `<button type="button" class="btn btn-secondary" data-battle="${esc(b.id)}">${icon("swords")} ${esc(b.text)}</button>`).join("")}</div></section>` : ""}
${r.place ? `<div class="btn-row"><button type="button" class="btn btn-secondary" data-show="${esc(r.place)}">${icon("flag")} Show on the map</button></div>` : ""}`;
}

const RESULT = (b) => (b.won === null ? "" : b.won ? "won" : "lost");
const dayOf = (time) => formatGameTime(time).split(" · ")[0];

/** All named battles where this one was fought, the latest first. */
function battlesThere(id, { world, state, realmId }) {
  const { battles } = annals({ world, state }, realmId), b = battles.find((x) => x.id === id);
  return b ? battles.filter((x) => placeOf(x) === placeOf(b)).reverse() : [];
}

/** The tooltip of a battlefield on the map. @param {{world: any, state: any}} ctx */
export function battlefieldTipHtml(id, ctx) {
  const list = battlesThere(id, { ...ctx, realmId: undefined });
  if (!list.length) return "";
  return `${list.map((b) => `<strong>${esc(b.name)}</strong> <span class="muted">${[dayOf(b.time), RESULT(b)].filter(Boolean).join(", ")}</span>`).join("<br>")}<p class="tip-note">Click: the report</p>`;
}

/**
 * The window over the map.
 * @param {{el: HTMLElement, ctx: () => {world: any, rules: any, state: any, realmId: string}, onShow: (place: string) => void}} o
 */
export function mountBattleReport({ el, ctx, onShow }) {
  let back = null; // what had the focus before
  const close = () => {
    if (el.hidden) return;
    el.hidden = true;
    if (back instanceof HTMLElement && back.isConnected) back.focus();
  };
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (b?.hasAttribute("data-close")) close();
    else if (b?.dataset.battle) open(b.dataset.battle);
    else if (b?.dataset.show) { close(); onShow(b.dataset.show); }
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.hidden) { e.stopImmediatePropagation(); close(); }
  }, { capture: true });
  /** @param {string} id  the battle's event */
  function open(id) {
      const c = ctx(), r = battleReport(id, c);
      if (!r) return;
      if (el.hidden) back = document.activeElement;
      patchHtml(el, battleReportHtml(r, c.state.events.find((e) => e.id === id).type === "SeaBattleResolved"));
      el.hidden = false;
      el.focus();
      el.scrollTop = 0;
  }
  return { close, open };
}
