// How much of the map the windows cover, and how far it may be pulled past its edge because of them (D-106).

import { remPx } from "./textSize.js";

/** A phone held sideways: windows open at the side (ui/layout.js). */
export const sideways = () => document.body.dataset.sheets === "side";

/** How much of the map the windows cover: the army bar its bottom, the province window its left
 *  and the list of the realm its right on a PC. On a phone only one sheet shows: at the bottom, or at
 *  the left when it is held sideways. */
export function coveredBy(panelEl, courtEl, barEl, listEl, sheetEl, mapEl) {
  const m = mapEl.getBoundingClientRect();
  const rect = (el) => (el.hidden ? null : el.getBoundingClientRect());
  const b = rect(barEl);
  let p = rect(panelEl);
  if (document.body.dataset.layout === "mobile") {
    const s = b ?? p ?? rect(sheetEl);
    return !s ? {} : sideways() ? { left: s.right - m.left } : { bottom: m.bottom - s.top };
  }
  p ??= rect(courtEl);
  const list = listEl.getBoundingClientRect();
  const open = list.height > LIST_FOLDED_PX;
  return { ...(p && { left: p.right - m.left }), ...(b && { bottom: m.bottom - b.top }), ...(open && { right: m.right - list.left }) };
}

/** Width of the province window with its margin on a PC (theme.css --window-w): it grows with the text (D-323). */
export const windowPx = () => remPx(24.5) + 12;
/** Up to this height the list of the realm is only its folded title. */
const LIST_FOLDED_PX = 60;
/** Width of that list with its margin on a PC (theme.css --list-w). */
const listPx = () => remPx(15.25) + 20;
/** Height of the army bar with its margin on a PC. */
const BAR_PX = 210;
/** Width of a phone's window when it is held sideways. */
const SIDE_PX = 340;
/** Where windows open: the map can be pulled that far past its edge (D-106). */
export const windowRoom = (mapHeight) => (document.body.dataset.layout === "mobile" ? (sideways() ? { left: SIDE_PX } : { bottom: mapHeight / 2 }) : { left: windowPx(), bottom: BAR_PX, right: listPx() });
