// Small helpers for building HTML strings.

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Escape text for HTML (all names come from data files, but never trust them as markup). */
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);

/** "middle_eastern" → "Middle eastern". */
export const label = (id) => {
  const s = String(id).replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** A realm's colour if it is a plain #rrggbb, safe to put into markup; else `other`. */
export const hexColor = (color, other = null) => (/^#[0-9a-fA-F]{6}$/.test(color ?? "") ? color : other);
/** The colour of a realm that has none. */
export const NO_COLOR = "#888888";
