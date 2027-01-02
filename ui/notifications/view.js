// Notifications on screen (M5, GDD §23 X7, D-100): short cards over the map for the news that
// matters, a log behind the bell button with an unread count, and single-player auto-pause.
// The HTML builders and the store are pure (tested in Node); mountNotifications wires the DOM.

import { infoHtml } from "../parts/info.js";
import { icon, realmShield } from "../parts/icons.js";
import { seasonHtml } from "../parts/seasonPictures.js";
import { windowHead } from "../parts/window.js";
import { patchHtml } from "../dom/patch.js";
import { esc } from "../html.js";
import { formatGameTime } from "../format.js";
import { collectNotices } from "./rules.js";
import { safeStorage } from "../browserStorage.js";

/** Cards on screen at once, how long each stays (real time) and how many entries the log keeps. */
const MAX_TOASTS = 3;
const TOAST_MS = 6000;
export const LOG_SIZE = 100;
/** localStorage key of the auto-pause switch (a UI preference, not game state). */
const AUTO_PAUSE_KEY = "medieval.autoPause";

const RANK = { urgent: 0, news: 1, info: 2 };

/**
 * Which new notices get a card: at most `max`, urgent before news before routine, newest first
 * within a level, quiet ones never (at x5000 many arrive in one frame; the log still keeps all of them).
 * @param {import("./rules.js").Notice[]} batch
 * @param {number} [max]
 */
export function pickToasts(batch, max = MAX_TOASTS) {
  return batch.filter((n) => !n.quiet).map((n, i) => ({ n, i }))
    .sort((a, b) => RANK[a.n.level] - RANK[b.n.level] || b.i - a.i)
    .slice(0, max).map(({ n }) => n);
}

/**
 * The log: newest first, at most `size` entries, and the unread count.
 * @param {{items: import("./rules.js").Notice[], unread: number}} store
 * @param {import("./rules.js").Notice[]} batch  in event order
 * @param {number} [size]
 */
export function addToLog(store, batch, size = LOG_SIZE) {
  if (!batch.length) return store;
  const items = [...batch].reverse().concat(store.items).slice(0, size);
  return { items, unread: Math.min(items.length, store.unread + batch.length) };
}

/** Where a notice leads: the report of a battle, a page of the realm, or a province. */
const leads = (n) => (n.report ? ` data-report="${esc(n.report)}"` : n.go ? ` data-go="${esc(n.go)}"` : n.provinceId ? ` data-province="${esc(n.provinceId)}"` : "");

/** What a notice shows first: a season, the arms of the other realm with the icon in their corner, or the icon. */
export const noticeSign = (n) => (n.season ? seasonHtml(n.season) : `<span class="notice-icon${n.realm ? " has-arms" : ""}">${n.realm ? realmShield(n.realm.color) : ""}${icon(n.icon)}</span>`);

/** @param {string} time  when it happened, as it should read */
const body = (n, time = formatGameTime(n.time)) => noticeSign(n)
  + `<span class="notice-body"><strong>${esc(n.title)}</strong> <span class="notice-text">${esc(n.text)}</span>${n.report ? ` <span class="notice-more">Battle report</span>` : ""}`
  + `<span class="notice-time muted">${esc(time)}</span></span>`;

/**
 * One card. A card with a province opens it on click or tap; the × only dismisses.
 * @param {import("./rules.js").Notice} n
 * @param {{paused?: boolean}} [opts]  paused: this card stopped the clock
 */
export function toastHtml(n, { paused = false } = {}) {
  const open = leads(n);
  const note = paused ? `<span class="notice-paused">Game paused</span>` : "";
  return `<div class="toast ${n.level}" data-notice="${esc(n.id)}" role="${n.level === "urgent" ? "alert" : "status"}">`
    + `<button type="button" class="toast-open"${open}${open ? "" : " disabled"}>${body(n)}${note}</button>`
    + `<button type="button" class="toast-close" data-dismiss="${esc(n.id)}" aria-label="Dismiss">${icon("close")}</button></div>`;
}

/**
 * The log panel. Entries newer than `unread` are marked.
 * @param {{items: import("./rules.js").Notice[], unread: number}} store
 * @param {{autoPause: boolean}} opts
 */
export function logHtml(store, { autoPause }) {
  let day = ""; // a heading for each day, so that a line needs only the hour
  const rows = store.items.map((n, i) => {
    const [on, hour = ""] = formatGameTime(n.time).split(" · ");
    const head = on === day ? "" : `<li class="notice-day">${esc(on)}</li>`;
    day = on;
    const cls = `notice ${n.level}${i < store.unread ? " unread" : ""}`;
    const inner = body(n, hour);
    return `${head}<li class="${cls}">${leads(n)
      ? `<button type="button" class="notice-open"${leads(n)}>${inner}</button>`
      : `<div class="notice-open">${inner}</div>`}</li>`;
  }).join("");
  return windowHead({ titleId: "notice-log-title", title: "News", closeLabel: "Close the news" })
    + `<div class="log-top"><button type="button" class="btn btn-secondary log-chronicle" data-chronicle>${icon("book")} Read it day by day</button>`
    + `<span class="muted">Auto-pause ${autoPause ? "on" : "off"}${infoHtml(`${autoPause ? "The game stops when your land or armies are attacked." : "The game keeps running when you are attacked."} Change it in the menu. The list holds the last ${LOG_SIZE} messages.`)}</span></div>`
    + (rows ? `<ul class="plain notice-list">${rows}</ul>` : `<p class="muted">Nothing has happened yet.</p>`);
}

/** The News button's count and accessible name. */
export function bellLabel(unread) {
  return { text: unread ? (unread > 99 ? "99+" : String(unread)) : "", label: unread ? `News, ${unread} unread` : "News" };
}

/**
 * Wire it all up.
 * @param {object} o
 * @param {HTMLElement} o.mapEl      the map area: the cards float over it
 * @param {HTMLElement} o.logEl      the log panel (hidden)
 * @param {HTMLButtonElement[]} o.bells   the News buttons (top bar, and the phone's tabs)
 * @param {HTMLButtonElement} o.pauseBtn  the auto-pause switch
 * @param {{world: any, rules: any, realmId: string}} o.ctx
 * @param {{getState: () => any, pause: () => void, isPaused: () => boolean}} o.host
 * @param {(provinceId: string) => void} o.onOpen  show a province (select + centre)
 * @param {(page: string) => void} [o.onGo]  open a page of the realm ("diplomacy")
 * @param {(eventId: string) => void} [o.onReport]  open the report of a battle
 * @param {() => void} [o.onChronicle]  open the chronicle
 * @param {(ids: string[]) => void} [o.onSounds]  what the new notices sound like
 * @param {boolean} [o.loaded]  a saved game goes on: its past fills the log, already read
 * @param {Storage|null} [o.storage]
 */
export function mountNotifications({ mapEl, logEl, bells, pauseBtn, ctx, host, onOpen, onGo = () => {}, onReport = () => {}, onChronicle = () => {}, onOpenLog = () => {}, onSounds = () => {}, loaded = false, storage = safeStorage() }) {
  let cursor = (host.getState().events ?? []).length; // don't replay what happened before the page opened
  let store = { ...(loaded ? addToLog({ items: [], unread: 0 }, collectNotices(host.getState(), 0, ctx).notices) : { items: [] }), unread: 0 };
  let autoPause = storage?.getItem(AUTO_PAUSE_KEY) !== "0";
  const box = document.createElement("div");
  box.className = "toasts";
  box.setAttribute("aria-live", "polite");
  mapEl.appendChild(box);
  const timers = new Map();

  const dismiss = (id) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
    box.querySelector(`[data-notice="${CSS.escape(id)}"]`)?.remove();
  };
  const showToast = (n, paused) => {
    box.insertAdjacentHTML("afterbegin", toastHtml(n, { paused }));
    timers.set(n.id, setTimeout(() => dismiss(n.id), TOAST_MS));
    while (box.children.length > MAX_TOASTS) dismiss(/** @type {HTMLElement} */ (box.lastElementChild).dataset.notice);
  };
  const syncBell = () => {
    const { text, label } = bellLabel(store.unread);
    for (const b of bells) {
      b.querySelector(".bell-count").textContent = text;
      b.setAttribute("aria-label", label);
      b.setAttribute("aria-expanded", String(!logEl.hidden));
      b.classList.toggle("has-unread", store.unread > 0);
    }
  };
  const renderLog = () => { if (!logEl.hidden) patchHtml(logEl, logHtml(store, { autoPause })); };
  const syncPause = () => {
    pauseBtn.setAttribute("aria-pressed", String(autoPause));
    pauseBtn.dataset.hint = `Auto-pause ${autoPause ? "on" : "off"}: stop the game when your land or armies are attacked`;
  };
  const toggleLog = (show = logEl.hidden) => {
    if (show) onOpenLog();
    logEl.hidden = !show;
    if (show) { renderLog(); store = { ...store, unread: 0 }; } else logEl.innerHTML = "";
    syncBell();
  };

  box.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    const card = /** @type {HTMLElement} */ (b.closest(".toast"));
    if (b.dataset.dismiss) { dismiss(b.dataset.dismiss); return; }
    if (b.dataset.province || b.dataset.go || b.dataset.report) {
      if (b.dataset.report) onReport(b.dataset.report); else if (b.dataset.go) onGo(b.dataset.go); else onOpen(b.dataset.province);
      if (card) dismiss(card.dataset.notice);
    }
  });
  logEl.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) toggleLog(false);
    else if (b.hasAttribute("data-chronicle")) onChronicle();
    else if (b.dataset.report) onReport(b.dataset.report);
    else if (b.dataset.go) onGo(b.dataset.go);
    else if (b.dataset.province) {
      onOpen(b.dataset.province);
      if (document.body.dataset.layout === "mobile") toggleLog(false); // the province sheet takes the room
    }
  });
  bells[0].addEventListener("click", () => toggleLog()); // the phone's tab goes through ui/mobile/tabBar.js
  pauseBtn.addEventListener("click", () => {
    autoPause = !autoPause;
    storage?.setItem(AUTO_PAUSE_KEY, autoPause ? "1" : "0");
    syncPause();
    renderLog();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !logEl.hidden) { e.stopImmediatePropagation(); toggleLog(false); }
  }, { capture: true });
  syncBell();
  syncPause();

  return {
    /** Leave out what the log holds now: the debug full map shows more, or fewer, events. */
    skip() { cursor = host.getState().events.length; },
    /** Read the events added since the last call; cheap when there are none. */
    refresh() {
      const out = collectNotices(host.getState(), cursor, ctx);
      cursor = out.cursor;
      if (!out.notices.length) return;
      let paused = false;
      if (autoPause && !host.isPaused() && out.notices.some((n) => n.pause)) { host.pause(); paused = true; }
      onSounds(out.notices.flatMap((n) => n.sound ?? []));
      const shown = pickToasts(out.notices);
      const pausedBy = paused ? shown.find((n) => n.pause) : null;
      for (const n of [...shown].reverse()) showToast(n, n === pausedBy);
      store = addToLog(store, out.notices);
      if (!logEl.hidden) { renderLog(); store = { ...store, unread: 0 }; }
      syncBell();
    },
    /** A short answer to something the player did, on the map only: it is no news. @param {string} title @param {string} [sign] */
    say(title, sign = "halt") { dismiss("said"); showToast({ id: "said", icon: sign, level: "info", title, text: "", time: host.getState().time, provinceId: null }, false); },
    /** The newest entries of the log. */
    isLogOpen: () => !logEl.hidden,
    toggleLog,
  };
}
