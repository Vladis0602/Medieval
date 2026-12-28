// The window of the chronicle (D-257): a page to turn for every day of the match. What it says: ../chronicle.js.

import { chronicleDays, dayPage, reignPage } from "../chronicle.js";
import { patchHtml } from "../dom/patch.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { landPictureHtml, sceneHtml } from "../parts/pictures.js";
import { windowHead } from "../parts/window.js";

/** @param {number} n  the page: a day, or the one after the last day for the whole reign @param {import("../chronicle.js").Ctx} ctx */
export function chronicleHtml(n, ctx) {
  const { days, over } = chronicleDays(ctx), last = days + Number(over), page = n > days ? reignPage(ctx) : dayPage(n, ctx);
  const name = (i) => (i > days ? "The whole reign" : `Day ${i}`);
  const turn = (to, cls, text) => `<button type="button" class="btn btn-secondary ${cls}" data-page="${to}"${to < 1 || to > last ? " disabled" : ""}>${text}</button>`;
  return `${windowHead({ titleId: "chronicle-title", title: page.title, note: page.note, closeLabel: "Close the chronicle" })}
${page.scene ? sceneHtml(/** @type {any} */ (page.scene)) : page.land ? landPictureHtml(page.land) : ""}
<p class="chronicle-text">${page.own.map(esc).join(" ")}</p>
${page.battles.length ? `<div class="btn-row">${page.battles.map((b) => `<button type="button" class="btn btn-secondary" data-battle="${esc(b.id)}">${icon("swords")} ${esc(b.text)}</button>`).join("")}</div>` : ""}
${page.others.length ? `<h3>From other lands</h3><p class="chronicle-other">${page.others.map(esc).join(" ")}</p>` : ""}
<p class="chronicle-standing">${icon("crown")} ${esc(page.standing)}</p>
<nav class="chronicle-turn" aria-label="Pages of the chronicle">${turn(n - 1, "", `${icon("chevron", { cls: "back" })} ${n > 1 ? name(n - 1) : "Before"}`)}<span class="muted">${n} of ${last}</span>${turn(n + 1, "", `${n < last ? name(n + 1) : "Next"} ${icon("chevron")}`)}</nav>`;
}

/**
 * @param {{el: HTMLElement, btn: HTMLElement, ctx: () => import("../chronicle.js").Ctx, onOpen: () => void, onReport: (eventId: string) => void}} o
 *   btn: the menu's button; onOpen: close whatever it would cover
 */
export function mountChronicle({ el, btn, ctx, onOpen, onReport }) {
  let page = 1, back = null, seen = null; // back: what had the focus before; seen: the log as last drawn
  const draw = () => { const c = ctx(); seen = c.state.events.length; patchHtml(el, chronicleHtml(page, c)); };
  const latest = () => { const { days, over } = chronicleDays(ctx()); return days + Number(over); };
  const toggle = (show = el.hidden) => {
    if (show === !el.hidden) return;
    if (show) { back = document.activeElement; page = latest(); onOpen(); draw(); }
    el.hidden = !show;
    if (show) { el.focus(); el.scrollTop = 0; } else if (back instanceof HTMLElement && back.isConnected) back.focus();
  };
  const turn = (to) => {
    if (to < 1 || to > latest()) return;
    page = to;
    draw();
    el.scrollTop = 0;
  };
  btn.addEventListener("click", () => toggle(true));
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (b?.hasAttribute("data-close")) toggle(false);
    else if (b?.dataset.battle) onReport(b.dataset.battle);
    else if (b?.dataset.page) turn(Number(b.dataset.page));
  });
  window.addEventListener("keydown", (e) => {
    if (el.hidden) return;
    if (e.key === "Escape") { e.stopImmediatePropagation(); toggle(false); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopImmediatePropagation(); turn(page + (e.key === "ArrowLeft" ? -1 : 1)); }
  }, { capture: true });
  return {
    toggle, close: () => toggle(false),
    /** Call when the state changed: the open page goes on being written. */
    refresh: () => { if (!el.hidden && ctx().state.events.length !== seen) draw(); },
  };
}
