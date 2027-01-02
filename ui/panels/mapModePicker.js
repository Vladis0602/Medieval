// The map mode button and its window with the legend (M5.5, U8, D-110). The button sits above the
// zoom buttons and shows the mode in use. modesHtml() is pure.

import { patchHtml } from "../dom/patch.js";
import { esc } from "../html.js";
import { icon } from "../parts/icons.js";
import { MODES, mapMode } from "../map/mapModes.js";

/** Titles over the legend that need one. */
const LEGEND_TITLES = { economy: "Output per hour, in gold", resources: "Main resource", supply: "Companies each province can feed now. Select an army to see where it would starve", armies: "Strength the selected army would lose there now, from hunger and weather", morale: "Morale. A Church helps most where it is low" };

/** What can be drawn at the provinces, whatever the mode (D-169, D-274). */
const MARKS = [{ id: "resources", name: "Main resource", icon: "gold" }, { id: "buildings", name: "Fort and buildings", icon: "castle" }, { id: "battles", name: "Old battlefields", icon: "swords" }];
const STORE = "medieval.mapMarks";
/** Which of them the player wants: kept in the browser, like the hints. */
const readMarks = () => { const all = Object.fromEntries(MARKS.map((m) => [m.id, true])); try { return { ...all, ...JSON.parse(localStorage.getItem(STORE) ?? "{}") }; } catch { return all; } };

/**
 * @param {string} mode
 * @param {{color: string, text: string}[]} legend
 * @param {Record<string, boolean>} [marks]
 * @param {boolean} [armies]  the colours are about the selected armies
 */
export function modesHtml(mode, legend, marks = {}, armies = false) {
  const title = LEGEND_TITLES[armies ? "armies" : mode];
  const buttons = MODES.map((m) => `<button type="button" class="mode" data-mode="${m.id}" aria-pressed="${m.id === mode}">${icon(m.icon)}<span>${esc(m.name)}</span></button>`).join("");
  const rows = legend.map((l) => `<li><span class="swatch" style="background:${l.color}"></span>${esc(l.text)}</li>`).join("");
  return `<div class="mode-list" role="group" aria-label="Map mode">${buttons}</div>${rows
    ? `<div class="legend">${title ? `<p class="muted">${title}</p>` : ""}<ul class="plain">${rows}</ul></div>` : ""}
<div class="marks" role="group" aria-label="Shown on the map"><p class="muted">Shown on the map, closer in</p>${MARKS.map((m) =>
  `<button type="button" class="menu-row switch" data-mark="${m.id}" aria-pressed="${marks[m.id] !== false}"><span>${icon(m.icon)} ${m.name}</span></button>`).join("")}</div>`;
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
  let marks = readMarks();
  map.setBadges(marks);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn-secondary btn-icon mode-btn";
  btn.setAttribute("aria-controls", el.id);
  controls.prepend(btn);
  const clear = document.createElement("button"); // buildings and old battlefields at once, for a calmer map (D-274)
  clear.type = "button";
  clear.className = "btn btn-secondary btn-icon mode-btn marks-btn";
  clear.innerHTML = icon("castle");
  controls.prepend(clear);
  const EXTRAS = ["buildings", "battles"];
  const extrasOn = () => EXTRAS.some((id) => marks[id]);

  const render = () => {
    const m = MODES.find((x) => x.id === mode);
    btn.innerHTML = icon(mode === MODES[0].id ? "layers" : m.icon);
    btn.dataset.hint = `Map mode: ${m.name} (V)`;
    btn.setAttribute("aria-label", `Map mode: ${m.name}`);
    btn.setAttribute("aria-expanded", String(!el.hidden));
    btn.classList.toggle("is-on", mode !== MODES[0].id);
    const label = extrasOn() ? "Hide buildings and old battlefields" : "Show buildings and old battlefields";
    clear.dataset.hint = `${label} (X)`;
    clear.setAttribute("aria-label", label);
    clear.classList.toggle("is-off", !extrasOn());
    if (!el.hidden) { const m = mapMode(mode, ctx()); patchHtml(el, modesHtml(mode, m.legend, marks, m.armies)); }
  };
  const showMarks = (next) => {
    marks = { ...marks, ...next };
    map.setBadges(marks);
    try { localStorage.setItem(STORE, JSON.stringify(marks)); } catch { /* not kept: this browser allows no storage */ }
    render();
  };
  /** Buildings and battlefields: off if any of them is shown, else on (the button, and hotkey X). */
  const flipExtras = () => { const on = !extrasOn(); showMarks(Object.fromEntries(EXTRAS.map((id) => [id, on]))); };
  clear.addEventListener("click", flipExtras);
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
    const mark = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest("button[data-mark]"))?.dataset.mark;
    if (mark) showMarks({ [mark]: !marks[mark] });
  });
  render();
  let followed = "";
  return {
    /** Other armies are selected: the supply mode is about them. */
    follow(ids) {
      const key = ids.join();
      if (key === followed) return;
      followed = key;
      if (mode === "supply") set(mode);
    },
    /** The next mode (hotkey V); the window opens to show what the colours mean. */
    next() { el.hidden = false; set(MODES[(MODES.findIndex((m) => m.id === mode) + 1) % MODES.length].id); },
    flipExtras,
    refresh: () => set(mode),
    isOpen: () => !el.hidden,
    close: () => toggle(false),
  };
}
