// Larger text (D-323): a switch in the menu, kept in the browser. Text and windows are measured in rem
// (theme.css), so everything on screen but the map grows with it.

const KEY = "medieval.text";

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

const isLarge = (storage) => { try { return storage?.getItem(KEY) === "large"; } catch { return false; } };

/** Set the page to the size the player chose, before anything is drawn. */
export function applyTextSize(storage = safeStorage()) {
  document.documentElement.dataset.text = isLarge(storage) ? "large" : "normal";
}

/** @param {HTMLElement} btn  the switch in the menu */
export function mountTextSize(btn, storage = safeStorage()) {
  const show = () => btn.setAttribute("aria-pressed", String(document.documentElement.dataset.text === "large"));
  btn.addEventListener("click", () => {
    const next = document.documentElement.dataset.text === "large" ? "normal" : "large";
    document.documentElement.dataset.text = next;
    try { storage?.setItem(KEY, next); } catch { /* full or refused: only for now */ }
    show();
  });
  show();
}

/** Pixels of a length in rem, now. */
export const remPx = (rem) => rem * parseFloat(getComputedStyle(document.documentElement).fontSize);
