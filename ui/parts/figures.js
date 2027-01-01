// Figurines of the armies on the map (D-284), drawn like the portraits (ink.js): the commander, or else the unit with
// the most companies, or a hooded man for an army too far away to make out. Cloth is `currentColor`, the realm's
// colour. Each stands on (0, 0), in px at size 1. A pale edge keeps one apart from land of its own colour.

import { headCount } from "../map/armies.js";
import { c } from "./ink.js";

const CLOTH = `fill="currentColor"`, NONE = `fill="none"`, DARK = `fill="var(--art-ink)"`;
/** A part: what fills it, its path, and the width of its line. */
const part = (fill, d, width = 1.5) => ({ fill, d, width });
const disc = (fill, x, y, r) => part(fill, `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`);

const LEGS = part(NONE, "M-3.500 -9v7M3.500 -9v7", 3.4);
const BODY = [LEGS, part(CLOTH, "M-8 -8L-6 -23.500C-3-25.500 3-25.500 6 -23.500L8 -8z"), part(NONE, "M-7 -14H7")];
const HEAD = disc(c("skin"), 0, -28, 4.6);
const CAP = part(c("steel"), "M-5.400 -28C-5.400 -36 5.400 -36 5.400 -28z");
const horse = (coat) => part(c(coat), "M-15 -11C-16 -18 -10 -20 -2 -19H5L10 -29 13 -30 18 -24 16 -21 12.500 -21.500 11 -12V-1H7.500L6.500 -9H-7L-9 -1H-12.500z");
const COVER = part(CLOTH, "M-15.500 -11C-16 -19-10 -20.500-2 -19.500H5L8 -25 13 -22 12 -4C8 -2 5 -6 1 -4-3 -2-7 -6-14 -3z");
const MAIL = part(c("mail"), "M-5 -17L-4.500 -31H3.500L4.500 -17z");

const FIGURES = {
  spear: [...BODY, HEAD, CAP, part(NONE, "M11 -1V-40", 2), part(c("steel"), "M11 -47L14 -39H8z"), disc(c("wood"), -6, -15, 6.5), disc(c("steel"), -6, -15, 1.5)],
  sword: [...BODY, HEAD, CAP, part(NONE, "M0 -31v5"), part(c("steel"), "M9 -22L15 -42 17.500 -41 12 -21z"), part(c("gold"), "M6 -23L15 -19.500 14 -17.500 5 -21z"), part(c("steel"), "M-13 -23H-2V-14C-2 -9-5 -7-7.500 -5.500-10 -7-13 -9-13 -14z")],
  bow: [...BODY, HEAD, part(c("green"), "M-5.500 -25C-7 -35 5 -37 6 -27L2 -30-2 -30z"), part(NONE, "M8 -40C20 -32 20 -14 8 -6", 2.6), part(NONE, "M8 -40L3 -23 8 -6M3 -23H18", 1)],
  crossbow: [...BODY, HEAD, part(c("steel"), "M-8 -28C-5 -30-5.500 -35 0 -35S5 -30 8 -28z"), part(c("bark"), "M-3 -21L15 -24V-20.500L-3 -17z"), part(NONE, "M13 -33C19 -28 19 -17 13 -12", 2.4)],
  rider: [part(NONE, "M-14 -17C-19 -15-18 -9-19 -6", 2.4), horse("bay"), part(CLOTH, "M-5 -16L-4.500 -30H3.500L4.500 -16z"), disc(c("skin"), -0.5, -34, 4.6), part(c("cloth"), "M-6 -34C-6 -42 5 -42 5 -34z"), part(NONE, "M-9 -20L15 -39", 1.8)],
  knight: [horse("white"), COVER, MAIL, part(c("steel"), "M-5.500 -42H4.500V-31H-5.500z"), part(NONE, "M-1 -37H4.500"), part(NONE, "M-8 -24L21 -32", 2.2)],
  siege: [part(c("wood"), "M-15 -8H15V-4H-15zM-9 -8L-2 -28H2L9 -8H5.500L0 -22-5.500 -8z"), part(c("bark"), "M-14 -19L16 -41 17.500 -38.500-12 -16z"), part(c("hide"), "M-17 -19H-8V-9H-17z"), disc(c("wood"), -10, -3, 3.5), disc(c("wood"), 10, -3, 3.5)],
  commander: [part(NONE, "M-10 -14V-55", 2.2), horse("white"), COVER, part(c("gold"), "M-14 -7.500C-8 -10-4 -6 1 -8 5 -10 8 -6 12 -8V-4C8 -2 5 -6 1 -4-3 -2-7 -6-14 -3z"), MAIL,
    part(c("red"), "M-1 -42C-4 -48 -8 -47 -9 -43 -7 -44 -4 -42 -3 -40z"), part(c("steel"), "M-6 -33C-6 -45 5 -45 5 -33V-30H-6z"), part(NONE, "M0 -35H5"), part(c("gold"), "M-6.300 -39H5.300V-36.500H-6.300z"), part(c("steel"), "M8 -20L17 -36 19 -35 11 -18.500z")],
  unknown: [LEGS, part(c("mail"), "M-9 -7C-9 -20-7 -24-4 -26H4C7 -24 9 -20 9 -7z"), part(c("mail"), "M-6 -25C-7 -36 7 -36 6 -25z"), part(DARK, "M-3.500 -25.500C-3.500 -31 3.500 -31 3.500 -25.500z")],
};
export const FIGURE_KINDS = Object.freeze(Object.keys(FIGURES));

/** The box a figure is drawn in: x, y, width, height. */
const BOX = [-22, -58, 44, 60];
const ID = "figure-";

/** An army on a road fades towards its feet, so that the road shows through (D-341). */
const FEET = `<linearGradient id="feet-fade" x2="0" y2="1"><stop offset=".62" stop-color="#fff"/><stop offset=".95" stop-color="#fff" stop-opacity=".25"/></linearGradient><mask id="feet" maskUnits="userSpaceOnUse" x="${BOX[0]}" y="${BOX[1]}" width="${BOX[2]}" height="${BOX[3]}"><rect x="${BOX[0]}" y="${BOX[1]}" width="${BOX[2]}" height="${BOX[3]}" fill="url(#feet-fade)"/></mask>`;

/** Every figure as a symbol, for the page's sprite. The pale edge is one path under it. */
export const figureSymbols = () => FEET + Object.entries(FIGURES).map(([kind, parts]) => `<symbol id="${ID}${kind}" viewBox="${BOX.join(" ")}"><g stroke-linejoin="round" stroke-linecap="round"><path fill="none" stroke="var(--parchment-light)" stroke-width="5" d="${parts.map((p) => p.d).join("")}"/>${
  parts.map((p) => `<path ${p.fill} stroke="var(--art-ink)" stroke-width="${p.width}" d="${p.d}"/>`).join("")}</g></symbol>`).join("");

/** One of them, standing on (0, 0), with its cloth in this colour. @param {string} kind @param {string} color */
export const figureSvg = (kind, color) => `<use href="#${ID}${kind}" color="${color}" x="${BOX[0]}" y="${BOX[1]}" width="${BOX[2]}" height="${BOX[3]}"/>`;

/** The figure of a unit, by its tags, so that a new unit needs no drawing. */
function unitKind(unit) {
  const has = (tag) => (unit?.tags ?? []).includes(tag);
  if (has("Siege")) return "siege";
  if (has("Cav")) return has("Heavy") ? "knight" : "rider";
  if (has("Ranged")) return (unit.baseUnit ?? unit.id) === "crossbowmen" ? "crossbow" : "bow";
  return has("Spear") ? "spear" : "sword";
}

/**
 * Which figure stands for an army, as far as the player sees it.
 * @param {Record<string, any>} units  the engine's units
 * @param {{units: Record<string, number>|null, commanderId?: string|null}|undefined} army
 * @returns {string}  one of FIGURE_KINDS
 */
export function figureKind(units, army) {
  if (!army?.units) return "unknown";
  if (army.commanderId) return "commander";
  // As many companies of two units: the one that comes later in the data, the better trained.
  let most = null, n = 0;
  for (const id of Object.keys(units)) { const have = headCount(army.units[id] ?? 0, army.lost?.[id]); if (have && have >= n) [most, n] = [id, have]; }
  return most ? unitKind({ id: most, ...units[most] }) : "unknown";
}
