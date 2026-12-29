// One way on the overlay (routeLayer.js): a line with a rim (dark while planned, light under way), dashed at sea, its stretches in enemy
// land in red, an arrowhead, a mark for each new day, and at the end a ring or an outline. The time of arrival stands in a box over the armies (drawLabel).

import { linePath, shieldPath } from "./armies.js";
import { PALETTE } from "./mapSvg.js";
import { newGroup, placeAt, setAttr } from "./markerSet.js";
import { trimEnd } from "./wayMarks.js";
import { FLAG } from "./bends.js";
import { esc } from "../html.js";

/** Widths in px: a way being planned, that of the selected army, and those of the others. */
const LIGHT = "#fff3d6"; // a realm's colour on its own land needs a light rim
const LOOKS = { plan: { core: 4, head: 1.15, rim: PALETTE.ink }, chosen: { core: 3.6, head: 1, rim: LIGHT }, other: { core: 1.8, head: 0.7, rim: LIGHT }, foe: { core: 3, head: 0.95, rim: LIGHT } };
const RIM = 3; // px the rim adds to the line
const ENEMY = "#c4261a";
/** Px the line stops short of the town it leads to, so that the ring stays open; of any other end. */
const END_GAP = { town: 12, spot: 2 };
const HEAD = "M0 0L-13 -7.500L-9.500 0L-13 7.500Z";
/** Px between two marks of days, and between a mark and the ends of the way. */
const DAY_GAP = 46;
const LABEL_OFF = 30;

/** The flag of a stop the player set (D-299), with its number; a wide foot to take hold of it. */
export const flagHtml = (n, color, ink) => `<circle cx="${FLAG.x}" cy="${FLAG.y}" r="13" fill="transparent" stroke="none"/><circle r="3.500" fill="${PALETTE.parchment}" stroke="${PALETTE.ink}" stroke-width="1.6"/>
<path d="M0 0V-27" stroke="${PALETTE.ink}" stroke-width="2.200"/><path d="M0 -27H17L13 -19.500L17 -12H0Z" fill="${color}" stroke="${PALETTE.ink}" stroke-width="1.4"/>
<text x="7" y="-15.500" font-size="11" font-weight="700" text-anchor="middle" fill="${ink}" stroke="none">${n}</text>`;

const line = (cls, more = "") => `<path class="${cls}" vector-effect="non-scaling-stroke" ${more}/>`;
const hide = (el, on) => setAttr(el, "visibility", on ? "hidden" : "inherit");

/** @param {SVGGElement} layer @param {string} cls */
export const newWay = (layer, cls = "way") => newGroup(cls, `<g class="way-rims">${line("land")}${line("sea", 'stroke-dasharray="9 8"')}</g>
<g class="way-cores">${line("land")}${line("sea", 'stroke-dasharray="9 8"')}</g>
${line("enemy", `stroke="${ENEMY}"`)}${line("enemy-dash", 'stroke="#fff6e6" stroke-width="1.4" stroke-dasharray="1 9"')}
<g class="way-days"></g><g class="way-end"></g><g class="way-head"><path d="${HEAD}" stroke="${PALETTE.ink}" stroke-width="1.6"/></g>`, layer);

/** The box with the name of the place and the time of arrival. */
function labelHtml({ title, text }) {
  const w = Math.max(title.length * 7, text.length * 6.4) + 16;
  return `<rect x="${(-w / 2).toFixed(1)}" y="-17" width="${w.toFixed(1)}" height="34" rx="4" fill="${PALETTE.parchment}" stroke="${PALETTE.ink}" stroke-width="1.2"/>
<g fill="${PALETTE.ink}" stroke="none" text-anchor="middle" font-size="12"><text y="-3" font-weight="700">${esc(title)}</text><text y="11">${esc(text)}</text></g>`;
}

const END_MARK = {
  town: `<ellipse rx="13" ry="8" stroke="${PALETTE.ink}" stroke-width="4.500"/><ellipse rx="13" ry="8" stroke="${PALETTE.select}" stroke-width="2.200"/>`,
  spot: `<path d="${shieldPath()}" fill="${PALETTE.parchment}" fill-opacity="0.55" stroke="${PALETTE.ink}" stroke-width="1.6" stroke-dasharray="4 3"/>`,
};

/** Write markup only when it changes. */
function setHtml(el, html) {
  if (el.dataset.html === html) return;
  el.dataset.html = html;
  el.innerHTML = html;
}

/** The marks of the days with enough room between them, as markup. */
function daysHtml(days, ppu, from, to) {
  const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) * ppu;
  let last = from;
  return days.map(({ day, at }) => {
    if (far(at, last) < DAY_GAP || far(at, to) < DAY_GAP) return "";
    last = at;
    return `<g transform="translate(${at[0].toFixed(2)} ${at[1].toFixed(2)}) scale(${(1 / ppu).toFixed(5)})"><circle r="4.500" fill="${PALETTE.parchment}" stroke="${PALETTE.ink}" stroke-width="1.6"/><text x="8" y="-6" font-size="11" font-weight="700" fill="${PALETTE.ink}" stroke="${PALETTE.parchment}" stroke-width="3" paint-order="stroke">Day ${day}</text></g>`;
  }).join("");
}

/**
 * @param {SVGGElement} g  from newWay
 * @param {object} w
 * @param {[number, number][]} w.land  over land, from where it starts
 * @param {[number, number][]} [w.sea]  over water, after it
 * @param {[number, number][][]} [w.enemy]  the stretches in enemy land
 * @param {{day: number, at: [number, number]}[]} [w.days]
 * @param {"plan"|"chosen"|"other"} w.look
 * @param {string} w.color
 * @param {"town"|"spot"|null} [w.end]  the mark where it ends
 * @param {string} [w.dash]  a dotted line: it leaves later
 * @param {number} ppu
 * @returns {{at: [number, number], angle: number}|null}  where it ends, for its label; null when it is too short to draw
 */
export function drawWay(g, { land, sea = [], enemy = [], days = [], look, color, end = null, dash = "" }, ppu) {
  const [rims, cores, red, redDash, daysEl, endEl, headEl] = /** @type {any[]} */ ([...g.children]);
  const { core, head, rim } = LOOKS[look];
  const all = sea.length > 1 ? sea : land;
  const cut = all.length > 1 ? trimEnd(all, END_GAP[end ?? "spot"] / ppu) : null;
  hide(g, !cut);
  if (!cut) return null;
  const goal = all.at(-1);
  const afloat = sea.length > 1;
  const draw = (group, width) => {
    const [l, s] = group.children;
    setAttr(l, "d", land.length > 1 ? linePath(afloat ? land : cut.points) : "");
    setAttr(s, "d", afloat ? linePath(cut.points) : "");
    setAttr(l, "stroke-dasharray", dash || "none");
    setAttr(group, "stroke-width", String(width));
  };
  draw(rims, core + RIM);
  setAttr(rims, "stroke", rim);
  draw(cores, core);
  setAttr(cores, "stroke", color);
  setAttr(g, "opacity", look === "other" ? "0.8" : "1");
  // The last stretch ends where the line does.
  const last = enemy.at(-1), ends = !afloat && last && last.at(-1)[0] === goal[0] && last.at(-1)[1] === goal[1];
  const parts = ends ? [...enemy.slice(0, -1), trimEnd(last, END_GAP[end ?? "spot"] / ppu)?.points ?? []] : enemy;
  const d = parts.filter((p) => p.length > 1).map(linePath).join("");
  setAttr(red, "d", d);
  setAttr(red, "stroke-width", String(core));
  setAttr(redDash, "d", look === "other" ? "" : d);
  setHtml(daysEl, daysHtml(days, ppu, all[0], goal));
  setHtml(endEl, end ? END_MARK[end] : "");
  placeAt(endEl, goal[0], goal[1], ppu);
  setAttr(headEl, "transform", `translate(${cut.tip[0].toFixed(2)} ${cut.tip[1].toFixed(2)}) rotate(${cut.angle.toFixed(1)}) scale(${(head / ppu).toFixed(5)})`);
  setAttr(headEl, "fill", d && (ends) ? ENEMY : color);
  return { at: goal, angle: cut.angle };
}

/**
 * The box beyond the end of a way, where the way itself is not; more to the side, as the box is wide.
 * @param {{title: string, text: string}} label
 * @param {{at: [number, number], angle: number}} end  from drawWay
 */
export function drawLabel(g, label, { at, angle }, ppu) {
  setHtml(g, labelHtml(label));
  const rad = (angle * Math.PI) / 180, wide = Math.max(label.title.length * 7, label.text.length * 6.4) / 2 + 12;
  placeAt(g, at[0] + (Math.cos(rad) * (LABEL_OFF / 2 + wide)) / ppu, at[1] + (Math.sin(rad) * (LABEL_OFF + 6)) / ppu, ppu);
}
