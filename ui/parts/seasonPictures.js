// The four seasons as small drawings (D-285), in the style of the troops' portraits.
import { c, LINE, pictureHtml, symbols } from "./ink.js";

const sky = (ground) => `<path ${c("sky")} stroke="none" d="M0 0h60v46H0z"/><path ${c(ground)} d="M-2 36c20-7 44-7 64 0v12H-2z"/>`;
const TRUNK = `<path ${c("bark")} d="M18 38l2-14-6-6 2-1 5 4 1-8h2l0 9 5-4 1.500 1.500-6 6 1.500 12.500z"/>`;
const crown = (colour) => `<path ${c(colour)} d="M8 21c-3-6 2-10 5-10 1-6 15-7 17-1 6 0 8 7 4 11-3 5-8 4-10 2-4 3-12 4-16-2z"/>`;
const dots = (colour, at) => at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.600" ${c(colour)} style="stroke-width:.7"/>`).join("");
const sheaf = (x, y) => `<path ${c("gold")} d="M${x - 5} ${y - 12}c4 3 6 3 10 0l-3 7 3.500 6h-11l3.500-6z"/><path ${LINE} d="M${x - 2.500} ${y - 5}h5"/>`;

const SEASONS = {
  spring: `${sky("green")}${TRUNK}${crown("light")}${dots("red", [[13, 15], [20, 11], [27, 14], [31, 19], [18, 19]])}<path ${LINE} d="M43 42v-6M51 43v-5M36 43v-4"/>${dots("red", [[43, 35], [36, 38]])}${dots("gold", [[51, 37]])}<path ${LINE} d="M40 14c2-3 4-3 5 0 1-3 3-3 5 0"/>`,
  summer: `${sky("green")}<circle cx="46" cy="12" r="5.500" ${c("gold")}/><path ${LINE} d="M46 2.500v2M46 19.500v2M36.500 12h2M53.500 12h2M39.500 5.500l1.500 1.500M52.500 5.500L51 7M39.500 18.500l1.500-1.500M52.500 18.500L51 17"/>${TRUNK}${crown("green")}`,
  autumn: `${sky("hill")}${TRUNK}${crown("wood")}${dots("red", [[34, 27], [9, 29], [29, 33]])}${sheaf(42, 41)}${sheaf(53, 43)}`,
  winter: `${sky("white")}<path ${c("bark")} d="M18 38l2-14-9-8 1.500-1.500 7 5L18 9l2-.5 2 7 3-8 2 .5-2 11 7-5 1.500 1.500-9 8 1.500 14.500z"/>${dots("white", [[8, 8], [36, 7], [44, 15], [53, 6], [51, 24], [40, 28], [5, 24]])}<path ${c("white")} d="M41 40c-4-1-4-8 1-9-1-6 7-6 6 0 5 1 5 8 1 9z"/><path ${LINE} d="M44 27.500v.5M46.500 27.500v.5"/>`,
};

const ID = "season_";
export const seasonSymbols = () => symbols(Object.fromEntries(Object.entries(SEASONS).map(([id, d]) => [ID + id, d])));
/** The picture of a season, or nothing. @param {string|undefined} season */
export const seasonHtml = (season) => pictureHtml(season && Object.hasOwn(SEASONS, season) ? ID + season : "");
