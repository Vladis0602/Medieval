// The council's goals on screen (D-260): a short list in the overview (PC), the Realm tab (phone) and the
// advisor's window, and its switch in the menu. Which goals there are: ../goals.js.

import { dayOf, goalsNow } from "../goals.js";
import { MS_PER_DAY } from "../../engine/time.js";
import { esc, label } from "../html.js";
import { icon } from "../parts/icons.js";

const KEY = "medieval.goals";

const lastDay = (g) => Math.ceil(g.to / MS_PER_DAY);

/** What stands under a goal. @param {import("../goals.js").Goal} g */
function noteOf(g) {
  if (g.status === "met") return `Met on day ${dayOf(g.at)}`;
  const count = g.need > 1 ? `${g.have} of ${g.need} · ` : "";
  return `${count}${g.note || `${count ? "until" : "Until"} the end of day ${lastDay(g)}`}`;
}

/**
 * The goals of this season. A press on one leads where it can be met.
 * @param {import("../goals.js").Goal[]} goals
 * @param {{title?: string}} [o]  title: a class for the heading
 */
export function goalsHtml(goals, { title = "" } = {}) {
  if (!goals.length) return "";
  const rows = goals.map((g) => {
    const text = `${icon(g.status === "met" ? "star" : g.icon)}<span class="out-text"><strong>${esc(g.title)}</strong><span class="muted">${esc(noteOf(g))}</span></span>`;
    return `<li data-key="goal-${esc(g.id)}" class="goal is-${g.status}">${g.status === "open" ? `<button type="button" class="out-row" data-go="${g.go.kind}:${esc(g.go.id)}">${text}</button>` : `<div class="out-row">${text}</div>`}</li>`;
  }).join("");
  return `<section class="goals" data-key="goals"><h3${title ? ` class="${title}"` : ""}>Council goals for ${esc(label(goals[0].season))}</h3><ul class="plain">${rows}</ul></section>`;
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/**
 * @param {{btn: HTMLElement, ctx: () => import("../goals.js").Ctx, onMet: (title: string) => void, storage?: Pick<Storage, "getItem"|"setItem">|null}} o
 *   btn: the switch in the menu; onMet: tell the player at once
 */
export function mountGoals({ btn, ctx, onMet, storage = safeStorage() }) {
  let on = true;
  try { on = storage?.getItem(KEY) !== "off"; } catch { /* unreadable: on */ }
  const metNow = () => goalsNow(ctx()).filter((g) => g.status === "met");
  /** Goals the player has been told of; those met before the page opened are old news. */
  const told = new Set(metNow().map((g) => g.id));
  const show = () => btn.setAttribute("aria-pressed", String(on));
  btn.addEventListener("click", () => {
    on = !on;
    try { storage?.setItem(KEY, on ? "on" : "off"); } catch { /* full or refused: only for now */ }
    show();
  });
  show();
  return {
    isOn: () => on,
    /** The list for a window; "" when switched off. */
    html: (o) => (on ? goalsHtml(goalsNow(ctx()), o) : ""),
    refresh() {
      for (const g of metNow()) if (!told.has(g.id)) { told.add(g.id); if (on) onMet(g.title); }
    },
  };
}
