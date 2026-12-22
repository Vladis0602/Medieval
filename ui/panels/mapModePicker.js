// The map mode button and its window with the legend (M5.5, U8, D-110). The button sits above the
// zoom buttons and shows the mode in use. modesHtml() is pure.

import { patchHtml } from "../dom/patch.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { MODES, mapMode } from "../map/mapModes.js";

/** Titles over the legend that need one. */
const LEGEND_TITLES = { economy: "Output per hour, in gold", resources: "Main resource", supply: "Your companies each province can feed now" };

/**
 * @param {string} mode
 * @param {{color: string, text: string}[]} legend
 */
export function modesHtml(mode, legend) {
  const buttons = MODES.map((m) => `<button type="button" class="mode" data-mode="${m.id}" aria-pressed="${m.id === mode}">${icon(m.icon)}<span>${esc(m.name)}</span></button>`).join("");
  const rows = legend.map((l) => `<li><span class="swatch" style="background:${l.color}"></span>${esc(l.text)}</li>`).join("");
  return `<div class="mode-list" role="group" aria-label="Map mode">${buttons}</div>${rows
    ? `<div class="legend">${LEGEND_TITLES[mode] ? `<p class="muted">${LEGEND_TITLES[mode]}</p>` : ""}<ul class="plain">${rows}</ul></div>` : ""}`;
}

/**
 * @param {object} o
 * @param {HTMLElement} o.el        the window (hidden)
 * @param {HTMLElement} o.controls  the zoom buttons' box: the mode button goes on top
 * @param {any} o.map
 * @param {() => import("../map/mapModes.js").ModeContext} o.ctx
 */
export function mountMapModes({ el, controls, map, ctx }) {
  let mode = MODES[0].id;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn-secondary btn-icon mode-btn";
  btn.setAttribute("aria-controls", el.id);
  controls.prepend(btn);

  const render = () => {
    const m = MODES.find((x) => x.id === mode);
    btn.innerHTML = icon(mode === MODES[0].id ? "layers" : m.icon);
    btn.dataset.hint = `Map mode: ${m.name} (V)`;
    btn.setAttribute("aria-label", `Map mode: ${m.name}`);
    btn.setAttribute("aria-expanded", String(!el.hidden));
    btn.classList.toggle("is-on", mode !== MODES[0].id);
    if (!el.hidden) patchHtml(el, modesHtml(mode, mapMode(mode, ctx()).legend));
  };
  const set = (next) => {
    mode = next;
    map.setFills(mode === MODES[0].id ? null : (state) => mapMode(mode, { ...ctx(), state }).fills);
    render();
  };
  const toggle = (show = el.hidden) => { el.hidden = !show; render(); };
  btn.addEventListener("click", () => toggle());
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button[data-mode]");
    if (b) set(/** @type {HTMLElement} */ (b).dataset.mode);
  });
  render();
  return {
    /** The next mode (hotkey V); the window opens to show what the colours mean. */
    next() { el.hidden = false; set(MODES[(MODES.findIndex((m) => m.id === mode) + 1) % MODES.length].id); },
    refresh: () => set(mode),
    isOpen: () => !el.hidden,
    close: () => toggle(false),
  };
}
