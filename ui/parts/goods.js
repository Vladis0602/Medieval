// Goods as icons with their names, wherever a realm's needs and plenty are listed (D-285).
import { esc } from "../html.js";
import { resourceIcon } from "./icons.js";

/** @param {string[]} ids @param {string} [none]  what to say without any */
export const goodsHtml = (ids, none = "nothing") => (ids.length ? ids.map((id) => `<span class="good-item">${resourceIcon(id)}${esc(id)}</span>`).join(" ") : none);
