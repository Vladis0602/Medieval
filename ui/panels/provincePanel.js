// Puts the province window on the page: at the left in the PC layout, a bottom sheet in the mobile
// layout (styles.css picks by body[data-layout]), and remembers how the player looks at it: the open
// tab (also for the next province), the picked building tile and what is unfolded. The content comes
// from provinceInfo.js, build.js and recruit.js.

import { goFrom } from "./outliner.js";
import { patchHtml } from "../dom/patch.js";
import { keepStep } from "../parts/stepper.js";
import { nextTab } from "../parts/window.js";
import { provincePanelHtml, provinceTabs } from "./provinceInfo.js";

/** A second Build click this soon is a double-click: the list has moved up, so it would order the
 *  next building. Not the browser's click count, which also counts quick separate taps. */
const DOUBLE_CLICK_MS = 300;

/**
 * @param {HTMLElement} el  the panel element (an <aside>, hidden while nothing is selected)
 * @param {object} opts
 * @param {() => void} opts.onClose             the close button
 * @param {(id: string) => void} opts.onPick     a neighbour in the Borders list
 * @param {(action: {type: "Build"|"BuildGreatWork"|"CancelGreatWork"|"Demolish"|"CancelConstruction"|"Recruit"|"CancelRecruitment"|"RaiseLevies"|"BuildShip"|"CancelShip"|"RaiseRealm"|"CaptureChoice", value: string}) => void} [opts.onAction]
 *   a Build, Demolish or Cancel button in the Build section, or a Recruit or Cancel button in the Recruit section
 * @param {(kind: string, id: string) => void} [opts.onGo]  the owner's Diplomacy button
 * @param {(id: string) => void} [opts.onPickArmy]  Select on an army in the Troops tab
 * @param {() => void} [opts.onView]  another tab, tile or fold: show the window again
 * @param {boolean} [opts.debug]
 */
export function mountProvincePanel(el, { onClose, onPick, onAction = () => {}, onPickArmy = () => {}, onGo = () => {}, onView = () => {}, debug = false }) {
  let html = "";
  let shownId = null;
  let shownTab = "";
  let tabs = [];
  /** The tab the player chose last; a province without it shows its Overview. */
  let wanted = "overview";
  let picked = null;
  let folds = {};
  /** The port chosen for new ships in this province, or null. */
  let port = null;
  let lastBuild = -Infinity;

  const toTop = () => { el.scrollTop = 0; const b = el.querySelector(".tab-body"); if (b) b.scrollTop = 0; };
  function openTab(id) {
    wanted = id;
    onView();
    toTop();
  }
  /** Pick a tile and bring what it offers into view (phones show only part of the tab). */
  function pick(id) {
    picked = id === "new" ? null : id;
    onView();
    el.querySelector("#fresh-detail, #build-detail, #recruit-detail")?.scrollIntoView({ block: "nearest" });
  }
  el.addEventListener("keydown", (e) => { // arrows on the tabs: change tab, don't move the map
    if (!(/** @type {HTMLElement} */ (e.target).matches('[role="tab"]')) || e.ctrlKey || e.metaKey || e.altKey) return;
    const to = nextTab(e.key, tabs, shownTab);
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    openTab(to);
    /** @type {HTMLElement} */ (el.querySelector(`#tab-${to}`)).focus();
  });
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b || !el.contains(b)) return;
    if (b.hasAttribute("data-close")) onClose();
    else if (b.dataset.step) onGo(...b.dataset.step.split(":"));
    else if (b.dataset.tab) openTab(b.dataset.tab);
    else if (b.dataset.slot) pick(b.dataset.slot);
    else if (b.dataset.port) { port = b.dataset.port; onView(); }
    else if (b.dataset.fold) { folds = { ...folds, [b.dataset.fold]: b.getAttribute("aria-expanded") !== "true" }; onView(); }
    else if (b.dataset.pickArmy) onPickArmy(b.dataset.pickArmy);
    else if (b.dataset.go) goFrom(b, onGo);
    else if (b.dataset.spy) onAction({ type: "Agent", value: b.dataset.spy });
    else if (b.dataset.capture) onAction({ type: "CaptureChoice", value: b.dataset.capture });
    else if (b.hasAttribute("data-sally")) onAction({ type: "Sally", value: "" });
    else if (b.dataset.province) onPick(b.dataset.province);
    else if (b.dataset.build) {
      const again = e.timeStamp - lastBuild < DOUBLE_CLICK_MS;
      lastBuild = e.timeStamp;
      if (!again) onAction({ type: "Build", value: b.dataset.build });
    }
    else if (b.dataset.great) onAction({ type: b.dataset.great, value: "" });
    else if (b.dataset.demolish) onAction({ type: "Demolish", value: b.dataset.demolish });
    else if (b.dataset.cancel) onAction({ type: "CancelConstruction", value: b.dataset.cancel });
    else if (b.dataset.recruit) onAction({ type: "Recruit", value: b.dataset.recruit });
    else if (b.dataset.raise) onAction({ type: "RaiseLevies", value: `${b.dataset.raise}:${b.dataset.count}` });
    else if (b.dataset.raiseRealm) onAction({ type: "RaiseRealm", value: b.dataset.raiseRealm });
    else if (b.dataset.ship) onAction({ type: "BuildShip", value: b.dataset.ship });
    else if (b.dataset.cancelShip) onAction({ type: "CancelShip", value: b.dataset.cancelShip });
    else if (b.dataset.cancelRecruit) onAction({ type: "CancelRecruitment", value: b.dataset.cancelRecruit });
  });

  return {
    openTab,
    /** The tab to show for this province. */
    tabFor: (own) => (own || wanted === "troops" ? wanted : "overview"),
    /** The picked tile (only in the province it was picked in) and the open folds. */
    view: (id) => ({ picked: id === shownId ? picked : null, folds: id === shownId ? folds : {}, port: id === shownId ? port : null }),
    /**
     * Show a province, or refresh it. A refresh changes only the texts and bars that differ
     * (ui/dom/patch.js), so clicks, focus and scroll survive while the game runs.
     * @param {import("./provinceInfo.js").ProvinceInfo} info
     * @param {{own: boolean, tab: string, content?: string, capture?: string, alert?: string}} parts
     *   see provincePanelHtml()
     */
    show(info, parts) {
      tabs = provinceTabs(info, parts.own);
      shownTab = parts.tab;
      const next = provincePanelHtml(info, { debug, ...parts });
      if (info.id !== shownId) keepStep(el, () => { el.innerHTML = next; }); else if (next !== html) patchHtml(el, next);
      html = next;
      if (info.id !== shownId) { shownId = info.id; picked = null; folds = {}; port = null; toTop(); }
      el.hidden = false;
    },
    hide() {
      el.hidden = true;
      el.innerHTML = "";
      html = "";
      shownId = null;
    },
    isOpen: () => !el.hidden,
  };
}
