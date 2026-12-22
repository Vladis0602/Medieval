// The window of the realm on a PC (M8, D-133): it takes the province window's place, opened by the
// shield in the top bar or C. What it shows is the court (ui/panels/court.js).

import { patchHtml } from "../dom/patch.js";
import { windowHead } from "../parts/window.js";
import { courtHtml, courtInfo, realmNumbersHtml } from "../panels/court.js";
import { goFrom } from "../panels/outliner.js";

/**
 * @param {HTMLElement} el
 * @param {{name: string, ctx: () => any, view: () => any, onGo: (kind: string, id: string) => void, onPress: (b: HTMLElement) => boolean, onToggle: (open: boolean) => void}} o
 */
export function mountRealmWindow(el, { name, ctx, view, onGo, onPress, onToggle }) {
  let html = "";
  function refresh() {
    if (el.hidden) return;
    const info = courtInfo(ctx());
    const next = `<div class="province-head">${windowHead({ titleId: "realm-window-title", title: name, closeLabel: "Close the window of your realm" })}${realmNumbersHtml(info)}</div>
<div class="tab-body">${courtHtml(info, view())}</div>`;
    if (next === html) return;
    html = next;
    patchHtml(el, next);
  }
  function toggle(show = el.hidden, section = "") {
    if (show !== !el.hidden) {
      if (show) onToggle(true); // the province window makes room first
      el.hidden = !show;
      if (!show) onToggle(false);
    }
    refresh();
    if (show && section) el.querySelector(`#court-${section}`)?.scrollIntoView({ block: "start" });
  }
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) toggle(false); else if (!onPress(b)) goFrom(b, onGo);
  });
  return { refresh, toggle, isOpen: () => !el.hidden };
}
