import { pickLayout } from "./layout.js";
import { formatGameTime } from "./format.js";
import { createGame } from "../host/loadGame.js";
import { createLocalHost } from "../host/localHost.js";
import { mountMap } from "./map/mapView.js";
import { provinceInfo, provinceTooltipHtml } from "./panels/provinceInfo.js";
import { mountProvincePanel } from "./panels/provincePanel.js";
import { mountTooltip } from "./pc/tooltip.js";

const params = new URLSearchParams(location.search);

/** Read the browser environment and tag <body> with the chosen layout. */
function applyLayout() {
  const env = {
    width: window.innerWidth,
    finePointer: window.matchMedia("(pointer: fine)").matches,
  };
  const { layout, input } = pickLayout(env);
  document.body.dataset.layout = layout;
  document.body.dataset.input = input;
  document.getElementById("layout-info").textContent = `${layout === "pc" ? "PC" : "Mobile"} · ${input} · ${env.width}px`;
}

/** ?seed=123 for reproducible games (number or text); default 1. */
function seedFromUrl() {
  const raw = params.get("seed");
  if (!raw) return 1;
  return /^\d{1,15}$/.test(raw) ? Number(raw) : raw;
}

/**
 * Which map and scenario to open: ?map=<id>&scenario=<id>. The new-game screen (M12) will list
 * every map in /map; until then the dev build opens this one by default.
 */
const DEV_DEFAULT = { map: "europe", scenario: "1200" };

/** Start a single-player game with every realm run by bots (realm choice comes with M12). */
async function start() {
  const gameSeed = seedFromUrl();
  const debug = params.get("debug") === "1";
  const { engine, world, mapData, state } = await createGame(
    params.get("map") ?? DEV_DEFAULT.map, params.get("scenario") ?? DEV_DEFAULT.scenario, gameSeed);
  const host = createLocalHost({ engine, state });

  const mapEl = document.getElementById("map");
  const infoEl = document.getElementById("province-info");
  const describe = (id) => {
    if (!id) return "";
    const p = world.provinces[id];
    const owner = world.realms[host.getState().provinces[id]?.owner];
    return `${p.name} · ${owner?.name ?? "?"}${debug ? ` · ${id}` : ""}`;
  };
  let selected = null;
  const hint = () => (document.body.dataset.input === "touch"
    ? "Tap a province · drag to move · pinch or + / − to zoom"
    : "Click a province · drag or WASD to move · wheel or + / − to zoom");
  const showInfo = (hovered) => {
    infoEl.textContent = describe(hovered ?? selected) || hint();
  };
  const panel = mountProvincePanel(document.getElementById("province-panel"), {
    debug,
    onClose: () => map.select(null),
    onPick: (id) => { map.select(id); map.centerOn(id); },
  });
  /** Show the selected province in the panel (or close it). Cheap when nothing changed. */
  const refreshPanel = () => {
    const info = selected && provinceInfo(selected, { world, rules: engine.rules, view: host.getState() });
    if (info) panel.show(info); else panel.hide();
  };
  let hovered = null;
  /** Hover tooltip (mouse only): hidden over the selected province, which the panel already shows. */
  const refreshTooltip = () => {
    const info = hovered && hovered !== selected && provinceInfo(hovered, { world, rules: engine.rules, view: host.getState() });
    if (info) tooltip.show(provinceTooltipHtml(info)); else tooltip.hide();
  };
  const map = mountMap(mapEl, {
    mapData, world, view: host.getState(), debug,
    onHover: (id) => { hovered = id; showInfo(id); refreshTooltip(); },
    onSelect: (id) => { selected = id; showInfo(null); refreshPanel(); refreshTooltip(); },
  });
  const tooltip = mountTooltip(mapEl);
  // Esc closes the panel (GDD §21), except while typing.
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !panel.isOpen()) return;
    const t = e.target;
    if (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    map.select(null);
  });
  mapEl.removeAttribute("aria-busy");
  showInfo(null);
  startClock(host, engine, gameSeed, map, () => { refreshPanel(); refreshTooltip(); });
}

/** Show the game clock and keep the map in step with the state. */
function startClock(host, engine, gameSeed, map, onStateChange) {
  const speeds = engine.rules.time.gameSpeeds;
  const timeEl = document.getElementById("clock-time");
  const detailEl = document.getElementById("clock-detail");
  const pauseBtn = document.getElementById("btn-pause");
  const speedBtns = [...document.querySelectorAll("[data-speed]")];

  let last = null;
  function render() {
    const s = host.update();
    if (s !== last) { map.update(s); onStateChange(); last = s; }
    timeEl.textContent = formatGameTime(s.time);
    detailEl.textContent = `tick ${s.tick} · x${host.getSpeed()}${host.isPaused() ? " · paused" : ""} · seed ${gameSeed}`;
    pauseBtn.textContent = host.isPaused() ? "Resume" : "Pause";
    for (const b of speedBtns) b.setAttribute("aria-pressed", String(speeds[b.dataset.speed] === host.getSpeed()));
    requestAnimationFrame(render);
  }

  const togglePause = () => (host.isPaused() ? host.resume() : host.pause());
  pauseBtn.addEventListener("click", togglePause);
  for (const b of speedBtns) b.addEventListener("click", () => host.setSpeed(speeds[b.dataset.speed]));
  // Space pauses anywhere except in text fields; it must not also "press" a focused button.
  const isTyping = (el) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || isTyping(e.target)) return;
    e.preventDefault();
    if (!e.repeat) togglePause();
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space" && !isTyping(e.target)) e.preventDefault();
  });
  render();
}

applyLayout();
window.addEventListener("resize", applyLayout);
start().catch((err) => {
  document.getElementById("map").textContent = `The game failed to start: ${err.message}`;
  console.error(err);
});
