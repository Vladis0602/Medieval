// A window of its own over everything else, the start screen and the match alike: the browser's own dialog (D-348).

/**
 * Open one. Anything in it with data-close closes it, and so does Esc.
 * @param {{titleId: string, html: string, cls?: string, lightClose?: boolean, onClose?: () => void}} o
 *   titleId: the element that names it; lightClose: a click beside the window closes it too
 * @returns {HTMLDialogElement}
 */
export function openDialog({ titleId, html, cls = "", lightClose = false, onClose = () => {} }, page = document) {
  const el = page.createElement("dialog");
  el.className = `dialog ${cls}`.trim();
  el.setAttribute("aria-labelledby", titleId);
  el.innerHTML = html;
  page.body.append(el);
  el.addEventListener("keydown", (e) => e.stopPropagation()); // the game's own keys rest meanwhile
  el.addEventListener("click", (e) => { if ((lightClose && e.target === el) || /** @type {HTMLElement} */ (e.target).closest("[data-close]")) el.close(); });
  el.addEventListener("close", () => { el.remove(); onClose(); });
  el.showModal();
  return el;
}
