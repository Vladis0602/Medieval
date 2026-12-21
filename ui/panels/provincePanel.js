// Puts the province panel on the page: a side panel in the PC layout, a bottom sheet in the
// mobile layout (styles.css picks by body[data-layout]). The content comes from provinceInfo.js.

import { provincePanelHtml } from "./provinceInfo.js";

/**
 * @param {HTMLElement} el  the panel element (an <aside>, hidden while nothing is selected)
 * @param {object} opts
 * @param {() => void} opts.onClose             the close button
 * @param {(id: string) => void} opts.onPick     a neighbour in the Borders list
 * @param {(action: {type: "Build"|"Demolish"|"CancelConstruction"|"Recruit"|"CancelRecruitment", value: string}) => void} [opts.onAction]
 *   a Build, Demolish or Cancel button in the Build section, or a Recruit or Cancel button in the Recruit section
 * @param {boolean} [opts.debug]
 */
export function mountProvincePanel(el, { onClose, onPick, onAction = () => {}, debug = false }) {
  let html = "";
  let shownId = null;
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b || !el.contains(b)) return;
    if (b.hasAttribute("data-close")) onClose();
    else if (b.dataset.province) onPick(b.dataset.province);
    else if (b.dataset.build) onAction({ type: "Build", value: b.dataset.build });
    else if (b.dataset.demolish) onAction({ type: "Demolish", value: b.dataset.demolish });
    else if (b.dataset.cancel) onAction({ type: "CancelConstruction", value: b.dataset.cancel });
    else if (b.dataset.recruit) onAction({ type: "Recruit", value: b.dataset.recruit });
    else if (b.dataset.cancelRecruit) onAction({ type: "CancelRecruitment", value: b.dataset.cancelRecruit });
  });

  return {
    /**
     * Show a province, or refresh it. The DOM is only touched when the content changed, so this
     * is cheap to call on every state change and keeps focus and scroll while the game runs.
     * @param {import("./provinceInfo.js").ProvinceInfo} info
     * @param {string} [build]  the Build section's HTML, for the player's own provinces
     */
    show(info, build = "") {
      const next = provincePanelHtml(info, { debug, build });
      if (next !== html) { el.innerHTML = next; html = next; }
      if (info.id !== shownId) { el.scrollTop = 0; shownId = info.id; }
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
