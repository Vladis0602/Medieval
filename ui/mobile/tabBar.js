// The phone layout's bottom tabs (M5.5, U11, D-112): Map, Realm, Armies, News and Menu. Realm
// has the lists of the outliner and the pages of the realm (D-133, D-145); Armies opens its list;
// News and Menu open their own windows.

import { patchHtml } from "../dom/patch.js";
import { windowHead } from "../parts/window.js";
import { pageTabsHtml, REALM_PAGES, realmPageHtml } from "../panels/realmPages.js";
import { goFrom, outlinerHtml, outlinerInfo } from "../panels/outliner.js";

const LISTS = { realm: { title: "Your realm", sections: ["crisis", "unrest", "wars", "work", "provinces"] }, armies: { title: "Armies", sections: ["armies", "fleets", "recruits"] } };

const PAGES = [{ id: "affairs", name: "Affairs" }, ...REALM_PAGES];

/**
 * @param {object} o
 * @param {HTMLElement} o.bar        the tabs, buttons with data-nav
 * @param {HTMLElement} o.sheetEl    the sheet of the lists (hidden)
 * @param {() => any} o.ctx
 * @param {() => {army: string|null, province: string|null}} o.view
 * @param {(kind: string, id: string) => void} o.onGo
 * @param {(b: HTMLElement) => boolean} [o.onPress]  a button at court that is no link; true if handled
 * @param {() => string} [o.goals]  the council's goals, above the affairs of the realm
 * @param {() => void} o.clearMap    close the province sheet and the army bar
 * @param {{news: {el: HTMLElement, toggle: (show?: boolean) => void}, menu: {el: HTMLElement, toggle: (show?: boolean) => void}}} o.windows
 */
export function mountTabBar({ bar, sheetEl, ctx, view, onGo, onPress = () => false, goals = () => "", clearMap, windows }) {
  /** @type {null|"realm"|"armies"} */
  let list = null;
  let page = "affairs";
  let html = "";

  function refresh() {
    if (!list) return;
    const { title, sections } = LISTS[list];
    const next = `${windowHead({ titleId: "realm-sheet-title", title, closeLabel: "Close the list" })}${list === "realm" ? pageTabsHtml(PAGES, page, ctx()) : ""}<div class="sheet-body">${
      list === "realm" && page !== "affairs" ? realmPageHtml(page, ctx(), view()) : (list === "realm" ? goals() : "") + outlinerHtml(outlinerInfo(ctx()), { ...view(), sections, foldable: false })}</div>`;
    if (next === html) return;
    html = next;
    patchHtml(sheetEl, next);
  }
  function sync() {
    const on = !windows.menu.el.hidden ? "menu" : !windows.news.el.hidden ? "news" : list ?? "map";
    for (const b of bar.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.nav === on));
  }
  function show(next) {
    const changed = next !== list;
    list = next;
    sheetEl.hidden = !next;
    refresh();
    if (changed && next) sheetEl.querySelector(".sheet-body").scrollTop = 0;
    sync();
  }

  function turnTo(next) {
    page = next;
    refresh();
    sheetEl.querySelector(".sheet-body").scrollTop = 0;
  }

  bar.addEventListener("click", (e) => {
    const to = /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (e.target).closest("button"))?.dataset.nav;
    if (!to) return;
    if (to === "news" || to === "menu") { show(null); windows[to].toggle(); return; }
    windows.news.toggle(false);
    windows.menu.toggle(false);
    clearMap();
    show(to === "map" || to === list ? null : /** @type {any} */ (to));
  });
  sheetEl.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    if (b.hasAttribute("data-close")) show(null);
    else if (b.dataset.page) turnTo(b.dataset.page);
    else if (!onPress(b)) goFrom(b, onGo);
    else if (b.dataset.works?.startsWith("pick:")) sheetEl.querySelector("#works-list")?.scrollIntoView({ block: "start" }); // below the tiles, out of sight
  });
  // News and Menu also open and close by themselves.
  const watch = new MutationObserver(sync);
  for (const w of [windows.news, windows.menu]) watch.observe(w.el, { attributes: true, attributeFilter: ["hidden"] });
  sync();
  return {
    refresh,
    /** A page of the realm, at one of its sections ("captives"). */
    openPage(next, section = "") {
      windows.news.toggle(false);
      windows.menu.toggle(false);
      clearMap();
      show("realm");
      turnTo(next);
      if (section) sheetEl.querySelector(`#court-${section}`)?.scrollIntoView({ block: "start" });
    },
    close: () => { if (list) show(null); },
  };
}
