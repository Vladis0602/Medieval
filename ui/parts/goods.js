// Goods as icons with their names, wherever a realm's needs and plenty are listed (D-285).
import { esc, label } from "../html.js";
import { resourceIcon } from "./icons.js";

/** Goods as icons alone, in the order of the top bar, the name in the tooltip (D-287). @param {string[]} ids */
export const goodIconsHtml = (ids, none = "nothing") => (ids.length ? ids.map((id) => `<span class="good-item" data-hint="${esc(label(id))}">${resourceIcon(id)}<span class="sr-only">${esc(id)}</span></span>`).join(" ") : none);

/** Amounts of goods: the icon and the number. @param {Record<string, number>} goods @param {(n: number) => string} text */
export const amountsHtml = (goods, text) => Object.entries(goods).map(([id, n]) => `<span class="good-item" data-hint="${esc(label(id))}">${resourceIcon(id)}${text(n)}<span class="sr-only"> ${esc(id)}</span></span>`).join(" ");

/** @param {string[]} ids @param {string} [none]  what to say without any */
export const goodsHtml = (ids, none = "nothing") => (ids.length ? ids.map((id) => `<span class="good-item">${resourceIcon(id)}${esc(id)}</span>`).join(" ") : none);
