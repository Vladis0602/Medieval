import { pickLayout } from "./layout.js";
import { formatGameTime } from "./format.js";
import { patchHtml } from "./dom/patch.js";
import { speedIndex } from "./speedKeys.js";
import { loadWorld } from "../host/loadGame.js";
import { createEngine } from "../engine/index.js";
import { esc } from "./panels/provinceInfo.js";
import { createLocalHost } from "../host/localHost.js";
import { mountMap } from "./map/mapView.js";
import { provinceInfo, provinceTooltipHtml } from "./panels/provinceInfo.js";
import { mountProvincePanel } from "./panels/provincePanel.js";
import { mountTooltip } from "./pc/tooltip.js";
import { buildInfo, buildSectionHtml } from "./panels/build.js";
import { realmEconomy, resourceBarHtml } from "./panels/resourceBar.js";
import { mountRealmOverview } from "./panels/realmOverview.js";
import { recruitInfo, recruitSectionHtml } from "./panels/recruit.js";
import { armyInfo, armySectionHtml } from "./panels/army.js";
import { routePreviewInfo, routeTooltipHtml } from "./panels/routePreview.js";
import { captureInfo, captureSectionHtml, captureTooltipHtml } from "./panels/capture.js";
import { parseRoadKey, targetPayload } from "./map/roads.js";
import { pointSide } from "../engine/roads.js";
import { mountNotifications } from "./notifications/view.js";

/** Army orders that take only the army (Halt, and the raiding stance, D-099). */
const ARMY_ONLY = new Set(["Halt", "Pillage", "StopPillage"]);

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

const PLAYER_ID = "player_1";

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
  const infoEl = document.getElementById("province-info");
  const describe = (id) => {
    if (!id) return "";
    const p = world.provinces[id];
    const owner = world.realms[host.getState().provinces[id]?.owner];
    return `${p.name} · ${owner?.name ?? "?"}${debug ? ` · ${id}` : ""}`;
  };
  let selected = null;
  const hint = () => (document.body.dataset.input === "touch"
    ? "Tap a province or an army · drag to move · pinch or + / − to zoom"
    : "Click a province or an army · right-click to march · drag or WASD to move · wheel or + / − to zoom");
  const showInfo = (hovered) => {
    infoEl.textContent = describe(hovered ?? selected) || hint();
  };
  /** The last refused order's reason, shown in its section (Build or Recruit) until the selection changes. */
  let notice = "";
  let noticeIn = "build";
  /** The selected army (M5, D-094), shown at the top of the panel; null when none. */
  let selectedArmy = null;
  const deselectArmy = () => { selectedArmy = null; roadTarget = null; map.selectArmy(null); if (noticeIn === "army") notice = ""; refreshPanel(); refreshTooltip(); };
  /** A road point aimed at for the selected army (D-097): tapped (both layouts) or under the mouse (PC). */
  let roadTarget = null;
  let hoveredRoad = null;
  /** The panel's target for the army section: the road point tapped, or the province shown. */
  const panelTarget = () => (roadTarget ? { road: roadTarget } : selected);
  /**
   * Move or Redirect the selected army to a target ({province} or {road}), Halt it, or switch its
   * raiding stance (Pillage / StopPillage, D-099); a refusal is shown in the army section.
   */
  const moveArmy = (type, target) => {
    const payload = ARMY_ONLY.has(type) ? { armyId: selectedArmy } : { armyId: selectedArmy, ...targetPayload(target) };
    const result = host.submit(host.makeOrder(PLAYER_ID, type, payload));
    if (result.ok) roadTarget = null;
    notice = result.ok ? "" : result.reason;
    noticeIn = "army";
    refreshPanel();
    refreshTooltip();
  };
  /** Set or cancel the selected army's standing order (D-102); a refusal shows in the army section. */
  const standingOrder = (type, provinceId) => {
    const payload = type === "SetStandingOrder"
      ? { armyId: selectedArmy, kind: "RetreatIfStronger", provinceId }
      : { armyId: selectedArmy };
    const result = host.submit(host.makeOrder(PLAYER_ID, type, payload));
    notice = result.ok ? "" : result.reason;
    noticeIn = "army";
    refreshPanel();
  };
  /** P: switch the selected own army's raiding stance. */
  const togglePillage = () => {
    const a = host.getState().armies[selectedArmy];
    if (a && a.owner === realmId) moveArmy(a.raiding ? "StopPillage" : "Pillage");
  };
  const panel = mountProvincePanel(document.getElementById("province-panel"), {
    debug,
    onClose: () => map.select(null),
    onDeselectArmy: () => deselectArmy(),
    onPick: (id) => { map.select(id); map.centerOn(id); },
    onAction: ({ type, value }) => {
      if (type === "Move" || type === "Redirect") { moveArmy(type, buttonTarget(value)); return; }
      if (ARMY_ONLY.has(type)) { moveArmy(type); return; }
      if (type === "SetStandingOrder" || type === "ClearStandingOrder") { standingOrder(type, value); return; }
      if (type === "CaptureChoice") {
        const result = host.submit(host.makeOrder(PLAYER_ID, type, { provinceId: selected, option: value }));
        notice = result.ok ? "" : result.reason;
        noticeIn = "capture";
        refreshPanel();
        refreshResources();
        return;
      }
      const payload = type === "CancelConstruction" || type === "CancelRecruitment" ? { provinceId: selected, jobId: value }
        : type === "Recruit" ? { provinceId: selected, unit: value } : { provinceId: selected, building: value };
      const result = host.submit(host.makeOrder(PLAYER_ID, type, payload));
      notice = result.ok ? "" : result.reason;
      noticeIn = /Recruit/.test(type) ? "recruit" : "build";
      refreshPanel();
      refreshResources();
    },
  });
  /** Show the selected province in the panel (or close it). Cheap when nothing changed. */
  const refreshPanel = () => {
    const view = host.getState();
    const info = selected && provinceInfo(selected, { world, rules: engine.rules, view });
    if (!info) { panel.hide(); return; }
    const army = selectedArmy && armyInfo(selectedArmy, panelTarget(), { world, engine, state: view, playerId: PLAYER_ID });
    if (selectedArmy && !army) { selectedArmy = null; map.selectArmy(null); } // merged or destroyed
    const build = buildInfo(selected, { world, engine, state: view, playerId: PLAYER_ID });
    const recruit = recruitInfo(selected, { world, engine, state: view, playerId: PLAYER_ID });
    const input = document.body.dataset.input === "touch" ? "touch" : "pc";
    const capture = captureInfo(selected, { world, engine, state: view, playerId: PLAYER_ID });
    panel.show(info, (recruit ? recruitSectionHtml(recruit, noticeIn === "recruit" ? notice : "") : "")
      + (build ? buildSectionHtml(build, noticeIn === "build" ? notice : "") : ""),
      army ? armySectionHtml(army, noticeIn === "army" ? notice : "", input) : "",
      captureSectionHtml(capture, noticeIn === "capture" ? notice : ""));
  };
  const resourcesEl = document.getElementById("resources");
  let resourcesHtml = "";
  /** Resource bar: stock and net per hour of the player's realm; the DOM changes only when the text does. */
  const refreshResources = () => {
    const view = host.getState();
    const html = resourceBarHtml(realmEconomy(world, engine.rules, view, realmId), { unpaid: view.realms[realmId].upkeepUnpaid });
    if (html !== resourcesHtml) { patchHtml(resourcesEl, html); resourcesHtml = html; }
  };
  let hovered = null;
  /**
   * Hover tooltip (mouse only) and the route preview (D-095). With an own army selected, the
   * hovered province (PC) or else the province in the panel (both layouts) gets a proposed route
   * on the map; the tooltip then starts with its length and warnings, and right-click confirms.
   * Without a route, the tooltip is hidden over the selected province, which the panel shows.
   */
  const refreshTooltip = () => {
    const view = host.getState();
    const ctx = { world, engine, state: view, playerId: PLAYER_ID };
    const hoverTarget = hoveredRoad ? { road: hoveredRoad } : hovered;
    const hoverRoute = selectedArmy && hoverTarget ? routePreviewInfo(selectedArmy, hoverTarget, ctx) : null;
    const target = panelTarget();
    const shown = hoverRoute ?? (selectedArmy && target ? routePreviewInfo(selectedArmy, target, ctx) : null);
    map.setRoutePreview(shown && !shown.blocked && (shown.path.length || shown.point) ? { armyId: selectedArmy, path: shown.path, point: shown.point } : null);
    const info = hovered && (hovered !== selected || hoverRoute) && provinceInfo(hovered, { world, rules: engine.rules, view });
    if (info) {
      const siege = captureTooltipHtml(captureInfo(hovered, ctx));
      tooltip.show((hoverRoute ? routeTooltipHtml(hoverRoute) : "") + provinceTooltipHtml(info) + siege);
    } else tooltip.hide();
  };
  const map = mountMap(mapEl, {
    mapData, world, view: host.getState(), debug, playerRealm: realmId,
    onHover: (id) => { hovered = id; showInfo(id); refreshTooltip(); },
    onSelect: (id) => {
      selected = id;
      roadTarget = null;
      notice = "";
      if (!id && selectedArmy) { selectedArmy = null; map.selectArmy(null); } // sea or off-map clears both
      showInfo(null); refreshPanel(); refreshTooltip();
    },
    // An army marker: select it and show its province with the army section on top.
    onSelectArmy: (id) => {
      const a = host.getState().armies[id];
      if (!a) return;
      selectedArmy = id;
      map.selectArmy(id);
      map.select(a.move ? a.move.leg.a : a.location);
    },
    // Right-click (PC): march the selected own army to a province or a road point; nothing without one.
    onCommand: (target) => {
      const a = selectedArmy && host.getState().armies[selectedArmy];
      if (!a || a.owner !== realmId) return;
      moveArmy(a.move ? "Redirect" : "Move", target);
    },
    // With an army selected, the mouse over a road previews holding it (D-097).
    onHoverRoad: (road) => { hoveredRoad = road; refreshTooltip(); },
    // A click or tap on a road with an army selected: aim at that point; the panel shows its
    // province with a "Move here" for the road (mobile: then press Move).
    onTapRoad: (road) => {
      const a = selectedArmy && host.getState().armies[selectedArmy];
      if (!a || a.owner !== realmId) { map.select(pointSide(road)); return; }
      map.select(pointSide(road));
      roadTarget = road;
      refreshPanel();
      refreshTooltip();
    },
  });
  const tooltip = mountTooltip(mapEl);
  // Esc closes the panel; B jumps to its Build section and R to Recruit (GDD §21). Not while typing.
  window.addEventListener("keydown", (e) => {
    const t = e.target;
    if (!panel.isOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.key === "Escape") { if (selectedArmy) deselectArmy(); else map.select(null); }
    else if ((e.key === "h" || e.key === "H") && selectedArmy) moveArmy("Halt");
    else if ((e.key === "p" || e.key === "P") && selectedArmy) togglePillage();
    else if (e.key === "b" || e.key === "B") jumpTo("build-section", "button[data-build]:not([disabled])");
    else if (e.key === "r" || e.key === "R") jumpTo("recruit-section", "button[data-recruit]:not([disabled])");
  });
  // Debug realm overview (?debug=1, D-091): the Realms button or O opens it, Esc closes it.
  const overview = debug ? mountOverview(world, engine, host, realmId) : null;
  // Notifications from the event log (M5, D-100): cards, the News log (N) and auto-pause.
  const notices = mountNotifications({
    mapEl, logEl: document.getElementById("notice-log"),
    bellBtn: /** @type {HTMLButtonElement} */ (document.getElementById("btn-news")),
    pauseBtn: /** @type {HTMLButtonElement} */ (document.getElementById("btn-autopause")),
    ctx: { world, rules: engine.rules, realmId }, host,
    onOpen: (id) => { map.select(id); map.centerOn(id); },
  });
  window.addEventListener("keydown", (e) => {
    const t = e.target;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.key === "n" || e.key === "N") notices.toggleLog();
  });
  mapEl.removeAttribute("aria-busy");
  showInfo(null);
  refreshResources();
  startClock(host, engine, gameSeed, map, () => { refreshPanel(); refreshTooltip(); refreshResources(); overview?.refresh(); notices.refresh(); });
}

/** A Move button's data-target: "road:" + roadKey, or a province id. */
function buttonTarget(value) {
  const road = value.startsWith("road:") ? parseRoadKey(value.slice(5)) : null;
  return road ? { road } : { province: value };
}

/** Scroll the panel to a section and focus its first usable button. */
function jumpTo(sectionId, buttonSelector) {
  const section = document.getElementById(sectionId);
  if (!section) return;
  section.scrollIntoView({ block: "start" });
  /** @type {HTMLElement|null} */ (section.querySelector(buttonSelector))?.focus({ preventScroll: true });
}

/** The debug realm overview: its button, the O hotkey and Esc. */
function mountOverview(world, engine, host, realmId) {
  const el = document.getElementById("realm-overview");
  const btn = document.getElementById("btn-overview");
  const overview = mountRealmOverview(el, { world, engine, getState: () => host.getState(), playerRealm: realmId });
  const sync = () => btn.setAttribute("aria-expanded", String(overview.isOpen()));
  btn.hidden = false;
  btn.addEventListener("click", () => { overview.toggle(); sync(); });
  el.addEventListener("click", sync);
  window.addEventListener("keydown", (e) => {
    const t = e.target;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (t instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (e.key === "o" || e.key === "O") { overview.toggle(); sync(); }
    else if (e.key === "Escape" && overview.isOpen()) { e.stopImmediatePropagation(); overview.toggle(false); sync(); }
  }, { capture: true });
  sync();
  return overview;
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
  // 1, 2, 3: the speed buttons, left to right.
  window.addEventListener("keydown", (e) => {
    const i = isTyping(e.target) ? null : speedIndex(e, speedBtns.length);
    if (i !== null) host.setSpeed(speeds[speedBtns[i].dataset.speed]);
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
