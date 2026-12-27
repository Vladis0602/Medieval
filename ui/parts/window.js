// Shared building blocks for panels and windows (M5.5, D-105): the header with a title and a close
// button, and a row of tabs. Pure HTML builders; the panel that uses them handles the clicks.

import { esc } from "../html.js";
import { icon } from "./icons.js";

/**
 * A window's header. The close button carries data-close.
 * @param {object} o
 * @param {string} o.titleId     id of the heading, for aria-labelledby
 * @param {string} o.title       plain text
 * @param {string} [o.note]      plain text, small, beside the title
 * @param {string} [o.below]     HTML under the title
 * @param {string} [o.tools]     HTML before the close button
 * @param {string} o.closeLabel  what the close button says to screen readers
 */
export function windowHead({ titleId, title, note = "", below = "", tools = "", closeLabel }) {
  return `<header class="window-head">
<div class="window-title"><h2 id="${esc(titleId)}">${esc(title)}${note ? ` <span class="muted note">${esc(note)}</span>` : ""}</h2>${below}</div>
<div class="window-tools">${tools}<button type="button" class="btn btn-secondary btn-icon" data-close aria-label="${esc(closeLabel)}" data-hint="Close (Esc)">${icon("close")}</button></div>
</header>`;
}

/**
 * A row of tabs. Buttons carry data-tab; the panel shows the content of the active one.
 * @param {{id: string, name: string}[]} tabs
 * @param {string} active  id of the open tab
 * @param {string} name    what the row is for, for screen readers
 */
export function tabsHtml(tabs, active, name) {
  return `<div class="tabs" role="tablist" aria-label="${esc(name)}">${tabs.map((t) =>
    `<button type="button" class="tab" role="tab" id="tab-${esc(t.id)}" data-tab="${esc(t.id)}" aria-controls="tab-body" aria-selected="${t.id === active}" tabindex="${t.id === active ? 0 : -1}">${esc(t.name)}</button>`).join("")}</div>`;
}

/**
 * A list folded behind a button that carries data-fold="<id>". Not <details>: the panel is patched
 * while the game runs, which would close it again.
 * @param {string} id
 * @param {string} title  plain text
 * @param {boolean} open
 * @param {string} inner  HTML, only put on the page while open
 */
export function foldHtml(id, title, open, inner) {
  return `<button type="button" class="fold" data-fold="${esc(id)}" aria-expanded="${open}">${icon("chevron")}${esc(title)}</button>${open ? inner : ""}`;
}

/**
 * The tab the arrow keys, Home and End move to, or null for other keys.
 * @param {string} key
 * @param {{id: string}[]} tabs
 * @param {string} active
 */
export function nextTab(key, tabs, active) {
  const i = tabs.findIndex((t) => t.id === active);
  const n = tabs.length;
  const to = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[key];
  return to === undefined ? null : tabs[to].id;
}
