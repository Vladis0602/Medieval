// The victory window (M10, GDD §20, D-144): during the match who is ahead and how it is won, and at
// its end, or when the player's realm falls (D-165), the result with the final ranking of alliances
// and realms and the match in numbers (record.js). The builders are pure;
// mountVictory wires the DOM. Rules and numbers: engine/victory.js and the scenario.

import { matchEnd, realmRanking, realmRecord, realmVp, sideRanking, vpHistory, vpNeeded } from "../../engine/index.js";
import { MS_PER_DAY } from "../../engine/time.js";
import { patchHtml } from "../dom/patch.js";
import { esc, hexColor } from "../html.js";
import { icon, realmShield, shieldIcon } from "../parts/icons.js";
import { sceneHtml } from "../parts/pictures.js";
import { infoHtml } from "../parts/info.js";
import { foldHtml, windowHead } from "../parts/window.js";
import { chartHtml, chartScale, recordHtml } from "./record.js";
import { listed, percent, shortRealmName } from "../format.js";

/**
 * @param {{world: any, rules: any, state: any, realmId: string}} ctx
 * @param {{at?: number|null, table?: boolean, realms?: boolean}} [look]  the day under the pointer, and whether the chart's table and the list of single realms are open
 */
export function victoryInfo({ world, rules, state, realmId }, { at = null, table = false, realms: realmsOpen = false } = {}) {
  const V = world.scenario.victory;
  const named = (id) => ({ id, name: world.realms[id].name, short: shortRealmName(world.realms[id].name), color: world.realms[id].color });
  const won = (realms) => Boolean(state.result) && realms.every((r) => state.result.winners.includes(r));
  const pair = (share) => ({ share, vp: vpNeeded(world, share) });
  const realms = realmRanking(world, state);
  const best = state.result?.winners ?? sideRanking(world, state)[0]?.realms ?? [];
  return {
    /** The player's realm is gone, but the match goes on. */
    fallen: !state.result && state.realms[realmId].status !== "active",
    armies: Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field").length,
    record: realmRecord(state, realmId),
    chart: {
      history: vpHistory(world, state), days: matchEnd(rules, world) / MS_PER_DAY, now: state.result?.at ?? state.time, over: Boolean(state.result), at, table,
      realms: realms.map((r) => ({ id: r.realmId, name: world.realms[r.realmId].name, role: r.realmId === realmId ? "me" : best.includes(r.realmId) ? "first" : "other" })),
    },
    result: state.result, won: Boolean(state.result?.winners.includes(realmId)),
    winners: (state.result?.winners ?? []).map(named),
    winnerShare: (state.result?.winners ?? []).reduce((n, id) => n + realmVp(world, state)[id], 0) / world.vpTotal,
    day: Math.floor(state.time / MS_PER_DAY) + 1, days: matchEnd(rules, world) / MS_PER_DAY,
    solo: pair(V.earlyWinShare), alliance: pair(V.alliance.earlyWinShare), member: pair(V.alliance.memberMinShare), minAgeDays: V.alliance.minAgeDays,
    vpTotal: world.vpTotal, realmsOpen,
    /** Alliances that count, and the realms outside them; the same as the realms while there are none. */
    sides: sideRanking(world, state).map((s) => ({ ...s, realms: s.realms.map(named), mine: s.realms.includes(realmId), won: won(s.realms) })),
    realms: realms.map((r) => ({ ...r, realms: [named(r.realmId)], mine: r.realmId === realmId, won: won([r.realmId]) })),
  };
}

/** Names in a sentence: "A, B and C". */
const shield = (r) => `<span${hexColor(r.color) ? ` style="--realm:${r.color}"` : ""}>${shieldIcon(r.color)}</span>`;

function rankingHtml(rows, name) {
  let place = 0;
  const body = rows.map((r, i) => {
    if (!i || r.vp !== rows[i - 1].vp || r.provinces !== rows[i - 1].provinces) place = i + 1; // equal ones share a place
    const cls = [r.mine && "is-mine", r.won && "is-winner"].filter(Boolean).join(" ");
    return `<tr data-key="${esc(r.realms.map((x) => x.id).join("+"))}"${cls ? ` class="${cls}"` : ""}><td>${place}</td><th scope="row">${r.realms.map((x) => shield(x)).join("")}${esc(listed(r.realms.map((x) => x.short)))}${r.mine ? ` <span class="muted">(you)</span>` : ""}${r.fallen ? ` <span class="muted">fallen</span>` : ""}${r.won ? ` <span class="won">${icon("crown")}</span>` : ""}</th>`
      + `<td>${r.provinces}</td><td>${r.vp}</td><td>${percent(r.share)}</td></tr>`;
  }).join("");
  return `<table class="ranking"><thead><tr><th scope="col">#</th><th scope="col">${name}</th><th scope="col">Prov.</th><th scope="col">VP</th><th scope="col">Share</th></tr></thead><tbody>${body}</tbody></table>`;
}

/** The arms of the winners, large, under a crown each. */
const victorsHtml = (v) => `<ul class="plain victors">${v.winners.map((w) => `<li>${icon("crown")}${realmShield(w.color)}<strong>${esc(w.short)}</strong></li>`).join("")}</ul>`;

/** What decided the match, in a sentence. */
function reasonText(v) {
  const who = listed(v.winners.map((w) => w.short));
  const many = v.winners.length > 1;
  if (v.result.reason === "yearEnd") return `The year is over. ${who} ${many ? "hold" : "holds"} the most victory points: ${percent(v.winnerShare)} of the map.`;
  return `${who} ${many ? "together hold" : "holds"} ${percent(v.winnerShare)} of all victory points.`;
}

const waysHtml = (v) => `<section><h3>How the game is won</h3><ul class="plain ways">
<li><strong>${v.solo.vp} VP</strong> alone${infoHtml(`${percent(v.solo.share)} of all ${v.vpTotal} victory points.`)}</li>
<li><strong>${v.alliance.vp} VP</strong> with allies${infoHtml(`${percent(v.alliance.share)} of all ${v.vpTotal} victory points together, and each ally at least ${v.member.vp} (${percent(v.member.share)}). An alliance counts once it is ${v.minAgeDays} days old, and so does each member after ${v.minAgeDays} days in it.`)}</li>
<li><strong>Most VP</strong> after day ${v.days}${infoHtml("The alliance or realm with the most victory points wins; if equal, the one with more provinces.")}</li></ul></section>`;

/** @param {ReturnType<typeof victoryInfo>} v */
export function victoryHtml(v) {
  const allied = v.sides.some((s) => s.allianceId);
  const over = v.result || v.fallen;
  const title = v.fallen ? "Your realm has fallen" : !v.result ? "Victory and ranking" : v.won ? "Victory" : "Defeat";
  const note = v.result ? "" : `Day ${Math.min(v.day, v.days)} of ${v.days}`;
  return windowHead({ titleId: "victory-title", title, note, closeLabel: "Close the ranking" })
    + (v.result ? `${sceneHtml(v.won ? "victory" : "defeat")}${victorsHtml(v)}<p>${esc(reasonText(v))}</p>` : v.fallen ? `${sceneHtml("defeat")}<p>You hold no province any more. ${v.armies ? "But you still have an army: take a province, and your realm lives again." : "The other realms fight on without you."}</p>` : waysHtml(v))
    + (over ? `<div class="btn-row"><button type="button" class="btn" data-close>${v.fallen && v.armies ? "Fight on" : "Look at the map"}</button><button type="button" class="btn btn-secondary" data-chronicle>Read the chronicle</button><button type="button" class="btn btn-secondary" data-again>New game</button></div>` : "")
    + (allied ? `<section><h3>Alliances and lone realms</h3>${rankingHtml(v.sides, "Side")}</section>` : "")
    + (allied ? `<section>${foldHtml("realms", `Every realm on its own (${v.realms.length})`, v.realmsOpen, rankingHtml(v.realms, "Realm"))}</section>` : `<section><h3>Ranking</h3>${rankingHtml(v.realms, "Realm")}</section>`)
    + chartHtml(v.chart) + recordHtml(v.record);
}

/**
 * @param {{el: HTMLElement, btn: HTMLElement, ctx: () => Parameters<typeof victoryInfo>[0], onOpen: () => void, onAgain: () => void, onChronicle?: () => void}} o
 *   onOpen: close whatever it would cover; onAgain: to the new-game screen
 */
export function mountVictory({ el, btn, ctx, onOpen, onAgain, onChronicle = () => {} }) {
  let announced = "";
  /** @type {{at: number|null, table: boolean, realms: boolean}} */
  const look = { at: null, table: false, realms: false };
  let back = null; // what had the focus before
  const draw = () => {
    const v = victoryInfo(ctx(), look);
    el.classList.toggle("is-over", Boolean(v.result || v.fallen));
    patchHtml(el, victoryHtml(v));
  };
  const toggle = (show = el.hidden) => {
    if (show === !el.hidden) return;
    if (show) { back = document.activeElement; look.at = null; onOpen(); draw(); }
    el.hidden = !show;
    if (show) { el.focus(); el.scrollTop = 0; }
    else if (back instanceof HTMLElement) back.focus();
  };
  btn.addEventListener("click", () => toggle(true));
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (b?.hasAttribute("data-close")) toggle(false);
    else if (b?.hasAttribute("data-again")) onAgain();
    else if (b?.hasAttribute("data-chronicle")) onChronicle();
    else if (b?.dataset.fold === "realms") { look.realms = !look.realms; draw(); }
    else if (b?.hasAttribute("data-chart-table")) { look.table = !look.table; draw(); }
  });
  // The day under the pointer, or the finger: its numbers show below the chart.
  const point = (e) => {
    const svg = /** @type {Element} */ (e.target).closest("[data-chart]");
    if (!svg && look.at === null) return;
    if (svg) {
      const { left, width } = svg.getBoundingClientRect();
      const { chart } = victoryInfo(ctx());
      look.at = Math.min(chart.now, chartScale(chart).time(((e.clientX - left) / width) * /** @type {SVGSVGElement} */ (svg).viewBox.baseVal.width));
    } else look.at = null;
    draw();
  };
  el.addEventListener("pointermove", point);
  el.addEventListener("pointerdown", point);
  el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") point({ target: el }); });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.hidden) { e.stopImmediatePropagation(); toggle(false); }
  }, { capture: true });
  return {
    toggle,
    /** Call when the state changed: opens once by itself when the match ends or the player's realm falls. */
    refresh() {
      const { state, realmId } = ctx();
      const now = state.result ? "over" : state.realms[realmId].status !== "active" ? "fallen" : "";
      if (now !== announced) { announced = now; if (now) toggle(true); }
      if (!el.hidden) draw();
    },
  };
}
