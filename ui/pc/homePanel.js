// The overview at the left of a PC screen while no window is open there (D-212): the pages of the realm
// with their keys, how the match stands, what needs the player, and the latest news. On a phone the
// bottom tabs do this. homeInfo() and homeHtml() are pure.

import { goFrom } from "../panels/outliner.js";
import { answersDue, waitingInfo } from "../panels/offers.js";
import { victoryInfo } from "../panels/victory.js";
import { nextSeason } from "../panels/season.js";
import { patchHtml } from "../dom/patch.js";
import { formatGameTime, shortRealmName } from "../format.js";
import { esc } from "../html.js";
import { icon, realmShield } from "../parts/icons.js";
import { seasonHtml } from "../parts/seasonPictures.js";
import { noticeSign } from "../notifications/view.js";
import { seasonAt } from "../../engine/index.js";

/** Sides shown in the race, the player's always among them. */
const RACE_ROWS = 4;
/** Narrower than this, it starts folded. */
const OPEN_PX = 1200;
const KEY = "medieval.home";
const EVERY_MS = 500;

/** The buttons: what they open, and the hotkey that does the same. */
export const HOME_NAV = [
  { id: "court", name: "Court", icon: "crown", key: "C" },
  { id: "diplomacy", name: "Diplomacy", icon: "hand", key: "F" },
  { id: "trade", name: "Trade", icon: "scales", key: "T" },
  { id: "build", name: "Build", icon: "build", key: "B" },
  { id: "recruit", name: "Recruit", icon: "swords", key: "R" },
  { id: "orders", name: "Orders", icon: "book", key: "" },
];

/** @param {{world: any, engine: any, state: any, playerId: string}} ctx */
export function homeInfo(ctx) {
  const { world, engine, state, playerId } = ctx;
  const { realmId } = state.players[playerId];
  const v = victoryInfo({ world, rules: engine.rules, state, realmId });
  const rows = v.sides.map((s, i) => ({ place: i + 1, name: [...s.realms].sort((a, b) => Number(b.id === realmId) - Number(a.id === realmId)).map((r) => shortRealmName(r.name)).join(", "), color: s.realms[0].color, vp: s.vp, mine: s.mine, goal: s.realms.length > 1 ? v.alliance.vp : v.solo.vp }));
  const first = rows.slice(0, RACE_ROWS);
  const mine = rows.find((r) => r.mine);
  return {
    day: Math.min(v.day, v.days), days: v.days, over: Boolean(v.result),
    race: mine && !first.includes(mine) ? [...first.slice(0, -1), mine] : first,
    season: nextSeason(engine.rules, world, state), seasonNow: seasonAt(engine.rules.terrain, state.time, world.scenario.startSeason),
    due: answersDue(waitingInfo(ctx)),
  };
}

const navHtml = (due) => `<nav class="home-nav" aria-label="Your realm">${HOME_NAV.map((n) =>
  `<button type="button" data-home="${n.id}" data-hint="${n.name}${n.key ? ` (${n.key})` : ""}">${icon(n.icon)}<span>${n.name}</span>${n.id === "diplomacy" && due ? `<span class="tab-count" aria-label="${due} waiting">${due}</span>` : ""}</button>`).join("")}</nav>`;

const raceRow = (r) => `<li${r.mine ? ` class="is-mine"` : ""}><span class="race-name">${realmShield(r.color)}<span class="race-who">${r.place}. ${esc(r.name)}${r.mine ? " (you)" : ""}</span><strong>${r.vp}</strong><span class="muted">of ${r.goal}</span></span>`
  + `<span class="meter build"><span style="width:${Math.min(100, (r.vp / r.goal) * 100).toFixed(0)}%"></span></span></li>`;

/**
 * @param {ReturnType<typeof homeInfo>} h
 * @param {{alerts: import("../panels/alerts.js").Alert[], news: import("../notifications/rules.js").Notice[], open: boolean, advisor?: boolean, goals?: string}} o  goals: the council's goals, ready made (../panels/goals.js)
 */
export function homeHtml(h, { alerts, news, open, advisor = false, goals = "" }) {
  const names = (a) => a.cases.map((c) => c.name).filter(Boolean).join(", ");
  const todo = alerts.map((a) => `<li><button type="button" class="out-row${a.urgent ? " danger" : ""}" data-alert="${a.id}" data-tip="alert:${a.id}">${icon(a.glyph)}<span class="out-text"><strong>${esc(a.title)}</strong><span class="muted home-cut">${esc(names(a))}</span></span>${a.cases.length > 1 ? `<span class="out-count">${a.cases.length}</span>` : ""}</button></li>`).join("");
  const lately = news.map((n) => {
    const inner = `${noticeSign(n)}<span class="out-text"><strong>${esc(n.title)}</strong><span class="muted home-cut">${esc(formatGameTime(n.time))}${n.text ? ` · ${esc(n.text)}` : ""}</span></span>`;
    const to = n.report ? `report:${n.report}` : n.go ? `page:${n.go}` : n.provinceId ? `at:${n.provinceId}` : "";
    return `<li data-key="${esc(n.id)}">${to ? `<button type="button" class="out-row${n.level === "urgent" ? " danger" : ""}" data-news="${esc(to)}">${inner}</button>` : `<div class="out-row">${inner}</div>`}</li>`;
  }).join("");
  const body = !open ? "" : `<div class="home-body">
<section><h3><button type="button" class="out-head" data-home="ranking" data-hint="Victory and ranking">${icon("flag")}Day ${h.day} of ${h.days}<span class="out-count">Ranking</span></button></h3>
<ul class="plain race">${h.race.map(raceRow).join("")}</ul>${h.season ? `<div class="home-season">${seasonHtml(h.seasonNow)}<p class="muted home-note">${esc(h.season)}</p></div>` : ""}</section>
<section><h3 class="home-title">Needs your attention</h3>${todo ? `<ul class="plain">${todo}</ul>` : `<p class="muted home-note">Nothing right now.</p>`}${advisor ? `<button type="button" class="btn btn-secondary home-ask" data-home="advisor" data-hint="Your council's advice (I)">${icon("advisor")} What should I do now?</button>` : ""}</section>${goals}
<section><h3><button type="button" class="out-head" data-home="news" data-hint="All news (N)">Latest news<span class="out-count">All</span></button></h3>${lately ? `<ul class="plain">${lately}</ul>` : `<p class="muted home-note">Nothing has happened yet.</p>`}<button type="button" class="out-head" data-home="chronicle" data-hint="The match day by day (K)">${icon("book")}Chronicle<span class="out-count">Read</span></button></section></div>`;
  return `${navHtml(h.due)}${body}<button type="button" class="home-fold" data-fold aria-expanded="${open}">${icon("chevron", { cls: "chev" })}${open ? "Show less" : "Show the overview"}</button>`;
}

/**
 * @param {HTMLElement} el
 * @param {{ctx: () => any, alerts: () => any[], news: () => any[], onAlert: (id: string) => void, onGo: (kind: string, id: string) => void, onProvince: (id: string) => void, onReport: (eventId: string) => void, onChronicle: () => void, onAsk: () => void, canAsk: () => boolean, goals: () => string, onPage: (page: string) => void, onWorks: (kind: string) => void, onRanking: () => void, onNews: () => void}} o
 */
export function mountHome(el, { ctx, alerts, news, goals, onAlert, onGo, onProvince, onPage, onWorks, onRanking, onNews, onReport, onChronicle, onAsk, canAsk }) {
  let open = window.innerWidth >= OPEN_PX;
  try { const kept = localStorage.getItem(KEY); if (kept !== null) open = kept === "1"; } catch { /* not kept: fine */ }
  let html = "";
  let at = -Infinity;
  function draw() {
    at = performance.now();
    if (!el.offsetParent) return; // a window is open in its place, or this is a phone
    const next = homeHtml(homeInfo(ctx()), { alerts: alerts(), news: news(), open, advisor: canAsk(), goals: goals() });
    el.classList.toggle("is-open", open);
    if (next !== html) { html = next; patchHtml(el, next); }
  }
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest("button"));
    if (!b) return;
    const { home, alert, news: to } = b.dataset;
    if (b.hasAttribute("data-fold")) {
      open = !open;
      try { localStorage.setItem(KEY, open ? "1" : "0"); } catch { /* not kept: fine */ }
      draw();
    } else if (b.dataset.go) goFrom(b, onGo);
    else if (alert) onAlert(alert);
    else if (to) { const [kind, id] = to.split(":"); if (kind === "report") onReport(id); else if (kind === "page") onPage(id); else onProvince(id); }
    else if (home === "ranking") onRanking();
    else if (home === "news") onNews();
    else if (home === "chronicle") onChronicle();
    else if (home === "advisor") onAsk();
    else if (home === "build" || home === "recruit") onWorks(home);
    else if (home) onPage(home);
  });
  // Also while the game stands still: orders, and windows that open and close, change it too.
  setInterval(draw, EVERY_MS);
  draw();
  return { refresh: () => { if (performance.now() - at >= EVERY_MS) draw(); } };
}
