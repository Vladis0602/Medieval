// Pictures of the buildings (D-282), drawn like the portraits of the troops: ink and flat colour. Stand-ins until
// the painted pictures are made (docs/PICTURES.md). Forts look different at every level.

import { c, horse, LAND, LINE, pictureHtml, SEA, symbols, WAVES } from "./ink.js";

const fill = (colour, d) => `<path ${c(colour)} d="${d}"/>`;
const flat = (colour, d) => `<path ${c(colour)} stroke="none" d="${d}"/>`;
const line = (d) => `<path ${LINE} d="${d}"/>`;
const thin = (d) => `<path ${LINE} style="stroke-width:.8" d="${d}"/>`;
const dark = (d) => `<path fill="var(--art-ink)" stroke="none" d="${d}"/>`;
const disc = (colour, x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" ${c(colour)}/>`;

/** A house seen from its gable; y: its foot. */
const gable = (x, y, w, wall, roof, body, cover) => fill(body, `M${x} ${y}v${-wall}l${w / 2} ${-roof} ${w / 2} ${roof}v${wall}z`)
  + fill(cover, `M${x - 2.5} ${y - wall + 1.5}L${x + w / 2} ${y - wall - roof - 2.5}l${w / 2 + 2.5} ${roof + 4}-2 2L${x + w / 2} ${y - wall - roof + 1.5}l${-w / 2 - 0.5} ${roof + 2}z`);
/** A house seen from its long side. */
const long = (x, y, w, wall, roof, body, cover) => fill(body, `M${x} ${y}v${-wall}h${w}v${wall}z`) + fill(cover, `M${x - 3} ${y - wall}l5 ${-roof}h${w - 4}l5 ${roof}z`);
const wheel = (x, y, r) => disc("wood", x, y, r) + thin(`M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}`) + disc("bark", x, y, 1.4);
const sack = (x, y) => fill("light", `M${x} ${y}c-3-4-2-9 2-11l-1-3h6l-1 3c4 2 5 7 2 11z`) + thin(`M${x + 2} ${y - 11}h4`);
const tree = (x, y) => fill("bark", `M${x - 1.3} ${y}v-7h2.6v7z`) + fill("green", `M${x} ${y - 26}c5 3 8 9 7 15-1 5-13 5-14 0-1-6 2-12 7-15z`);
const flag = (x, y) => line(`M${x} ${y}v-10`) + fill("red", `M${x} ${y - 10}l8 2.200-8 2.800z`);
/** A stone wall or tower with battlements; y: its foot. */
function stone(x, y, w, h, teeth, colour = "steel") {
  const t = w / (2 * teeth - 1), top = Array.from({ length: teeth }, (_, i) => `h${t}${i < teeth - 1 ? `v3h${t}v-3` : ""}`).join("");
  return fill(colour, `M${x} ${y}V${y - h}${top}V${y}z`);
}
const slit = (x, y) => dark(`M${x - 0.8} ${y}h1.6v5h-1.6z`);
const arch = (x, y, w, h) => dark(`M${x} ${y}v${-h}c0-${w * 0.7} ${w}-${w * 0.7} ${w} 0v${h}z`);
/** Pointed logs side by side. */
const logs = (x, y, n, h, w = 4) => Array.from({ length: n }, (_, i) => fill("wood", `M${x + i * w} ${y}v${-h}l${w / 2}-3.500 ${w / 2} 3.500v${h}z`)).join("");
const COURSES = (x, y, w) => thin(`M${x} ${y}h${w * 0.3}M${x + w * 0.5} ${y + 5}h${w * 0.35}M${x + w * 0.1} ${y + 10}h${w * 0.3}`);
const SHEAF = fill("gold", "M41 43l3-10c-4-3-6-9-5-15l4 5 1-8 4 6 4-6 1 8 4-5c1 6-1 12-5 15l3 10z") + fill("bark", "M43.500 31.500h9v3h-9z") + thin("M44 23l2 8M48 22v9M52 23l-2 8M46 35l-1 7M48 35v7M50 35l1 7");

const PICTURES = {
  farmland: LAND + gable(5, 27, 17, 9, 8, "light", "red") + fill("bark", "M11 27v-7h5v7z") + flat("gold", "M0 27h60v19H0z") + line("M0 27h60")
    + thin("M4 46l8-19M15 46l5-19M27 46l1-19M38 46l-2-19") + SHEAF,
  lumber_camp: LAND + tree(9, 30) + tree(20, 27) + tree(52, 30) + [[8, 40], [18, 40], [28, 40], [13, 32], [23, 32], [18, 24]].map(([x, y]) => disc("wood", x, y, 5) + thin(`M${x - 2.4} ${y}a2.400 2.400 0 1 0 4.800 0a2.400 2.400 0 1 0-4.800 0`)).join("")
    + fill("bark", "M36 45l1.500-9h14l1.500 9z") + `<ellipse cx="44.500" cy="36" rx="7" ry="2.500" ${c("wood")}/>` + `<g transform="rotate(12 44 35)">${fill("wood", "M43 35V9h2.600v26z")}${fill("steel", "M42 11h5c3-1 5-2 6-4v15c-1-2-3-4-6-4h-5z")}</g>`,
  mine: LAND + fill("hide", "M-2 42C4 18 14 5 29 4c15 0 27 14 33 38z") + thin("M10 25l5-6M46 18l5 7M23 9l5-1") + arch(17, 41, 19, 15) + fill("wood", "M14 42V20h4v22zM35 42V20h4v22zM11 16h31v5H11z")
    + fill("bark", "M37 31h18l-3 9H40z") + fill("steel", "M38 31c1-4 4-3 5-5 3 0 3 2 5 2 3 0 4 1 5 3z") + wheel(42, 41, 3) + wheel(50, 41, 3),
  horse_pastures: LAND + tree(8, 34) + `<g transform="translate(-18 -5) scale(1.08)">${horse("bay", "ink")}</g>` + fill("wood", "M-1 32h62v3.500H-1zM-1 40h62v3.500H-1zM3 28h4v19H3zM45 28h4v19h-4z"),
  market_town: LAND + gable(1, 35, 17, 15, 11, "light", "red") + gable(42, 35, 17, 13, 12, "cloth", "blue") + thin("M9.500 17v18M1 25h17M50.500 18v17M42 27h17")
    + fill("wood", "M13 46V21h2.500v25zM44.500 46V21H47v25z") + fill("white", "M12 13h36l5 11H7z") + flat("red", "M19 13.600h6l-1.500 10h-8zM31 13.600h6l3 10h-7.500zM43 13.600h4.600l4.600 10H47z")
    + line("M12 13h36l5 11c-2 3-5 3-7.700 0-2.500 3-5 3-7.600 0-2.600 3-5 3-7.700 0-2.600 3-5 3-7.700 0-2.500 3-5 3-7.600 0-2.700 3-5.700 3-7.700 0z") + fill("bark", "M10 36h40v10H10z")
    + [[16, "red"], [21, "red"], [26, "green"], [31, "green"], [39, "gold"], [44, "gold"]].map(([x, k]) => disc(k, x, 34.5, 2.6)).join(""),
  trading_post: LAND + long(28, 33, 27, 11, 11, "light", "bark") + thin("M34 22v11M41 22v11M48 22v11") + fill("bark", "M5 32h33l-2 7H8z") + fill("white", "M6 32C4 20 8 13 13 13h17c5 0 9 7 7 19z")
    + thin("M13 13c-3 6-3 13-1 19M21.500 13v19M30 13c3 6 3 13 1 19") + wheel(13, 40, 5) + wheel(31, 40, 5) + fill("wood", "M41 45V35c4-2 8-2 12 0v10c-4 2-8 2-12 0z") + thin("M40.500 38c4 1.500 9 1.500 13 0M40.500 42.500c4 1.500 9 1.500 13 0"),
  port: SEA + fill("wood", "M42 34V4h2.500v30z") + fill("light", "M29 9h29c2 5 2 10 0 15H29c2-5 2-10 0-15z") + fill("red", "M40 9h8c2 5 2 10 0 15h-8c2-5 2-10 0-15z") + fill("bark", "M27 28c6 3 22 3 34-1-1 7-4 12-9 14H35c-4-2-7-7-8-13z") + line("M31 33h26") + WAVES
    + fill("steel", "M-2 30h24v18H-2z") + thin("M-1 36h22M-1 42h22M7 30v6M15 36v6M6 42v4") + fill("wood", "M6 30V8h3.500v22z") + fill("wood", "M5 11L24 3l1.200 2.500L6 14z") + line("M23 5v12") + fill("red", "M19 17h8v7h-8z") + line("M23 17v7"),
  church: LAND + long(22, 40, 32, 15, 11, "white", "blue") + stone(9, 40, 14, 22, 1, "white") + fill("blue", "M7 18.500L16 8l9 10.500z") + `<path ${LINE} style="stroke:var(--art-gold);stroke-width:2" d="M16 8V1.500M13.500 4h5"/>` + arch(13.500, 27, 5, 4) + arch(13, 40, 6, 6)
    + arch(29, 36, 4, 5) + arch(37, 36, 4, 5) + arch(45, 36, 4, 5),
  granary: LAND + long(10, 34, 30, 15, 13, "wood", "cloth") + thin("M10 24h30M10 29h30M15 9l-4 10M23 7l-1 12M31 7l1 12M36 9l4 10") + fill("bark", "M20 34V22h9v12z") + thin("M20 28h9") + fill("steel", "M9 42l2-6H8v-2.500h8V36h-3l2 6zM24 42l1-6h-3v-2.500h8V36h-3l1 6zM35 42l2-6h-3v-2.500h8V36h-3l2 6z")
    + sack(42, 45) + sack(50, 44) + sack(46, 36),
  road: LAND + flat("hill", "M0 24c14-7 40-8 60-1v23H0z") + line("M0 24c14-7 40-8 60-1") + tree(8, 30) + tree(51, 33) + stone(28, 20, 5, 9, 2) + stone(36, 20, 5, 9, 2) + stone(31, 20, 7, 6, 2)
    + fill("steel", "M12 46c2-8 21-10 20-15-1-4-7-5-1-11h4c-3 5 7 6 8 11 1 6-4 9-3 15z") + thin("M19 42h7M30 43h7M25 37h6M34 38h6M32 32h4M39 33h2M31 27h4"),
  training_grounds: LAND + logs(-2, 34, 16, 10) + line("M0 29h62") + fill("wood", "M27.500 46V20h4v26zM11 21.500h37v3.500H11z") + fill("cloth", "M21 19h17l-1.500 18h-14z") + thin("M22 30h15M25 21l2 7M33 21l-2 7") + disc("cloth", 29.5, 13, 5.5) + fill("steel", "M22.500 12.500C22.500 7 25.500 4 29.500 4s7 3 7 8.500z")
    + fill("red", "M5 17h13v9c0 5-3 8-6.500 10C8 34 5 31 5 26z") + line("M11.500 17v19M5 24h13") + `<g transform="rotate(14 50 30)">${fill("steel", "M48.500 32V9l1.700-4 1.700 4v23z")}${fill("gold", "M45 32h10.500v2.600H45z")}${fill("bark", "M49 34.600h2.500v6H49z")}</g>`,
  shipyard: SEA + flat("hill", "M0 33h60v13H0z") + flat("sea", "M0 30h60v5H0z") + line("M0 30h60M0 35h60") + fill("bark", "M5 17c5 8 13 10 24 10s20-3 26-11c2 11-3 20-11 23H16C8 35 4 27 5 17z") + line("M7 25c13 8 34 8 46-1M9 32c13 5 29 5 41 0")
    + fill("wood", "M16 23l-2-14h3l2 15zM24 25l-1-15h3l1 15.500zM33 25.500l1-15.500h3l-1 15zM41 24l2-15h3l-2 13.500z") + fill("wood", "M10 45l4-9h3l-2 9zM45 45l-2-9h3l4 9zM22 39h16v3H22zM27 42h6v4h-6z") + fill("wood", "M52 45L58 8h2.500v37z"),
  archery_range: LAND + tree(7, 33) + tree(53, 32) + fill("wood", "M17 45l8-32h3l-7 32zM43 45L35 13h-3l7 32z") + disc("light", 30, 23, 17) + disc("red", 30, 23, 12.5) + disc("light", 30, 23, 8) + disc("gold", 30, 23, 3.6)
    + `<path ${LINE} style="stroke-width:1.800" d="M31 23l15-9M26 28l13-13"/>` + fill("white", "M46 14l2-5 5-2-1 5-4 3.500zM39 15l1-5 5-3v5l-4 4z"),
  stables: LAND + fill("wood", "M5 43V17h50v26z") + thin("M5 23h50M5 30h50M5 37h50") + fill("cloth", "M1 18L10 4h40l9 14z") + thin("M12 5l-5 12M21 5l-2 12M30 5v12M39 5l2 12M48 5l5 12") + dark("M11 43V22h17v21zM35 43V22h15v21z")
    + `<g transform="translate(-6 11) scale(.62)" stroke-width="1.800">${horse("bay", "hide")}</g>` + fill("bark", "M10 33h19v10H10zM34 22h17v21H34z") + line("M10 33l19 10M29 33L10 43M34 22l17 21M51 22L34 43"),
  siege_workshop: LAND + fill("wood", "M4 45V16h3.500v29zM52.500 45V16H56v29z") + fill("hide", "M-1 18L9 4h42l10 14z") + thin("M12 5L7 17M30 4v13M48 5l5 12") + fill("bark", "M12 33h37v5H12z") + fill("wood", "M29 34l7-15h3l3 15h-3l-2.500-9L32 34z") + fill("wood", "M15 30l25-9 1 3-25 9z")
    + fill("steel", "M11 28c-1-4 5-6 7-3l1 4c-3 3-7 2-8-1z") + wheel(19, 39, 6) + wheel(42, 39, 6),
  fort_1: LAND + flag(30, 14) + gable(21, 28, 18, 6, 8, "light", "bark") + logs(0, 41, 15, 17) + line("M0 30h20M40 30h20") + fill("bark", "M20 42V23h20v19z") + thin("M25 23v19M30 23v19M35 23v19M20 29h20M20 37h20") + fill("wood", "M17 43V18h4v25zM39 43V18h4v25z"),
  fort_2: LAND + fill("green", "M6 43c6-5 9-19 15-21h20c6 2 8 16 14 21z") + logs(18, 25, 6, 5, 4.2) + fill("wood", "M23 22V9h15v13z") + thin("M23 14h15M28 9v13M33 9v13") + flag(30.500, 12) + fill("bark", "M20 11l10.500-5L41 11z") + logs(17, 27, 7, 3, 3.9)
    + fill("bark", "M29 27h5l6 18H27z") + thin("M29.500 31h6M29 36h8M28 41h10") + logs(-1, 45, 6, 7) + logs(41, 45, 5, 7),
  fort_3: LAND + flag(30, 13) + stone(16, 42, 28, 30, 4) + stone(11, 42, 9, 34, 2) + stone(40, 42, 9, 34, 2) + COURSES(22, 18, 17) + slit(15.5, 14) + slit(44.5, 14) + slit(15.5, 27) + slit(44.5, 27) + arch(24, 25, 4, 3) + arch(32, 25, 4, 3) + arch(26, 42, 8, 6),
  fort_4: LAND + flag(30, 13) + stone(22, 32, 16, 20, 3) + stone(10, 34, 40, 15, 8, "white") + stone(9, 34, 9, 22, 2, "white") + stone(42, 34, 9, 22, 2, "white") + slit(13.5, 18) + slit(46.5, 18) + stone(0, 45, 60, 12, 12) + stone(-3, 45, 10, 18, 2) + stone(53, 45, 10, 18, 2)
    + stone(19, 45, 8, 17, 2) + stone(33, 45, 8, 17, 2) + arch(27.500, 45, 5, 6) + slit(23, 33) + slit(37, 33) + thin("M9 39h7M44 40h6"),
  border_1: LAND + flag(37, 12) + fill("cloth", "M-1 45c14-2 20-8 24-14h5c-2 7-6 12-12 15z") + fill("wood", "M27 44l3-22h2.500L30 44zM47 44l-3-22h-2.500L44 44z") + line("M29 40l15-15M45 40L31 25") + fill("wood", "M25 24V13h24v11z") + thin("M31 13v11M37 13v11M43 13v11") + fill("bark", "M22 14L37 6l15 8z") + logs(17, 45, 10, 7, 4),
  border_2: LAND + fill("cloth", "M-1 45c10-1 16-4 19-9h6c-1 5-4 8-8 10z") + flag(33, 12) + stone(20, 41, 26, 15, 1) + COURSES(22, 31, 20) + arch(29, 41, 8, 7) + fill("wood", "M16 27V14h34v13z") + thin("M16 18.500h34M16 23h34") + dark("M21 19h5v2.500h-5zM30.500 19h5v2.500h-5zM40 19h5v2.500h-5z")
    + fill("bark", "M13 15l7-8h26l7 8z") + logs(-1, 45, 5, 8) + logs(47, 45, 4, 8),
  border_3: LAND + fill("cloth", "M-1 45c8-1 12-3 14-6h7c-1 4-3 6-6 7z") + flag(36, 12) + stone(26, 42, 20, 30, 3) + slit(36, 18) + slit(31, 26) + slit(41, 26) + thin("M28 23h5M39 33h5M28 35h4") + stone(11, 44, 48, 13, 7) + thin("M14 38h7M22 41h5M46 38h7") + arch(32, 44, 8, 6),
};

/** Every picture as a symbol, for the page's sprite. */
export const buildingSymbols = () => symbols(PICTURES);

const LEVELS = { fortifications: "fort_", borderFort: "border_" };

/** The picture of a building, "" if there is none. Forts, also on the borders, show the level asked for. @param {string} id @param {number} [level] */
export function buildingPictureHtml(id, level = 1) {
  const own = Object.hasOwn(LEVELS, id) ? `${LEVELS[id]}${Math.max(1, level)}` : id;
  return pictureHtml(Object.hasOwn(PICTURES, own) ? own : undefined);
}
