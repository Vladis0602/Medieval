// The faces of rulers, commanders and captives (D-285): our own drawings in the style of the troops' portraits. Each
// lord keeps his face through a match: his id chooses the beard and the hair, and age turns the hair grey.
import { BEARDS, c, COIF, EYES, FACE, LAND, LINE, pictureHtml, symbols } from "./ink.js";

/** A lord's cloak and coat, in the colour of his realm (--realm), with the edge of the cloak in fur. */
const LORD = `<path fill="var(--realm, var(--art-blue))" d="M9 48c0-12 7-17 20-17s20 5 20 17z"/><path ${c("white")} d="M16 33c3 5 8 8 13 8s10-3 13-8l3 3c-3 6-9 9-16 9s-13-3-16-9z"/><path ${LINE} d="M21 39.500l-1 2.500M29 41v3M37 39.500l1 2.500"/><circle cx="29" cy="42.500" r="2" ${c("gold")}/>`;
const BANNER = `<path ${c("wood")} d="M50 48V3h2.200v45z"/><path fill="var(--realm, var(--art-blue))" d="M50 5H37l3 5-3 5h13z"/>`;
const HAIR = `<path fill="var(--hair)" d="M18.500 16h21v12c0 3-1 5-3 6h-15c-2-1-3-3-3-6z"/>`;
const FRINGE = `<path fill="var(--hair)" d="M18.500 20C18 10 23 7 29 7s11 3 10.500 13c-3-1-4.500-3-5.500-5-4 2-10 2-15.500 5z"/>`;
const CROWN = `<path ${c("gold")} d="M18.500 17V6l5 4.500L29 4l5.500 6.500 5-4.500v11z"/><circle cx="29" cy="13" r="1.500" ${c("red")}/><circle cx="23.500" cy="13.800" r="1" ${c("blue")}/><circle cx="34.500" cy="13.800" r="1" ${c("blue")}/>`;
const HELM = `<path ${c("steel")} d="M19 18C19 9 23 4 29 4s10 5 10 14z"/><path ${c("steel")} d="M27.500 17h3v8.500h-3z"/><path ${c("gold")} d="M18.500 15h21v3.200h-21zM27.700 4h2.600v11h-2.600z"/>`;
const SHIRT = `<path ${c("cloth")} d="M10 48c0-11 6-16 19-16s19 5 19 16z"/><path ${LINE} d="M24 33l5 6 5-6"/>`;
const CELL = `<path ${c("steel")} d="M0 0h60v46H0z"/><path ${LINE} style="stroke-width:.8;opacity:.6" d="M0 12h60M0 24h60M0 36h60M14 0v12M44 0v12M4 12v12M54 12v12M14 24v12M46 24v12"/>`;
const BARS = `<path fill="var(--art-ink)" stroke="none" d="M9 0h2.600v46H9zM21 0h2.600v46H21zM35 0h2.600v46H35zM47 0h2.600v46H47z"/>`;

const LOOKS = {
  ruler: (beard) => `${LAND}${BANNER}${LORD}${HAIR}${FACE}${beard}${EYES}${CROWN}`,
  commander: (beard) => `${LAND}${BANNER}${LORD}${COIF}${beard}${EYES}${HELM}`,
  captive: (beard) => `${CELL}${SHIRT}${HAIR}${FACE}${beard}${EYES}${FRINGE}${BARS}`,
};
/** Hair by the colours of the drawings; the last is for the old. */
const HAIRS = ["bark", "ink", "bay", "wood"], GREY = "white", GREY_FROM = 52;

/** Every face as a symbol, for the page's sprite. */
export const peopleSymbols = () => symbols(Object.fromEntries(Object.entries(LOOKS).flatMap(([look, draw]) => BEARDS.map((beard, i) => [`${look}_${i}`, draw(beard)]))));

/** A small number out of an id, always the same for the same id. */
const hash = (id) => [...String(id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

/**
 * The portrait of a lord. Decorative: his name stands beside it.
 * @param {{id: string, role: string, age?: number|null}} who
 * @param {{captive?: boolean, color?: string}} [o]  color: his realm's, if it is not set around the picture already
 */
export function personHtml({ id, role, age = null }, { captive = false, color = "" } = {}) {
  const h = hash(id), look = captive ? "captive" : role === "ruler" ? "ruler" : "commander";
  const hair = age !== null && age >= GREY_FROM ? GREY : HAIRS[Math.floor(h / BEARDS.length) % HAIRS.length];
  return pictureHtml(`${look}_${h % BEARDS.length}`, `--hair:var(--art-${hair})${/^#[0-9a-fA-F]{6}$/.test(color) ? `;--realm:${color}` : ""}`);
}
