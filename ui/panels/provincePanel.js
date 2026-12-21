// Puts the province panel on the page: a side panel in the PC layout, a bottom sheet in the
// mobile layout (styles.css picks by body[data-layout]). The content comes from provinceInfo.js.

import { patchHtml } from "../dom/patch.js";
import { provincePanelHtml } from "./provinceInfo.js";

/**
 * @param {HTMLElement} el  the panel element (an <aside>, hidden while nothing is selected)
 * @param {object} opts
 * @param {() => void} opts.onClose             the close button
 * @param {(id: string) => void} opts.onPick     a neighbour in the Borders list
 * @param {(action: {type: "Build"|"Demolish"|"CancelConstruction"|"Recruit"|"CancelRecruitment"|"Move"|"Redirect"|"Halt"|"Pillage"|"StopPillage"|"CaptureChoice", value: string}) => void} [opts.onAction]
 *   a Build, Demolish or Cancel button in the Build section, or a Recruit or Cancel button in the Recruit section
 *   a Move or Redirect button in the army section carries its target as its value (a province id, or "road:" + roadKey);
 *   Halt stops the selected army; Pillage / StopPillage switch its raiding stance (D-099)
 * @param {() => void} [opts.onDeselectArmy]  the army section's ×
 * @param {boolean} [opts.debug]
 */
export function mountProvincePanel(el, { onClose, onPick, onAction = () => {}, onDeselectArmy = () => {}, debug = false }) {
  let html = "";
  let shownId = null;
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b || !el.contains(b)) return;
    if (b.hasAttribute("data-close")) onClose();
    else if (b.hasAttribute("data-deselect-army")) onDeselectArmy();
    else if (b.hasAttribute("data-halt")) onAction({ type: "Halt", value: "" });
    else if (b.dataset.raid) onAction({ type: b.dataset.raid, value: "" });
    else if (b.dataset.standing) onAction({ type: b.dataset.standing === "set" ? "SetStandingOrder" : "ClearStandingOrder", value: b.dataset.target ?? "" });
    else if (b.dataset.capture) onAction({ type: "CaptureChoice", value: b.dataset.capture });
    else if (b.dataset.move) onAction({ type: b.dataset.move, value: b.dataset.target });
    else if (b.dataset.province) onPick(b.dataset.province);
    else if (b.dataset.build) onAction({ type: "Build", value: b.dataset.build });
    else if (b.dataset.demolish) onAction({ type: "Demolish", value: b.dataset.demolish });
    else if (b.dataset.cancel) onAction({ type: "CancelConstruction", value: b.dataset.cancel });
    else if (b.dataset.recruit) onAction({ type: "Recruit", value: b.dataset.recruit });
    else if (b.dataset.cancelRecruit) onAction({ type: "CancelRecruitment", value: b.dataset.cancelRecruit });
  });

  return {
    /**
     * Show a province, or refresh it. A refresh changes only the texts and bars that differ
     * (ui/dom/patch.js), so clicks, focus and scroll survive while the game runs.
     * @param {import("./provinceInfo.js").ProvinceInfo} info
     * @param {string} [build]  the Build section's HTML, for the player's own provinces
     * @param {string} [top]    the selected army's section, above the province
     * @param {string} [capture] the occupation and capture section (D-098)
     */
    show(info, build = "", top = "", capture = "") {
      const next = provincePanelHtml(info, { debug, build, top, capture });
      if (info.id !== shownId) el.innerHTML = next; else if (next !== html) patchHtml(el, next);
      html = next;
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
