// Alerts (M5.5, U7, D-109): round icons for what the player can act on now. They go away when it is
// dealt with; what already happened is in the News. Pressing one goes through its cases in turn.
// alertsInfo() and alertsHtml() are pure.

import { patchHtml } from "../dom/patch.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { armyName } from "../map/armies.js";
import { armyStatus } from "./army.js";
import { buildInfo, isPoor } from "./build.js";
import { isIdle, threatTo } from "./outliner.js";

/**
 * @typedef {object} Alert
 * @property {string} id
 * @property {string} glyph
 * @property {boolean} urgent
 * @property {string} title     what it is, for the tooltip and screen readers
 * @property {{kind: string, id: string, name: string}[]} cases   where to go, one press each
 */

/**
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @returns {Alert[]}  most pressing first
 */
export function alertsInfo(ctx) {
  const { world, state, playerId } = ctx;
  const realmId = state.players[playerId].realmId;
  const mine = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const place = (kind) => (pid) => ({ kind, id: pid, name: world.provinces[pid]?.name ?? pid });
  const choice = mine.filter((pid) => { const c = state.provinces[pid].captureChoice; return c && c.realm === realmId && c.until > state.time; });
  const idle = Object.values(state.armies).filter((a) => a.owner === realmId && isIdle(a, armyStatus(a, ctx), state));
  const starving = state.realms[realmId].upkeepUnpaid;
  return [
    { id: "attacked", glyph: "swords", urgent: true, title: "Your land is under attack", cases: mine.filter((pid) => threatTo(pid, realmId, state)).map(place("overview")) },
    { id: "unpaid", glyph: "gold", urgent: true, title: "Upkeep unpaid: forts decay and recruiting stops", cases: starving ? [{ kind: "resources", id: "gold", name: "" }] : [] },
    { id: "choice", glyph: "flag", urgent: true, title: "Captured: occupy, pillage or raze", cases: choice.map(place("overview")) },
    { id: "idle", glyph: "halt", urgent: false, title: "Idle armies", cases: idle.map((a) => ({ kind: "army", id: a.id, name: armyName(a) })) },
    { id: "build", glyph: "build", urgent: false, title: "Provinces where you could build", cases: mine.filter((pid) => canBuild(pid, ctx)).map(place("build")) },
  ].filter((a) => a.cases.length);
}

/** Nothing is being built here, and something worth it could be ordered now. */
function canBuild(pid, ctx) {
  if (ctx.state.provinces[pid].construction.length) return false;
  const b = buildInfo(pid, ctx);
  return Boolean(b?.options.some((o) => !o.blocked && !isPoor(o, b.poorInvestmentHours)));
}

/** @param {Alert[]} list */
export function alertsHtml(list) {
  return list.map((a) => {
    const n = a.cases.length;
    const names = a.cases.map((c) => c.name).filter(Boolean).join(", ");
    return `<button type="button" class="alert${a.urgent ? " urgent" : ""}" data-alert="${a.id}" data-tip="alert:${a.id}" aria-label="${esc(`${a.title}${names ? `: ${names}` : ""}`)}">${icon(a.glyph)}${n > 1 ? `<span class="alert-count">${n}</span>` : ""}</button>`;
  }).join("");
}

/** The tooltip of one alert. */
export function alertTipHtml(a) {
  if (!a) return "";
  const names = a.cases.map((c) => c.name).filter(Boolean);
  return `<strong>${esc(a.title)}</strong>${names.length ? `<br>${names.map(esc).join(", ")}` : ""}${a.cases.length > 1 ? `<br><span class="muted">Press again for the next one</span>` : ""}`;
}

/**
 * @param {HTMLElement} el
 * @param {{ctx: () => any, onGo: (kind: string, id: string) => void}} o
 */
export function mountAlerts(el, { ctx, onGo }) {
  /** @type {Alert[]} */
  let list = [];
  let html = "";
  const next = {}; // per alert, the case last shown
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button[data-alert]");
    const a = b && list.find((x) => x.id === /** @type {HTMLElement} */ (b).dataset.alert);
    if (!a) return;
    const at = (a.cases.findIndex((c) => c.id === next[a.id]) + 1) % a.cases.length;
    next[a.id] = a.cases[at].id;
    onGo(a.cases[at].kind, a.cases[at].id);
  });
  return {
    refresh() {
      list = alertsInfo(ctx());
      const h = alertsHtml(list);
      if (h !== html) { patchHtml(el, h); html = h; }
    },
    tip: (id) => alertTipHtml(list.find((a) => a.id === id)),
  };
}
