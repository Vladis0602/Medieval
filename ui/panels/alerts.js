// Alerts (M5.5, U7, D-109): round icons for what the player can act on now. They go away when it is
// dealt with; what already happened is in the News. Pressing one goes through its cases in turn.
// alertsInfo() and alertsHtml() are pure.

import { buildersBusy } from "../../engine/index.js";
import { patchHtml } from "../dom/patch.js";
import { esc, label } from "../html.js";
import { icon } from "../parts/icons.js";
import { armyName } from "../annals.js";
import { armyStatus } from "./army.js";
import { realmEconomy } from "./resourceBar.js";
import { unrestInfo } from "./succession.js";
import { captivesInfo, captiveWaits } from "./captives.js";
import { buildInfo, isPoor } from "./build.js";
import { isHungry, lossesNow } from "./losses.js";
import { landingThreats } from "./crossing.js";
import { isIdle, threatTo } from "./outliner.js";
import { waitingInfo } from "./offers.js";

/** Provinces looked at per refresh for what could be built. */
const PER_TURN = 3;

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
 * @param {(pid: string) => boolean} [buildable]  whether something could be built in an own province
 * @returns {Alert[]}  most pressing first
 */
export function alertsInfo(ctx, buildable = (pid) => canBuild(pid, ctx)) {
  const { world, state, playerId } = ctx;
  if (state.result) return []; // nothing can be done any more
  const realmId = state.players[playerId].realmId;
  const mine = world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId);
  const place = (kind) => (pid) => ({ kind, id: pid, name: world.provinces[pid]?.name ?? pid });
  const choice = mine.filter((pid) => { const c = state.provinces[pid].captureChoice; return c && c.realm === realmId && c.until > state.time; });
  const idle = Object.values(state.armies).filter((a) => a.owner === realmId && isIdle(a, armyStatus(a, ctx), state));
  const hungry = Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field" && isHungry(lossesNow(a, ctx)));
  const waiting = waitingInfo(ctx);
  const cut = Object.values(state.trades).filter((t) => t.suspended !== null);
  const missing = mine.length && state.realms[realmId].upkeepUnpaid ? realmEconomy(world, ctx.engine.rules, state, realmId).filter((r) => r.upkeep > 0 && r.stock < 1) : [];
  return [
    { id: "attacked", glyph: "swords", urgent: true, title: "Your land is under attack", cases: mine.filter((pid) => threatTo(pid, realmId, state)).map(place("overview")) },
    { id: "landing", glyph: "anchor", urgent: true, title: "Hostile armies at sea off your coast", cases: landingThreats(ctx).map((t) => ({ kind: "look", id: t.zone, name: `${t.name} in the ${world.seas.zones[t.zone].name}` })) },
    { id: "calls", glyph: "bell", urgent: true, title: "Calls to arms: an ally waits for your answer", cases: waiting.calls.filter((c) => c.incoming).map((c) => ({ kind: "diplomacy", id: c.id, name: c.from })) },
    { id: "unpaid", glyph: "gold", urgent: true, title: "Upkeep unpaid: forts decay and recruiting stops", cases: missing.map((r) => ({ kind: "resources", id: r.id, name: label(r.id) })) },
    { id: "choice", glyph: "flag", urgent: true, title: "Captured: occupy, pillage or raze", cases: choice.map(place("overview")) },
    { id: "revolt", glyph: "warning", urgent: true, title: "Provinces that may revolt: send an army into the city", cases: unrestInfo(ctx).map((r) => place("overview")(r.id)) },
    { id: "captives", glyph: "crown", urgent: false, title: "Captives: a ransom to pay or a decision to make", cases: captivesInfo(ctx).filter(captiveWaits).map((c) => ({ kind: "captives", id: c.id, name: c.name })) },
    { id: "offers", glyph: "hand", urgent: false, title: "Offers waiting for your answer", cases: waiting.offers.filter((o) => o.incoming).map((o) => ({ kind: "diplomacy", id: o.id, name: o.name })) },
    { id: "cut", glyph: "scales", urgent: false, title: "Trade contracts suspended: no open route", cases: cut.map((t) => ({ kind: "trade", id: t.id, name: world.realms[t.from === realmId ? t.to : t.from]?.name ?? "" })) },
    { id: "hungry", glyph: "granary", urgent: false, title: "Armies short of supplies: they lose strength", cases: hungry.map((a) => ({ kind: "army", id: a.id, name: armyName(a, ctx) })) },
    { id: "idle", glyph: "halt", urgent: false, title: "Idle armies", cases: idle.map((a) => ({ kind: "army", id: a.id, name: armyName(a, ctx) })) },
    { id: "build", glyph: "build", urgent: false, title: "Provinces where you could build", cases: mine.filter((pid) => !buildersBusy(world, state, pid) && buildable(pid)).map(place("build")) },
  ].filter((a) => a.cases.length);
}

/** Something worth it could be ordered here now. */
function canBuild(pid, ctx) {
  const b = buildInfo(pid, ctx);
  return Boolean(b?.options.some((o) => !o.blocked && !isPoor(o, b.poorInvestmentHours)));
}

/** @param {Alert[]} list @param {boolean} [advisor]  with the button that asks the advisor (D-258) */
export function alertsHtml(list, advisor = false) {
  return list.map((a) => {
    const n = a.cases.length;
    const names = a.cases.map((c) => c.name).filter(Boolean).join(", ");
    return `<button type="button" class="alert${a.urgent ? " urgent" : ""}" data-alert="${a.id}" data-tip="alert:${a.id}" aria-label="${esc(`${a.title}${names ? `: ${names}` : ""}`)}">${icon(a.glyph)}${n > 1 ? `<span class="alert-count">${n}</span>` : ""}</button>`;
  }).join("") + (advisor ? `<button type="button" class="alert ask" data-ask data-hint="What should I do now? (I)" aria-label="What should I do now?">${icon("advisor")}</button>` : "");
}

/** The tooltip of one alert. */
export function alertTipHtml(a) {
  if (!a) return "";
  const names = a.cases.map((c) => c.name).filter(Boolean);
  return `<strong>${esc(a.title)}</strong>${names.length ? `<br>${names.map(esc).join(", ")}` : ""}${a.cases.length > 1 ? `<br><span class="muted">Press again for the next one</span>` : ""}`;
}

/**
 * @param {HTMLElement} el
 * @param {{ctx: () => any, onGo: (kind: string, id: string) => void, onAsk?: () => void, canAsk?: () => boolean}} o
 */
export function mountAlerts(el, { ctx, onGo, onAsk = () => {}, canAsk = () => false }) {
  /** @type {Alert[]} */
  let list = [];
  let html = "";
  // Weighing every building of a province takes a while, so a big realm is gone through in turns.
  const buildable = new Map();
  let turn = 0;
  function lookAtSome(c) {
    const realm = c.state.players[c.playerId].realmId;
    const mine = c.world.provinceIds.filter((pid) => c.state.provinces[pid].owner === realm);
    for (let i = 0; i < Math.min(mine.length, PER_TURN); i++) {
      const pid = mine[turn++ % mine.length];
      buildable.set(pid, canBuild(pid, c));
    }
    for (const pid of mine) if (!buildable.has(pid)) buildable.set(pid, canBuild(pid, c)); // the first time
  }
  /** @type {Record<string, {id: string, at: number}>} */
  const last = {}; // per alert, the case last shown and its place in the list
  /** Go to the next case of an alert. @returns {boolean} false: there is none */
  function next(id) {
    const a = list.find((x) => x.id === id);
    if (!a) return false;
    const was = last[id];
    const found = was ? a.cases.findIndex((c) => c.id === was.id) : -1;
    const at = (found >= 0 ? found + 1 : was?.at ?? 0) % a.cases.length; // dealt with: the one that took its place
    last[id] = { id: a.cases[at].id, at };
    onGo(a.cases[at].kind, a.cases[at].id);
    return true;
  }
  el.addEventListener("click", (e) => {
    if (/** @type {HTMLElement} */ (e.target).closest("[data-ask]")) { onAsk(); return; }
    const b = /** @type {HTMLElement} */ (e.target).closest("button[data-alert]");
    if (b) next(/** @type {HTMLElement} */ (b).dataset.alert);
  });
  return {
    next,
    /** What needs the player now, as last looked at. */
    list: () => list,
    refresh() {
      const c = ctx();
      lookAtSome(c);
      list = alertsInfo(c, (pid) => buildable.get(pid));
      const h = alertsHtml(list, canAsk());
      if (h !== html) { patchHtml(el, h); html = h; }
    },
    tip: (id) => alertTipHtml(list.find((a) => a.id === id)),
  };
}
