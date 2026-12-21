// Updates a piece of the page in place (M5.5, D-104). Panels build their whole HTML as a string;
// replacing innerHTML while the game runs would swap a button away between mouse down and mouse up,
// so the click is lost, and drop keyboard focus. patchHtml() compares the new HTML with what is on
// the page and changes only the texts and attributes that differ.
//
// Elements that do something are matched by identity (keyOf): a button only ever stays the same
// button, never becomes one with another order under the pointer. The rest are matched by tag and
// class, in order.

const ELEMENT = 1;

/** The data-* attributes of an element as one string: for a button, the order it gives (not its hint, which may change). */
function dataKey(el) {
  return [...el.attributes].filter((a) => a.name.startsWith("data-") && a.name !== "data-hint").map((a) => `${a.name}=${a.value}`).sort().join("&");
}

/** The first button inside an element, depth first, or null. */
function firstButton(el) {
  for (const c of el.childNodes) {
    if (c.nodeType !== ELEMENT) continue;
    const b = c.nodeName === "BUTTON" ? c : firstButton(c);
    if (b) return b;
  }
  return null;
}

/** What makes a node "the same one" in the next version. List items are known by their button. */
function keyOf(node) {
  if (node.nodeType !== ELEMENT) return `#${node.nodeType}`;
  const id = node.getAttribute("id");
  if (id) return `${node.nodeName}#${id}`;
  const button = node.nodeName === "LI" ? firstButton(node) : null;
  const data = dataKey(button ?? node);
  return data ? `${node.nodeName}[${data}]` : `${node.nodeName}.${node.getAttribute("class") ?? ""}`;
}

function patchAttributes(from, to) {
  for (const { name } of [...from.attributes]) if (to.getAttribute(name) === null) from.removeAttribute(name);
  for (const { name, value } of [...to.attributes]) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
}

/**
 * Make `from`'s children equal to `to`'s, keeping every node that is still there. Nodes that stay
 * in the same order are never moved (moving a node also loses its click). Uses nodes out of `to`.
 * @param {Node} from  on the page
 * @param {Node} to    the new version, not on the page
 */
export function patchChildren(from, to) {
  const old = new Map();
  for (const n of [...from.childNodes]) {
    const k = keyOf(n);
    if (!old.has(k)) old.set(k, []);
    old.get(k).push(n);
  }
  const plan = [...to.childNodes].map((next) => ({ next, kept: old.get(keyOf(next))?.shift() ?? null }));
  for (const gone of old.values()) for (const n of gone) from.removeChild(n); // first, so the rest needn't move
  let at = from.firstChild;
  for (const { next, kept } of plan) {
    if (!kept) { from.insertBefore(next, at); continue; }
    if (kept === at) at = at.nextSibling; else from.insertBefore(kept, at);
    if (kept.nodeType === ELEMENT) { patchAttributes(kept, next); patchChildren(kept, next); }
    else if (kept.nodeValue !== next.nodeValue) kept.nodeValue = next.nodeValue;
  }
}

/**
 * Show this HTML in an element, changing only what differs.
 * @param {HTMLElement} el
 * @param {string} html
 */
export function patchHtml(el, html) {
  const t = el.ownerDocument.createElement("template");
  t.innerHTML = html;
  patchChildren(el, t.content);
}
