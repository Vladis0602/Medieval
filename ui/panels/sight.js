// How well the player sees a province, in words (M9, GDD §5a, D-136). The levels come from the
// view (engine/vision.js); a state without them (the debug full map) is seen everywhere.

import { armiesHidden } from "../../engine/index.js";
import { armyName, companies } from "../map/armies.js";
import { roughHours } from "./routePreview.js";
import { MS_PER_HOUR } from "../../engine/time.js";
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

/**
 * An army the player lost sight of, in words (D-137), or null.
 * @param {string|null} id  its army id
 * @param {{world: any, view: any}} ctx
 */
export function lastSeenInfo(id, { world, view }) {
  const s = id ? view.lastSeen?.[id] : null;
  if (!s) return null;
  const n = companies(s);
  const place = world.provinces[s.province]?.name ?? s.province;
  return {
    id, province: s.province, name: armyName(s), owner: s.owner, ownerName: world.realms[s.owner]?.name ?? s.owner,
    size: n === null ? roughArmy(s) : `${n} ${n === 1 ? "company" : "companies"}`,
    place: s.leg ? `on the road to ${place}` : `in ${place}`, ago: `${roughHours((view.time - s.at) / MS_PER_HOUR)} ago`,
  };
}

/** Every army last seen in a province. */
export const lastSeenIn = (pid, ctx) => Object.values(ctx.view.lastSeen ?? {}).filter((s) => s.province === pid).map((s) => lastSeenInfo(s.id, ctx));

/** The tooltip of such a marker. */
export const lastSeenTipHtml = (s) => `<strong>${esc(s.name)}</strong> <span class="muted">${esc(s.ownerName)}</span><br>${esc(s.size)}, last seen ${esc(s.place)} ${esc(s.ago)}<p class="tip-note muted">It may have moved on since.</p>`;
