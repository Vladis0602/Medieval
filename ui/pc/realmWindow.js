// The window of the realm on a PC (M8, D-133, D-145): it takes the province window's place, opened by
// the shield in the top bar or C. Its tabs are the pages of ui/panels/realmPages.js.

import { patchHtml } from "../dom/patch.js";
import { windowHead } from "../parts/window.js";
import { courtInfo, realmNumbersHtml } from "../panels/court.js";
import { pageTabsHtml, REALM_PAGES, realmPageHtml } from "../panels/realmPages.js";
import { goFrom } from "../panels/outliner.js";

/**
 * @param {HTMLElement} el
 * @param {{name: string, ctx: () => any, view: () => any, onGo: (kind: string, id: string) => void, onPress: (b: HTMLElement) => boolean, onToggle: (open: boolean) => void}} o
 */
export function mountRealmWindow(el, { name, ctx, view, onGo, onPress, onToggle }) {
  let html = "";
  let page = REALM_PAGES[0].id;
  function refresh() {
    if (el.hidden) return;
    const now = ctx();
    const next = `<div class="province-head">${windowHead({ titleId: "realm-window-title", title: name, closeLabel: "Close the window of your realm" })}${realmNumbersHtml(courtInfo(now))}</div>
${pageTabsHtml(REALM_PAGES, page, now)}<div class="tab-body" role="tabpanel">${realmPageHtml(page, now, view())}</div>`;
    if (next === html) return;
    html = next;
    patchHtml(el, next);
  }
  function turnTo(next) {
    const changed = next !== page;
    page = next;
    refresh();
    if (changed) el.querySelector(".tab-body")?.scrollTo(0, 0);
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
    if (b.hasAttribute("data-close")) toggle(false);
    else if (b.dataset.page) turnTo(b.dataset.page);
    else if (!onPress(b)) goFrom(b, onGo);
  });
  return {
    refresh, toggle, isOpen: () => !el.hidden,
    /** Open one of the pages, at a section ("captives"). */
    open(next, section = "") { toggle(true); turnTo(next); if (section) toggle(true, section); },
    /** Open a page, or close the window if it shows it already (the hotkeys). */
    flip(next) { if (!el.hidden && page === next) toggle(false); else { toggle(true); turnTo(next); } },
  };
}
