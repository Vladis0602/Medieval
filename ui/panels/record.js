// The match in numbers (M12, D-165): the victory points of every realm over the match, and what the
// player's realm did. Part of the victory window. Colours: the player and whoever is ahead stand
// out, the rest stay grey, so nobody has to tell nine colours apart; the numbers of all are in the
// readout under the pointer and in the table.

import { MS_PER_DAY } from "../../engine/time.js";
import { esc } from "../html.js";

const W = 520;
const H = 190;
const PAD = { left: 30, right: 10, top: 10, bottom: 24 };

/** The step in force at a time. */
const stepAt = (history, time) => history.findLast((s) => s.time <= time) ?? history[0];

/** A round distance between grid lines: about four of them. */
const gridStep = (max) => [2, 5, 10, 20, 50].find((s) => max / s <= 5) ?? 100;

/**
 * @typedef {object} ChartInfo
 * @property {{time: number, vp: Record<string, number>}[]} history  vpHistory()
 * @property {{id: string, name: string, role: "me"|"first"|"other"}[]} realms  in the order of the ranking
 * @property {number} days      length of the match
 * @property {number} now       game ms
 * @property {boolean} over
 * @property {number|null} at   game ms under the pointer
 * @property {boolean} table    the table is unfolded
 */

/** Where things are drawn. */
export function chartScale({ history, days }) {
  const top = Math.max(1, ...history.flatMap((s) => Object.values(s.vp)));
  const step = gridStep(top);
  const max = Math.ceil(top / step) * step;
  const span = days * MS_PER_DAY;
  return {
    max, step,
    x: (time) => PAD.left + (Math.min(time, span) / span) * (W - PAD.left - PAD.right),
    y: (vp) => H - PAD.bottom - (vp / max) * (H - PAD.top - PAD.bottom),
    /** Game time under a point of the drawing, in its own units. */
    time: (x) => Math.max(0, Math.min(1, (x - PAD.left) / (W - PAD.left - PAD.right))) * span,
  };
}

const r1 = (n) => Math.round(n * 10) / 10;

/** One realm's line: level until a province changes hands, then a step. */
function linePath(history, id, s) {
  let d = `M${r1(s.x(0))} ${r1(s.y(history[0].vp[id]))}`;
  history.slice(1).forEach((step, i) => {
    if (step.vp[id] === history[i].vp[id] && i + 2 < history.length) return;
    d += `H${r1(s.x(step.time))}V${r1(s.y(step.vp[id]))}`;
  });
  return d;
}

const key = (role, text) => `<span class="chart-key is-${role}"><i></i>${esc(text)}</span>`;

function readoutHtml(info) {
  const time = info.at ?? info.now;
  const { vp } = stepAt(info.history, time);
  const day = Math.min(info.days, Math.floor(time / MS_PER_DAY) + 1);
  const sorted = [...info.realms].sort((a, b) => vp[b.id] - vp[a.id]);
  return `<p class="chart-readout"><strong>Day ${day}</strong> ${sorted.map((r) => `<span class="is-${r.role}">${esc(r.name)} ${vp[r.id]}</span>`).join(" ")}</p>`;
}

/** The same numbers in a table: the start, then every week, and now. */
function tableHtml(info) {
  const times = [0];
  for (let d = 7; d * MS_PER_DAY < info.now; d += 7) times.push(d * MS_PER_DAY);
  times.push(info.now);
  const heads = times.map((t, i) => (!i ? "Start" : i === times.length - 1 ? (info.over ? "End" : "Now") : `Day ${t / MS_PER_DAY}`));
  return `<table class="ranking chart-table"><thead><tr><th scope="col"></th><th scope="col">Realm</th>${heads.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${info.realms.map((r) =>
    `<tr data-key="week-${esc(r.id)}"${r.role === "me" ? ` class="is-mine"` : ""}><td></td><th scope="row">${esc(r.name)}</th>${times.map((t) => `<td>${stepAt(info.history, t).vp[r.id]}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
}

/** @param {ChartInfo} info */
export function chartHtml(info) {
  const s = chartScale(info);
  const { history, realms, days } = info;
  const grid = [];
  for (let v = 0; v <= s.max; v += s.step) grid.push(`<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${r1(s.y(v))}" y2="${r1(s.y(v))}"/><text x="${PAD.left - 6}" y="${r1(s.y(v)) + 4}" text-anchor="end">${v}</text>`);
  const weeks = [];
  for (let d = 0; d <= days; d += days > 28 ? 14 : 7) weeks.push(`<text x="${r1(s.x(d * MS_PER_DAY))}" y="${H - 6}" text-anchor="${d ? (d === days ? "end" : "middle") : "start"}">${d ? `Day ${d}` : "Start"}</text>`);
  const drawn = ["other", "first", "me"].flatMap((role) => realms.filter((r) => r.role === role));
  const end = history.at(-1);
  const dots = drawn.filter((r) => r.role !== "other").map((r) => `<circle class="is-${r.role}" cx="${r1(s.x(end.time))}" cy="${r1(s.y(end.vp[r.id]))}" r="4"/>`).join("");
  const first = realms.filter((r) => r.role === "first").map((r) => r.name).join(", ");
  const at = info.at === null ? "" : `<line class="chart-at" x1="${r1(s.x(Math.min(info.at, info.now)))}" x2="${r1(s.x(Math.min(info.at, info.now)))}" y1="${PAD.top}" y2="${H - PAD.bottom}"/>`;
  return `<section class="chart"><h3>Victory points over the match</h3>
<div class="chart-keys">${realms.some((r) => r.role === "me") ? key("me", "You") : ""}${first ? key("first", `${info.over ? "Won" : "Ahead"}: ${first}`) : ""}${key("other", "Other realms")}</div>
<svg viewBox="0 0 ${W} ${H}" data-chart role="img" aria-label="Victory points of every realm over the match; the numbers are in the table below"><g class="chart-grid">${grid.join("")}${weeks.join("")}</g><g class="chart-lines">${drawn.map((r) => `<path class="is-${r.role}" d="${linePath(history, r.id, s)}"/>`).join("")}${dots}</g>${at}</svg>
${readoutHtml(info)}
<button type="button" class="btn btn-secondary" data-chart-table aria-expanded="${info.table}">${info.table ? "Hide the table" : "Show as a table"}</button>${info.table ? `<div class="chart-scroll">${tableHtml(info)}</div>` : ""}</section>`;
}

/** @param {ReturnType<typeof import("../../engine/record.js").realmRecord>} r */
export function recordHtml(r) {
  const rows = [
    ["Provinces taken", r.provincesTaken], ["Provinces lost", r.provincesLost],
    ["Battles won", r.battlesWon], ["Battles lost", r.battlesLost],
    ["Enemy companies beaten", r.companiesBeaten], ["Companies lost in battle", r.companiesLost],
    ["Forts stormed", r.castlesStormed], ["Trades agreed", r.trades],
    ["Lords captured", r.lordsCaptured], ["Lords lost", r.lordsLost],
    ["Building levels finished", r.built], ["Companies recruited", r.trained], ["Levy companies raised", r.levies],
  ];
  return `<section><h3>Your realm in numbers</h3><dl class="record">${rows.map(([name, n]) => `<div><dt>${name}</dt><dd>${n}</dd></div>`).join("")}</dl></section>`;
}
