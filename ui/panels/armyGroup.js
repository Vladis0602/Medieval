// The army bar while several armies are selected (D-170): who they are, and the orders they can take
// together: Move, Halt and Merge. Pure: groupInfo() gathers the facts, groupBarHtml() words them.
// The engine knows no groups: every army gets an order of its own, and may be refused on its own.
// To arrive together (D-171) the slowest leaves at once and the others get its arrival in their orders.

import { packHorsesPerDay } from "../../engine/index.js";
import { packHint } from "./packs.js";
import { canonPoint, hasRoom, joined, pointSide } from "../../engine/index.js";
import { MS_PER_HOUR } from "../../engine/time.js";
import { battleOf } from "../../engine/battles.js";
import { formatGameTime, plural } from "../format.js";
import { esc, NO_COLOR, hexColor } from "../html.js";
import { ADD_PROMPT, aimLineHtml, messagesHtml } from "../parts/aimBar.js";
import { icon, shieldIcon } from "../parts/icons.js";
import { armyName } from "../annals.js";
import { companies } from "../map/armies.js";
import { armyStatus, marchGoal } from "./army.js";
import { cachedForecast, forecastHtml, forecastInfo } from "./forecast.js";
import { wayInfo } from "./crossing.js";
import { arrivalText, roughHours, routePreviewInfo, routeStopsHtml, strengthPct } from "./routePreview.js";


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
 * @param {any} rules  an army that would make it too large stays by itself, or takes in others (D-269)
 * @returns {{into: string, from: string[]}[]}
 */
export function mergePlan(ids, state, rules) {
  const places = new Map();
  for (const id of ids) {
    const at = state.armies[id] && placeOf(state.armies[id], state);
    if (at) places.set(at, [...(places.get(at) ?? []), id]);
  }
  const rank = (id) => (state.armies[id].commanderId ? 1000 : 0) + companies(state.armies[id]);
  return [...places.values()].flatMap((g) => {
    /** @type {{into: string, from: string[], all: any}[]} */
    const hosts = [];
    for (const id of [...g].sort((x, y) => rank(y) - rank(x) || (x < y ? -1 : 1))) {
      const army = state.armies[id], host = hosts.find((h) => hasRoom(rules, h.all, army));
      if (host) { host.from.push(id); host.all = joined(host.all, army); } else hosts.push({ into: id, from: [], all: army });
    }
    return hosts.filter((h) => h.from.length).map(({ into, from }) => ({ into, from }));
  });
}

/**
 * @param {string[]} ids
 * @param {import("../selection.js").Target|null} target
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @param {{together?: boolean}} [o]
 */
export function groupInfo(ids, target, ctx, { together = false } = {}) {
  const { state, world, engine } = ctx;
  const armies = ids.map((id) => state.armies[id]).filter(Boolean).map((a) => {
    const { text, etaAt, fighting } = armyStatus(a, ctx);
    return { id: a.id, name: armyName(a, ctx), companies: companies(a), status: text.replace(/^Marching to /, "To "), etaAt: a.wait ? null : etaAt, fighting, moving: Boolean(a.move || a.wait || state.embarks?.[a.id]), forced: Boolean(a.forced), pack: Boolean(a.pack), horses: packHorsesPerDay(engine.rules, a.units) };
  }).sort((a, b) => b.companies - a.companies);
  const color = world.realms[state.players[ctx.playerId].realmId]?.color;
  const free = armies.filter((a) => !a.fighting);
  return {
    forced: free.length > 0 && free.every((a) => a.forced), pack: free.length > 0 && free.every((a) => a.pack), horses: free.reduce((s, a) => s + a.horses, 0), packRules: engine.rules.terrain.packHorses, armies, color: hexColor(color, NO_COLOR),
    companies: armies.reduce((s, a) => s + a.companies, 0), merges: mergePlan(ids, state, engine.rules), aimed: Boolean(target), march: target ? groupMarch(ids, target, ctx, { together }) : null,
  };
}

/**
 * A march of several armies to one target.
 * @param {{together?: boolean}} [o]  they wait for the slowest; armies already on their way there count too
 * @returns {{name: string, together: boolean, going: {id: string, name: string, preview: any, onWay: boolean}[], refused: {id: string, name: string, preview: any, why: string}[], first: number, last: number, forecast: any}|null}
 *   null: they are all there or on their way; first and last arrival in hours from now, as if all left at once
 */
export function groupMarch(ids, target, ctx, { together = false } = {}) {
  const all = ids.map((id) => {
    const fresh = wayInfo(id, target, ctx);
    return { id, name: armyName({ id }, ctx), onWay: !fresh, preview: fresh ?? (together ? routePreviewInfo(id, { ...target, via: ctx.state.armies[id]?.move ? marchGoal(ctx.state.armies[id]).via : undefined }, ctx, { again: true }) : null) };
  }).filter((a) => a.preview);
  const spread = (list) => Math.max(...list.map((a) => a.preview.hours)) - Math.min(...list.map((a) => a.preview.hours));
  if (!all.length || (all.every((a) => a.onWay) && spread(all) < SAME_HOURS)) return null;
  const going = all.filter((a) => !a.preview.blocked).sort((a, b) => a.preview.hours - b.preview.hours);
  const ships = going.filter((a) => a.preview.sea);
  if (ships.length) together = false; // nobody waits for those who go by ship
  return {
    ships: ships.length, via: target.via ?? null, ask: going.some((a) => a.preview.ask), cost: ships.reduce((s, a) => s + a.preview.cost, 0), hunted: ships.some((a) => a.preview.danger.foes.length),
    name: all[0].preview.provinceName, together: together && going.length > 1, going, refused: all.filter((a) => a.preview.blocked).map((a) => ({ ...a, why: a.preview.blocked })),
    first: going[0]?.preview.hours ?? 0, last: going.at(-1)?.preview.hours ?? 0, eta: going.at(-1)?.preview.eta ?? 0,
    forecast: together && going.length > 1 ? forecastTogether(going, target, ctx) : null,
  };
}

/** The battle with all of them there at once, or null when nobody waits for them. */
function forecastTogether(going, target, { world, engine, state }) {
  if (!going.some((a) => a.preview.forecast)) return null;
  const bar = going.find((a) => a.preview.barred)?.preview.barred.point;
  const place = bar ? { province: pointSide(bar), road: bar } : target.road ? { province: pointSide(target.road), road: target.road } : { province: target.province, road: null };
  const ids = going.map((a) => a.id).sort();
  return forecastInfo(cachedForecast(engine.rules, world, state, ids[0], place, ids), { world, state, rules: engine.rules, raiding: ids.every((id) => state.armies[id].raiding) });
}

/**
 * The orders of a march, for createOrders().together: the slowest first when they arrive together.
 * @param {NonNullable<ReturnType<typeof groupMarch>>} m
 * @param {any} payload  the target, as an order says it
 * @param {number} now
 * @returns {{type: string, payload: any, etaAt: number|null}[]}  etaAt: on its way already, so no order: when it arrives
 */
export function groupOrders(m, payload, now) {
  const order = (a) => ({ type: a.preview.type, payload: { armyId: a.id, ...(a.preview.type === "RedirectVoyage" ? { provinceId: payload.provinceId } : payload) }, etaAt: a.onWay && !a.why ? Math.ceil(now + a.preview.hours * MS_PER_HOUR) : null });
  return [...(m.together ? [...m.going].reverse() : m.going), ...m.refused].map(order);
}

/** Arrivals this close (hours) are the same. */
const SAME_HOURS = 1 / 60;

const armiesText = (n) => plural(n, "army", "armies");
/** An army ahead of the others by this many hours fights without them for a while. */
const APART_HOURS = 1;

/** What a forced march costs those who hurry (D-177), as a line, or "". */
function forcedHtml(m) {
  const most = Math.max(0, ...m.going.map((a) => a.preview.forcedPct ?? 0));
  return most > 0 ? `<br><span class="warn">${icon("warning")} Forced march: costs ${m.going.length > 1 ? "each army up to" : ""} ${strengthPct(most)} of its strength</span>`.replace("  ", " ") : "";
}

/** When they arrive, who can't go, and that the first may have to fight alone. */
function marchHtml(m) {
  const stay = m.refused.map((r) => `<br><span class="blocked">${esc(r.name)} stays: ${esc(r.why)}</span>`).join("");
  if (m.together) {
    const waits = m.last - m.first;
    return `${arrivalText(m.last, m.eta)}, all together${waits >= APART_HOURS ? `<br><span class="muted">${esc(m.going.at(-1).name)} is the slowest. The others wait where they are, up to ${roughHours(waits)}</span>` : ""}${forcedHtml(m)}${stay}${
      m.forecast ? `<br><span class="muted">All of them:</span>${forecastHtml(m.forecast)}` : ""}`;
  }
  const through = m.ask ? `<br><span class="warn">${icon("warning")} ${esc(m.going.find((a) => a.preview.ask).preview.warnings[0])}</span>` : "";
  const apart = m.last - m.first >= APART_HOURS;
  const enemy = m.going.find((a) => a.preview.forecast);
  const sea = m.ships ? `<br>${icon("ship")} ${m.ships === m.going.length ? "By ship" : `${armiesText(m.ships)} by ship`}: ${m.cost} gold${m.hunted ? `<br><span class="warn">${icon("warning")} Hostile fleets on the way would sink part of them and turn them back</span>` : ""}` : "";
  const when = !m.going.length ? "" : apart ? `The first arrives in ${roughHours(m.first)}, the last in ${roughHours(m.last)}` : arrivalText(m.last, m.eta);
  return `${when}${sea}${through}${apart && enemy ? `<br><span class="warn">${icon("warning")} They don't arrive together: the first may have to fight alone</span>` : ""}${forcedHtml(m)}${
    stay}${
    enemy ? `<br><span class="muted">${esc(enemy.name)} alone:</span>${forecastHtml(enemy.preview.forecast)}` : ""}`;
}

/** Tooltip block over a province while several armies are selected (PC). */
export function groupTooltipHtml(m) {
  if (!m.going.length) return `<div class="route-tip blocked">Can't march to ${esc(m.name)}: ${esc(m.refused[0].why)}</div>`;
  return `<div class="route-tip"><strong class="route-verb">Right-click: ${armiesText(m.going.length)} to ${esc(m.name)}</strong><br>${marchHtml(m)}</div>`;
}

const cancelBtn = `<button type="button" class="btn btn-secondary" data-army-cancel>Cancel</button>`;

/** The confirm card of a march, or why there is nothing to confirm. */
function moveCard(g, adding) {
  const m = g.march;
  if (!m) return { body: `<h3>They are already there or on their way</h3>`, foot: cancelBtn };
  return {
    body: `<h3>March to ${esc(m.name)}</h3>${routeStopsHtml(m.via, adding)}<div class="army-route">${marchHtml(m)}</div>`,
    foot: `${cancelBtn}<button type="button" class="btn" data-group-move${m.going.length ? "" : " disabled"}>${icon("move")} Move ${armiesText(m.going.length)}</button>`,
  };
}

const PROMPT = { pc: "Click a province or a road", touch: "Tap a province or a road" };

/** What stops a command for all of them, or "". */
export function groupBlocked(id, g) {
  if (id === "halt") return g.armies.some((a) => a.moving) ? "" : "None of them is marching";
  if (id === "force" || id === "pack") return g.armies.some((a) => !a.fighting) ? "" : "They are all fighting";
  if (id === "merge") return g.merges.length ? "" : "No two of them stand in the same place and fit into one army";
  return id === "move" ? "" : "Pick one army for this";
}

/**
 * @param {ReturnType<typeof groupInfo>} g
 * @param {{mode?: string|null, notice?: string, done?: string, undo?: boolean, input?: "pc"|"touch", together?: boolean}} [view]
 */
export function groupBarHtml(g, { mode = null, notice = "", done = "", undo = false, input = "pc", together = false, adding = false } = {}) {
  const aiming = mode === "move";
  const card = aiming && g.aimed ? moveCard(g, adding) : null;
  const head = `<header class="army-head"><span class="army-shield" style="--realm:${esc(g.color)}">${shieldIcon(g.color)}</span>
<div class="army-title"><h2 id="army-title">${armiesText(g.armies.length)} <span class="muted">${plural(g.companies, "company", "companies")}</span></h2>
<p class="muted">${input === "pc" ? "Shift + click adds or removes one" : "Every order goes to all of them"}</p></div>
<button type="button" class="btn btn-secondary btn-icon" data-deselect-army aria-label="Deselect all" data-hint="Deselect (Esc)">${icon("close")}</button></header>`;
  const wait = `<button type="button" class="switch group-together" data-group-together aria-pressed="${together}" data-hint="The faster armies wait where they are and leave later, so that all arrive at once.">Arrive together</button>
<button type="button" class="switch group-together" data-command="force" aria-pressed="${g.forced}" data-hint="Hurry through your own and your allies' land, until the march ends. It costs strength (Q).">Forced march</button>
<button type="button" class="switch group-together" data-command="pack" aria-pressed="${g.pack}" data-hint="${esc(packHint(g.packRules))}"><span>Pack horses <span class="muted">${plural(Math.ceil(g.horses), "horse", "horses")} a day</span></span></button>`;
  const messages = messagesHtml({ notice, done, undo });
  if (card) return `${head}<div class="army-body army-card">${card.body}</div>${wait}${messages}<div class="army-foot">${card.foot}</div>`;
  const rows = g.armies.map((a) => `<li><button type="button" class="group-army" data-pick-army="${esc(a.id)}" data-hint="Select only this army"><strong>${esc(a.name)} · ${a.companies}</strong>
<span class="${a.fighting ? "fight" : "muted"}">${esc(a.status)}${a.etaAt === null ? "" : ` · ${esc(formatGameTime(a.etaAt))}`}</span></button>
<button type="button" class="btn btn-secondary btn-icon" data-drop-army="${esc(a.id)}" aria-label="Take ${esc(a.name)} out of the selection">${icon("close")}</button></li>`).join("");
  const cmd = (id, name, key, hint) => {
    const why = groupBlocked(id, g);
    return `<button type="button" class="btn btn-secondary command" data-command="${id}"${why ? ` aria-disabled="true"` : ""} data-hint="${esc(why || `${hint}${key ? ` (${key})` : ""}`)}">${icon(id)}<span>${name}</span></button>`;
  };
  if (aiming) return `${aimLineHtml({ name: armiesText(g.armies.length), prompt: adding ? ADD_PROMPT[input] : PROMPT[input], adding })}${wait}${messages}`;
  const below = `<div class="army-commands is-group" role="group" aria-label="Commands">${cmd("move", "Move", "M", "Pick a province or a point on a road for all of them. Right-click on the map does the same at once.")}${
      cmd("halt", "Halt", "H", "All of them stop marching.")}${cmd("merge", "Merge", "", "Those standing in the same place become one army.")}</div>`;
  return `${head}<div class="army-body"><ul class="plain group-list" aria-label="Selected armies">${rows}</ul></div>${wait}${messages}${below}`;
}
