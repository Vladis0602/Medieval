// Starts the game page: reads the URL, creates the match and connects the parts. The parts live in
// ui/selection.js, orders.js, windows.js, clock.js, map/, panels/ and notifications/.

import { pickLayout } from "./layout.js";
import { esc } from "./html.js";
import { iconSprite } from "./parts/icons.js";
import { loadWorld } from "../host/loadGame.js";
import { createEngine } from "../engine/index.js";
import { createLocalHost } from "../host/localHost.js";
import { pointSide } from "../engine/roads.js";
import { mountMap } from "./map/mapView.js";
import { createSelection } from "./selection.js";
import { createOrders } from "./orders.js";
import { mountWindows } from "./windows.js";
import { startClock } from "./clock.js";
import { mountMenu } from "./menu.js";
import { onHotkey } from "./keys.js";
import { mountRealmOverview } from "./panels/realmOverview.js";
import { mountNotifications } from "./notifications/view.js";

const params = new URLSearchParams(location.search);

/**
 * Which map and scenario to open: ?map=<id>&scenario=<id>. The new-game screen (M12) will list
 * every map in /map; until then the dev build opens this one by default.
 */
const DEV_DEFAULT = { map: "europe", scenario: "1200" };
const PLAYER_ID = "player_1";

/** Read the browser environment and tag <body> with the chosen layout. */
function applyLayout() {
  const env = {
    width: window.innerWidth,
    finePointer: window.matchMedia("(pointer: fine)").matches,
  };
  const { layout, input } = pickLayout(env);
  document.body.dataset.layout = layout;
  document.body.dataset.input = input;
  const info = document.getElementById("layout-info"); // only with ?debug=1
  if (info) info.textContent = `${layout === "pc" ? "PC" : "Mobile"} · ${input} · ${env.width}px`;
}

/** ?seed=123 for reproducible games (number or text); default 1. */
function seedFromUrl() {
  const raw = params.get("seed");
  if (!raw) return 1;
  return /^\d{1,15}$/.test(raw) ? Number(raw) : raw;
}

/** The realm to play: ?realm=<id> if it is playable, else the scenario's first playable realm. */
function pickRealm(world) {
  const playable = world.realmIds.filter((id) => world.realms[id].playable);
  const wanted = params.get("realm");
  return playable.includes(wanted) ? wanted : playable[0];
}

/**
 * "Playing as" picker (until the new-game screen, M12): changing it restarts the game as that
 * realm by reloading with ?realm=<id>; the other URL options are kept.
 */
function mountRealmPicker(world, realmId) {
  const sel = /** @type {HTMLSelectElement} */ (document.getElementById("realm-select"));
  sel.innerHTML = world.realmIds.filter((id) => world.realms[id].playable)
    .map((id) => `<option value="${esc(id)}"${id === realmId ? " selected" : ""}>${esc(world.realms[id].name)}</option>`).join("");
  sel.addEventListener("change", () => {
    const next = new URLSearchParams(location.search);
    next.set("realm", sel.value);
    location.search = next.toString();
  });
}

/** The shield and name of the player's realm in the top bar; pressing it goes to the capital. */
function mountRealmButton(realm, onPress) {
  const btn = document.getElementById("btn-realm");
  if (/^#[0-9a-fA-F]{6}$/.test(realm.color ?? "")) btn.style.setProperty("--realm", realm.color);
  document.getElementById("realm-name").textContent = realm.name;
  btn.title = `${realm.name}: go to your capital`;
  btn.addEventListener("click", onPress);
}

/** How much of the map the province window covers: its left on a PC, its bottom on a phone. */
function coveredBy(panelEl, mapEl) {
  if (panelEl.hidden) return {};
  const p = panelEl.getBoundingClientRect(), m = mapEl.getBoundingClientRect();
  return document.body.dataset.layout === "mobile" ? { bottom: m.bottom - p.top } : { left: p.right - m.left };
}

/** Width of the province window with its margin on a PC (styles.css .side-panel). */
const WINDOW_PX = 384;
/** Where the province window opens: the map can be pulled that far past its edge (D-106). */
const windowRoom = (mapEl) => (document.body.dataset.layout === "mobile" ? { bottom: mapEl.clientHeight / 2 } : { left: WINDOW_PX });

/** Start a single-player game: the player commands one realm, bots the others. */
async function start() {
  const gameSeed = seedFromUrl();
  const debug = params.get("debug") === "1";
  const { rules, world, mapData } = await loadWorld(params.get("map") ?? DEV_DEFAULT.map, params.get("scenario") ?? DEV_DEFAULT.scenario);
  const realmId = pickRealm(world);
  const engine = createEngine(rules, { world });
  const host = createLocalHost({ engine, state: engine.createGame({ gameSeed, players: [{ id: PLAYER_ID, realmId }] }) });
  mountRealmPicker(world, realmId);

  const mapEl = document.getElementById("map");
  const panelEl = document.getElementById("province-panel");
  const selection = createSelection();
  const orders = createOrders({ host, playerId: PLAYER_ID, selection, onDone: () => windows.refresh() });
  const ownArmy = () => {
    const a = selection.army && host.getState().armies[selection.army];
    return a && a.owner === realmId ? a : null;
  };
  const deselectArmy = () => { selection.dropArmy(); map.selectArmy(null); orders.clearNotice("army"); windows.refresh(); };
  const goTo = (id) => { map.select(id); map.centerOn(id); };

  const map = mountMap(mapEl, {
    mapData, world, view: host.getState(), debug, playerRealm: realmId,
    room: () => windowRoom(mapEl),
    openingPad: document.body.dataset.layout === "mobile" ? {} : { left: WINDOW_PX },
    onHover: (id) => { selection.hovered = id; windows.refreshTooltip(); },
    onSelect: (id) => {
      selection.province = id;
      selection.roadTarget = null;
      orders.clearNotice();
      if (!id && selection.army) { selection.army = null; map.selectArmy(null); } // sea or off-map clears both
      windows.refresh();
      map.setPadding(coveredBy(panelEl, mapEl));
      if (id) map.reveal(id);
    },
    // An army marker: select it and show its province with the army section on top.
    onSelectArmy: (id) => {
      const a = host.getState().armies[id];
      if (!a) return;
      selection.army = id;
      map.selectArmy(id);
      map.select(a.move ? a.move.leg.a : a.location);
    },
    // Right-click (PC): march the selected own army to a province or a road point; nothing without one.
    onCommand: (target) => { if (ownArmy()) orders.march(target); },
    // With an army selected, the mouse over a road previews holding it (D-097).
    onHoverRoad: (road) => { selection.hoveredRoad = road; windows.refreshTooltip(); },
    // A click or tap on a road with an army selected: aim at that point; the panel shows its
    // province with a "Move here" for the road (mobile: then press Move).
    onTapRoad: (road) => {
      map.select(pointSide(road));
      if (!ownArmy()) return;
      selection.roadTarget = road;
      windows.refresh();
    },
  });
  const windows = mountWindows({
    world, engine, host, playerId: PLAYER_ID, realmId, debug, selection, orders, map, mapEl,
    actions: { onClose: () => map.select(null), onDeselectArmy: deselectArmy, onPick: goTo, onAction: ({ type, value }) => orders.button(type, value) },
  });

  mountRealmButton(world.realms[realmId], () => { const c = host.getState().realms[realmId].capital; if (c) goTo(c); });
  // The window can grow, shrink or change place while it is open.
  const covered = new ResizeObserver(() => map.setPadding(coveredBy(panelEl, mapEl)));
  covered.observe(panelEl);
  covered.observe(mapEl);

  // Mounted before the other hotkeys: Esc closes the menu first.
  const menu = mountMenu({ debug, onOpen: () => notices.toggleLog(false) });

  // Esc closes the panel; B jumps to its Build section and R to Recruit (GDD §21); H halts, P raids.
  onHotkey((key) => {
    if (!windows.isPanelOpen()) return;
    if (key === "escape") { if (selection.army) deselectArmy(); else map.select(null); }
    else if (key === "h" && selection.army) orders.button("Halt", "");
    else if (key === "p" && ownArmy()) orders.button(ownArmy().raiding ? "StopPillage" : "Pillage", "");
    else if (key === "b") windows.jumpTo("build-section", "button[data-build]:not([disabled])");
    else if (key === "r") windows.jumpTo("recruit-section", "button[data-recruit]:not([disabled])");
  });
  // Debug realm overview (?debug=1, D-091): the Realms button or O opens it, Esc closes it.
  const overview = debug ? mountOverview(world, engine, host, realmId) : null;
  // Notifications from the event log (M5, D-100): cards, the News log (N) and auto-pause.
  const notices = mountNotifications({
    onOpenLog: () => menu.close(),
    mapEl, logEl: document.getElementById("notice-log"),
    bellBtn: /** @type {HTMLButtonElement} */ (document.getElementById("btn-news")),
    pauseBtn: /** @type {HTMLButtonElement} */ (document.getElementById("btn-autopause")),
    ctx: { world, rules: engine.rules, realmId }, host,
    onOpen: goTo,
  });
  onHotkey((key) => { if (key === "n") notices.toggleLog(); });
  mapEl.removeAttribute("aria-busy");
  windows.refresh();
  startClock({
    host, engine, gameSeed,
    onState: (s) => { map.update(s); windows.refresh(); overview?.refresh(); notices.refresh(); },
  });
}

/** The debug realm overview: its button in the menu, the O hotkey and Esc. */
function mountOverview(world, engine, host, realmId) {
  const el = document.getElementById("realm-overview");
  const btn = document.getElementById("btn-overview");
  const overview = mountRealmOverview(el, { world, engine, getState: () => host.getState(), playerRealm: realmId });
  const sync = () => btn.setAttribute("aria-expanded", String(overview.isOpen()));
  btn.addEventListener("click", () => { overview.toggle(); sync(); });
  el.addEventListener("click", sync);
  onHotkey((key) => { if (key === "o") { overview.toggle(); sync(); } });
  window.addEventListener("keydown", (e) => { // before the panel's own Esc
    if (e.key === "Escape" && overview.isOpen()) { e.stopImmediatePropagation(); overview.toggle(false); sync(); }
  }, { capture: true });
  sync();
  return overview;
}

document.body.insertAdjacentHTML("afterbegin", iconSprite());
applyLayout();
window.addEventListener("resize", applyLayout);
start().catch((err) => {
  document.getElementById("map").textContent = `The game failed to start: ${err.message}`;
  console.error(err);
});
