// Debug realm overview (M4, D-091): every major realm's provinces, VP, morale, stocks and income
// per economy tick, with a breakdown for one realm. Only shown with ?debug=1.
// The numbers come from the engine's own functions; the "next tick" column runs the real engine
// one tick ahead (a dry run on a copy of the state), so it shows what will actually happen.

import { formatGameTime, roundedDown } from "../format.js";
import { windowHead } from "../parts/window.js";
import { patchHtml } from "../dom/patch.js";
import { realmIncome, realmUpkeep, productionByProvince, realmVp, RESOURCES } from "../../engine/index.js";
import { esc, label } from "../html.js";

const MS_PER_HOUR = 3_600_000;
const NAMES = { gold: "Gold", grain: "Grain", timber: "Timber", iron: "Iron", horses: "Horses", manpower: "Manpower" };
const SHORT = { gold: "Gold", grain: "Grain", timber: "Timber", iron: "Iron", horses: "Horses", manpower: "Men" };

/**
 * One row per major realm, amounts per game hour (the HTML scales them to ticks).
 * @param {any} world
 * @param {{rules: any, advanceTo: Function}} engine
 * @param {any} state
 * @param {{detailRealm?: string|null}} [opts]  the realm to break down (dry-runs one tick)
 */
export function realmOverview(world, engine, state, { detailRealm = null } = {}) {
  const { rules } = engine;
  const income = realmIncome(rules, world, state);
  const upkeep = realmUpkeep(rules, world, state);
  const vp = realmVp(world, state);
  const byProv = productionByProvince(rules, world, state);
  const realms = world.realmIds.filter((id) => !world.realms[id].minor).map((id) => {
    const provs = world.provinceIds.filter((pid) => state.provinces[pid].owner === id);
    const inc = income[id] ?? {};
    const up = upkeep[id] ?? { buildings: {}, forts: {}, armies: {}, fleets: {}, agents: {}, total: {} };
    return {
      id,
      name: world.realms[id].name,
      provinces: provs.length,
      vp: vp[id] ?? 0,
      vpShare: (vp[id] ?? 0) / world.vpTotal,
      morale: provs.length ? provs.reduce((s, pid) => s + state.provinces[pid].morale, 0) / provs.length : 0,
      jobs: provs.reduce((s, pid) => s + state.provinces[pid].construction.length, 0),
      unpaid: Boolean(state.realms[id].upkeepUnpaid),
      upkeepShare: (inc.gold ?? 0) > 0 ? (up.total.gold ?? 0) / inc.gold : Infinity,
      resources: RESOURCES.map((r) => ({
        id: r,
        stock: state.realms[id].resources[r] ?? 0,
        income: inc[r] ?? 0,
        upkeep: up.total[r] ?? 0,
        buildings: up.buildings[r] ?? 0,
        forts: up.forts[r] ?? 0,
        armies: up.armies[r] ?? 0,
        fleets: (up.fleets?.[r] ?? 0) + (up.agents?.[r] ?? 0), // counter-spies cost gold only (D-306)
        net: (inc[r] ?? 0) - (up.total[r] ?? 0),
      })),
      provinceList: provs
        .map((pid) => ({ id: pid, name: world.provinces[pid].name, morale: state.provinces[pid].morale, out: byProv[pid] ?? {} }))
        .sort((a, b) => (b.out.gold ?? 0) - (a.out.gold ?? 0) || a.name.localeCompare(b.name)),
    };
  });
  let nextTick = null;
  if (detailRealm && state.realms[detailRealm]) {
    // Dry run: the real engine, one economy tick ahead, on the (immutable) state.
    const after = engine.advanceTo(state, state.nextTickAt);
    const before = state.realms[detailRealm].resources;
    nextTick = Object.fromEntries(RESOURCES.map((r) => [r, (after.realms[detailRealm].resources[r] ?? 0) - (before[r] ?? 0)]));
  }
  return { tickHours: rules.time.economyTickMs / MS_PER_HOUR, tickMinutes: rules.time.economyTickMs / 60_000, realms, nextTick };
}

/** Signed amount with enough decimals for small per-tick values. */
export function signed(n) {
  const a = Math.abs(n);
  const s = a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(1) : a.toFixed(2);
  if (s === "0.00" || s === "0.0" || s === "0") return "0";
  return `${n < 0 ? "−" : "+"}${s}`;
}
const pct = (x) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "—");

/**
 * The overview's HTML.
 * @param {ReturnType<typeof realmOverview>} o
 * @param {{unit?: "tick"|"hour", detailRealm?: string|null, playerRealm?: string, mind?: any, world?: any}} [opts]  mind: the bot of the open realm (host botMind)
 */
export function realmOverviewHtml(o, { unit = "tick", detailRealm = null, playerRealm = "", mind = null, world = null } = {}) {
  const k = unit === "tick" ? o.tickHours : 1;
  const per = unit === "tick" ? `per tick (${o.tickMinutes} game min)` : "per game hour";
  const head = `<tr><th scope="col">Realm</th><th scope="col">Prov.</th><th scope="col">VP</th><th scope="col">Morale</th>${
    RESOURCES.map((r) => `<th scope="col">${esc(SHORT[r] ?? r)}</th>`).join("")}<th scope="col" title="Gold upkeep as a share of gold income">Upkeep</th><th scope="col" title="Construction jobs queued">Jobs</th></tr>`;
  const rows = o.realms.map((r) => {
    const cls = [r.id === playerRealm ? "you" : "", r.id === detailRealm ? "open" : ""].filter(Boolean).join(" ");
    const cells = r.resources.map((x) => `<td><span class="stock">${roundedDown(x.stock)}</span><span class="rate${x.net < 0 ? " falling" : ""}">${signed(x.net * k)}</span></td>`).join("");
    return `<tr${cls ? ` class="${cls}"` : ""}><th scope="row"><button type="button" class="link-btn" data-realm="${esc(r.id)}" aria-expanded="${r.id === detailRealm}">${esc(r.name)}</button>${r.id === playerRealm ? ` <span class="badge">you</span>` : ""}${r.unpaid ? ` <span class="unpaid">unpaid</span>` : ""}</th>`
      + `<td>${r.provinces}</td><td>${r.vp} <span class="muted">${pct(r.vpShare)}</span></td><td>${Math.round(r.morale)}</td>${cells}`
      + `<td class="${r.upkeepShare > 1 ? "falling" : ""}">${pct(r.upkeepShare)}</td><td>${r.jobs}</td></tr>`;
  }).join("");
  const detail = detailRealm ? detailHtml(o, o.realms.find((r) => r.id === detailRealm), k, unit) : "";
  return `${windowHead({
    titleId: "overview-title", title: "Realms", note: per, closeLabel: "Close the realm overview",
    tools: `<button type="button" class="btn" data-unit="${unit === "tick" ? "hour" : "tick"}">Show per ${unit === "tick" ? "hour" : "tick"}</button>`,
  })}
<p class="muted overview-note">Each resource: stock, then net change (production − upkeep) ${esc(per)}. Click a realm for its breakdown.</p>
<div class="overview-scroll"><table class="overview-table">${head}${rows}</table></div>${detail}${mind ? mindHtml(mind, world) : ""}`;
}

/** The bot of a realm: its personality, how it sees its own realm (D-152), and what it did lately and why (M11, D-146). */
export function mindHtml({ id, weights, thoughts, self = null }, world = null) {
  const traits = Object.entries(weights).map(([k, v]) => `${label(k.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`))} ${v}`).join(" · ");
  const rows = [...thoughts].reverse().map((t) => `<li><span class="muted">${esc(formatGameTime(t.time))}</span> <strong>${esc(t.type)}</strong>${t.times > 1 ? ` <span class="muted">×${t.times}</span>` : ""}: ${esc(t.why)}${t.ok ? "" : ` <span class="blocked">Refused: ${esc(t.reason)}</span>`}</li>`).join("");
  return `<section class="overview-detail" aria-label="Bot"><h3>Bot: ${esc(label(id))}</h3><p class="muted">${esc(traits)}</p>
${self ? selfHtml(self, world) : ""}
<h3>What it did lately, and why</h3>${rows ? `<ul class="plain thoughts">${rows}</ul>` : `<p class="muted">Nothing yet.</p>`}</section>`;
}

/** What a bot knows about its own realm. */
function selfHtml({ relative, deficits, surpluses, fit, favours, hinders, climate, chokepoints }, world) {
  const list = (items) => items.join(", ") || "nothing";
  const times = (x) => `×${x.toFixed(2)}`;
  const goods = (ids) => list(ids.map((r) => `${NAMES[r] ?? r} ${times(relative[r])}`));
  const classes = (ids) => list(ids.map((c) => `${label(c)} ${times(fit[c])}`));
  const name = (pid) => world?.provinces[pid]?.name ?? pid;
  const rows = [
    ["Lacks", goods(deficits)],
    ["Has plenty of", goods(surpluses)],
    ["Fight better at home", classes(favours)],
    ["Fight worse at home", classes(hinders)],
    ["Climate", list(Object.entries(climate).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${label(c)} ${n}`))],
    ["Passes and straits", list(chokepoints.map((c) => `${name(c.pid)} – ${name(c.to)} (${c.link})`))],
  ];
  return `<h3>How it sees its realm</h3><ul class="plain">${rows.map(([k, v]) => `<li><strong>${k}:</strong> ${esc(v)}</li>`).join("")}</ul>
<p class="muted">Goods: production per province against the map's average. Soldiers: damage on the realm's own land. Climate: number of provinces.</p>`;
}

function detailHtml(o, r, k, unit) {
  if (!r) return "";
  const u = unit === "tick" ? "tick" : "h";
  const tick = o.nextTick;
  const resRows = r.resources.map((x) => `<tr><th scope="row">${esc(NAMES[x.id] ?? x.id)}</th><td>${roundedDown(x.stock)}</td><td>${signed(x.income * k)}</td>`
    + `<td>${signed(-x.buildings * k)}</td><td>${signed(-x.forts * k)}</td><td>${signed(-x.armies * k)}</td><td>${signed(-x.fleets * k)}</td>`
    + `<td class="${x.net < 0 ? "falling" : ""}"><b>${signed(x.net * k)}</b></td>`
    + `<td>${tick ? signed(tick[x.id]) : "—"}</td></tr>`).join("");
  const provRows = r.provinceList.map((p) => `<tr><th scope="row">${esc(p.name)}</th><td>${Math.round(p.morale)}</td>${
    RESOURCES.map((res) => `<td>${(p.out[res] ?? 0) ? signed((p.out[res] ?? 0) * k) : ""}</td>`).join("")}</tr>`).join("");
  return `<section class="overview-detail" aria-label="${esc(r.name)} breakdown">
<h3>${esc(r.name)}: income and upkeep per ${u}</h3>
<div class="overview-scroll"><table class="overview-table detail"><tr><th scope="col">Resource</th><th scope="col">Stock</th><th scope="col">Produced</th><th scope="col">Buildings</th><th scope="col">Forts</th><th scope="col">Armies</th><th scope="col">Fleets</th><th scope="col">Net</th><th scope="col" title="The real engine run one economy tick ahead (includes construction finishing, stocks never below 0)">Next tick (engine)</th></tr>${resRows}</table></div>
<h3>Provinces: production per ${u} <span class="muted">(after morale, season and capture penalties)</span></h3>
<div class="overview-scroll"><table class="overview-table detail"><tr><th scope="col">Province</th><th scope="col">Morale</th>${
    RESOURCES.map((res) => `<th scope="col">${esc(SHORT[res] ?? res)}</th>`).join("")}</tr>${provRows}</table></div></section>`;
}

/**
 * Puts the overview on the page (debug only). Refreshing is throttled: the dry run and the
 * tables are rebuilt at most every `minMs` of real time, and the DOM only when the text changed.
 * @param {HTMLElement} el
 * @param {{world: any, engine: any, getState: () => any, getMind?: (realmId: string) => any, playerRealm: string, now?: () => number, minMs?: number}} opts
 */
export function mountRealmOverview(el, {
  world, engine, getState, getMind = () => null, playerRealm, now = () => performance.now(), minMs = 250,
  later = (fn, ms) => setTimeout(fn, ms),
}) {
  let unit = /** @type {"tick"|"hour"} */ ("tick");
  let detailRealm = playerRealm;
  let html = "";
  let lastAt = -Infinity;
  let pending = false;
  const render = (force = false) => {
    if (el.hidden) return;
    const t = now();
    if (!force && t - lastAt < minMs) {
      // Throttled: make sure the last change still shows once the burst is over.
      if (!pending) { pending = true; later(() => { pending = false; render(true); }, minMs - (t - lastAt)); }
      return;
    }
    lastAt = t;
    const next = realmOverviewHtml(realmOverview(world, engine, getState(), { detailRealm }), { unit, detailRealm, playerRealm, mind: detailRealm && getMind(detailRealm), world });
    if (next !== html) { patchHtml(el, next); html = next; }
  };
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b || !el.contains(b)) return;
    if (b.hasAttribute("data-close")) api.toggle(false);
    else if (b.dataset.unit) { unit = /** @type {any} */ (b.dataset.unit); render(true); }
    else if (b.dataset.realm) { detailRealm = detailRealm === b.dataset.realm ? null : b.dataset.realm; render(true); }
  });
  const api = {
    /** Show or hide (no argument: switch). */
    toggle(show = el.hidden) {
      el.hidden = !show;
      if (show) render(true); else { el.innerHTML = ""; html = ""; }
    },
    isOpen: () => !el.hidden,
    refresh: () => render(false),
  };
  return api;
}
