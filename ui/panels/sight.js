// How well the player sees a province, in words (M9, GDD §5a, D-136). The levels come from the
// view (engine/vision.js); a state without them (the debug full map) is seen everywhere.

import { armiesHidden } from "../../engine/index.js";
import { icon } from "../parts/icons.js";
import { esc, label } from "../html.js";

const HOW = "An army of yours in the province shows everything, and so does light cavalry in the province next to it.";

/**
 * @param {string} pid
 * @param {{world: any, rules: any, view: any}} ctx
 * @returns {null|{level: "rough"|"none", blind: boolean, title: string, text: string, how: string}}
 *   null when nothing is hidden; blind: even an army there wouldn't show
 */
export function sightInfo(pid, { world, rules, view }) {
  const level = view.sight?.[pid];
  if (level !== "rough" && level !== "none") return null;
  const blind = armiesHidden(rules, world, view, pid);
  return {
    level, blind, how: HOW,
    title: level === "none" ? "Out of sight" : "Seen from a distance",
    text: level === "none" ? "You know only its owner and fort. Armies there are hidden from you."
      : blind ? `Its ${label(world.provinces[pid].terrain).toLowerCase()} hides any army there.`
        : "You see armies there and their rough size, but not a garrison.",
  };
}

/** The Overview's section about it, or "". */
export function sightHtml(s) {
  return s ? `<section class="sight-note"><p>${icon("eye")} <strong>${s.title}.</strong> ${esc(s.text)}</p><p class="muted">${s.how}</p></section>` : "";
}

/** An army whose units can't be counted: "Medium army", or "" when they can. */
export const roughArmy = (a) => (a.units === null ? `${label(a.size)} army` : "");
