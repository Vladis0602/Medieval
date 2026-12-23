// The army bar while several armies are selected (D-170): who they are, and the orders they can take
// together: Move, Halt and Merge. Pure: groupInfo() gathers the facts, groupBarHtml() words them.
// The engine knows no groups: every army gets an order of its own, and may be refused on its own.

import { canonPoint } from "../../engine/index.js";
import { battleOf } from "../../engine/battles.js";
import { formatGameTime } from "../format.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { armyName, companies } from "../map/armies.js";
import { armyStatus } from "./army.js";
import { forecastHtml } from "./forecast.js";
import { roughHours, routePreviewInfo } from "./routePreview.js";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Where an army stands, or null while it marches or fights. */
function placeOf(a, state) {
  if (a.move || battleOf(state, a.id)) return null;
  if (!a.road) return a.location;
  const p = canonPoint(a.road);
  return `${p.a}|${p.b}|${p.f.toFixed(6)}`;
}

/**
 * Which armies can join which: in every place with several of them, all join one, by preference the
 * largest with a commander.
 * @param {string[]} ids
 * @param {any} state
 * @returns {{into: string, from: string[]}[]}
 */
export function mergePlan(ids, state) {
  const places = new Map();
  for (const id of ids) {
    const at = state.armies[id] && placeOf(state.armies[id], state);
    if (at) places.set(at, [...(places.get(at) ?? []), id]);
  }
  const rank = (id) => (state.armies[id].commanderId ? 1000 : 0) + companies(state.armies[id]);
  return [...places.values()].filter((g) => g.length > 1).map((g) => {
    const [into, ...from] = [...g].sort((x, y) => rank(y) - rank(x) || (x < y ? -1 : 1));
    return { into, from };
  });
}

/**
 * @param {string[]} ids
 * @param {import("../selection.js").Target|null} target
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 */
export function groupInfo(ids, target, ctx) {
  const { state, world } = ctx;
  const armies = ids.map((id) => state.armies[id]).filter(Boolean).map((a) => {
    const { text, etaAt, fighting } = armyStatus(a, ctx);
    return { id: a.id, name: armyName(a), companies: companies(a), status: text.replace(/^Marching to /, "To "), etaAt, fighting, moving: Boolean(a.move) };
  }).sort((a, b) => b.companies - a.companies);
  const color = world.realms[state.players[ctx.playerId].realmId]?.color;
  return {
    armies, color: /^#[0-9a-fA-F]{6}$/.test(color ?? "") ? color : "#888888",
    companies: armies.reduce((s, a) => s + a.companies, 0), merges: mergePlan(ids, state), aimed: Boolean(target), march: target ? groupMarch(ids, target, ctx) : null,
  };
}

/**
 * A march of several armies to one target.
 * @returns {{name: string, going: {id: string, name: string, preview: any}[], refused: {id: string, name: string, preview: any, why: string}[], first: number, last: number}|null}
 *   null: they are all there or on their way; first and last arrival in hours from now
 */
export function groupMarch(ids, target, ctx) {
  const all = ids.map((id) => ({ id, name: armyName({ id }), preview: routePreviewInfo(id, target, ctx) })).filter((a) => a.preview);
  if (!all.length) return null;
  const going = all.filter((a) => !a.preview.blocked).sort((a, b) => a.preview.hours - b.preview.hours);
  return {
    name: all[0].preview.provinceName, going, refused: all.filter((a) => a.preview.blocked).map((a) => ({ ...a, why: a.preview.blocked })),
    first: going[0]?.preview.hours ?? 0, last: going.at(-1)?.preview.hours ?? 0,
  };
}

const armiesText = (n) => plural(n, "army", "armies");
/** An army ahead of the others by this many hours fights without them for a while. */
const APART_HOURS = 1;

/** When they arrive, who can't go, and that the first may have to fight alone. */
function marchHtml(m) {
  const apart = m.last - m.first >= APART_HOURS;
  const enemy = m.going.find((a) => a.preview.forecast);
  const when = !m.going.length ? "" : apart ? `The first arrives in ${roughHours(m.first)}, the last in ${roughHours(m.last)}` : `${m.going.length > 1 ? "They arrive" : "Arrives"} in ${roughHours(m.last)}`;
  return `${when}${apart && enemy ? `<br><span class="warn">${icon("warning")} They don't arrive together: the first may have to fight alone</span>` : ""}${
    m.refused.map((r) => `<br><span class="blocked">${esc(r.name)} stays: ${esc(r.why)}</span>`).join("")}${
    enemy ? `<br><span class="muted">${esc(enemy.name)} alone:</span>${forecastHtml(enemy.preview.forecast)}` : ""}`;
}

/** Tooltip block over a province while several armies are selected (PC). */
export function groupTooltipHtml(m) {
  if (!m.going.length) return `<div class="route-tip blocked">Can't march to ${esc(m.name)}: ${esc(m.refused[0].why)}</div>`;
  return `<div class="route-tip"><strong class="route-verb">Right-click: ${armiesText(m.going.length)} to ${esc(m.name)}</strong><br>${marchHtml(m)}</div>`;
}

const cancelBtn = `<button type="button" class="btn btn-secondary" data-army-cancel>Cancel</button>`;

/** The confirm card of a march, or why there is nothing to confirm. */
function moveCard(g) {
  const m = g.march;
  if (!m) return { body: `<h3>They are already there or on their way</h3>`, foot: cancelBtn };
  return {
    body: `<h3>March to ${esc(m.name)}</h3><div class="army-route">${marchHtml(m)}</div>`,
    foot: `${cancelBtn}<button type="button" class="btn" data-group-move${m.going.length ? "" : " disabled"}>${icon("move")} Move ${armiesText(m.going.length)}</button>`,
  };
}

const PROMPT = { pc: "Click where to march. Right-click marches at once.", touch: "Tap where to march." };

/** What stops a command for all of them, or "". */
export function groupBlocked(id, g) {
  if (id === "halt") return g.armies.some((a) => a.moving) ? "" : "None of them is marching";
  if (id === "merge") return g.merges.length ? "" : "No two of them stand in the same place";
  return id === "move" ? "" : "Pick one army for this";
}

/**
 * @param {ReturnType<typeof groupInfo>} g
 * @param {{mode?: string|null, notice?: string, done?: string, input?: "pc"|"touch"}} [view]
 */
export function groupBarHtml(g, { mode = null, notice = "", done = "", input = "pc" } = {}) {
  const aiming = mode === "move";
  const card = aiming && g.aimed ? moveCard(g) : null;
  const head = `<header class="army-head"><span class="army-shield" style="--realm:${esc(g.color)}">${icon("shield")}</span>
<div class="army-title"><h2 id="army-title">${armiesText(g.armies.length)} <span class="muted">${plural(g.companies, "company", "companies")}</span></h2>
<p class="muted">${input === "pc" ? "Shift + click adds or removes one" : "Every order goes to all of them"}</p></div>
<button type="button" class="btn btn-secondary btn-icon" data-deselect-army aria-label="Deselect all" data-hint="Deselect (Esc)">${icon("close")}</button></header>`;
  const messages = `${notice ? `<p class="army-note blocked" role="alert">${esc(notice)}</p>` : ""}${done ? `<p class="army-note done" role="status">${esc(done)}</p>` : ""}`;
  if (card) return `${head}<div class="army-body army-card">${card.body}</div>${messages}<div class="army-foot">${card.foot}</div>`;
  const rows = g.armies.map((a) => `<li><button type="button" class="group-army" data-pick-army="${esc(a.id)}" data-hint="Select only this army"><strong>${esc(a.name)} · ${a.companies}</strong>
<span class="${a.fighting ? "fight" : "muted"}">${esc(a.status)}${a.etaAt === null ? "" : ` · ${esc(formatGameTime(a.etaAt))}`}</span></button>
<button type="button" class="btn btn-secondary btn-icon" data-drop-army="${esc(a.id)}" aria-label="Take ${esc(a.name)} out of the selection">${icon("close")}</button></li>`).join("");
  const cmd = (id, name, key, hint) => {
    const why = groupBlocked(id, g);
    return `<button type="button" class="btn btn-secondary command" data-command="${id}"${why ? ` aria-disabled="true"` : ""} data-hint="${esc(why || `${hint}${key ? ` (${key})` : ""}`)}">${icon(id)}<span>${name}</span></button>`;
  };
  const below = aiming ? `<div class="army-foot"><p class="army-prompt" role="status">${PROMPT[input]}</p>${cancelBtn}</div>`
    : `<div class="army-commands is-group" role="group" aria-label="Commands">${cmd("move", "Move", "M", "Pick a province for all of them. Right-click on the map does the same at once.")}${
      cmd("halt", "Halt", "H", "All of them stop marching.")}${cmd("merge", "Merge", "", "Those standing in the same place become one army.")}</div>`;
  return `${head}<div class="army-body"><ul class="plain group-list" aria-label="Selected armies">${rows}</ul></div>${messages}${below}`;
}
