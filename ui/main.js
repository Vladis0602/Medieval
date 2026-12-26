// Starts the game page: reads the URL, creates the match and connects the parts. The parts live in
// ui/selection.js, orders.js, windows.js, clock.js, map/, panels/ and notifications/.

import { eachOf, mountTrouble } from "./trouble.js";
import { pickLayout } from "./layout.js";
import { iconSprite } from "./parts/icons.js";
import { loadMapList, loadWorld } from "../host/loadGame.js";
import { armyAnywhere, createEngine, foodMaxDays, hasPort, voyageZone } from "../engine/index.js";
import { openGame } from "../host/gameHost.js";
import { createSaves } from "../storage/saves.js";
import { mountMap } from "./map/mapView.js";
import { crossingClock } from "./map/crossings.js";
import { seenArmy } from "./map/armies.js";
import { createSelection } from "./selection.js";
import { createOrders } from "./orders.js";
import { mountWindows } from "./windows.js";
import { startClock } from "./clock.js";
import { mountMenu } from "./menu.js";
import { askNewGame } from "./newGame.js";
import { askedFor, completeSetup, gameUrl, lastSetup, newGameUrl, pickScenario, playableRealms, rememberSetup, savedGameUrl } from "./setup.js";
import { createSaver } from "./saves.js";
import { isTyping, onHotkey } from "./keys.js";
import { createArmyGroups, groupKey } from "./armyGroups.js";
import { pressRealm } from "./panels/realmPages.js";
import { newWorks } from "./panels/works.js";
import { mountRealmOverview } from "./panels/realmOverview.js";
import { armyInfo } from "./panels/army.js";
import { fleetInfo } from "./panels/fleet.js";
import { groupBlocked, groupInfo, groupMarch, groupOrders } from "./panels/armyGroup.js";
import { wayInfo } from "./panels/crossing.js";
import { targetPayload } from "./map/roads.js";
import { isDoubleTap } from "./map/gestures.js";
import { mountMapModes } from "./panels/mapModePicker.js";
import { mountSheet } from "./mobile/sheet.js";
import { mountTabBar } from "./mobile/tabBar.js";
import { mountSteward } from "./panels/steward.js";
import { mountVictory } from "./panels/victory.js";
import { mountHome } from "./pc/homePanel.js";
import { mountMinimap } from "./pc/minimap.js";
import { mountNotifications } from "./notifications/view.js";
import { hexColor } from "./html.js";

const params = new URLSearchParams(location.search);

const PLAYER_ID = "player_1";

/** localStorage key: do a group's armies arrive together (an interface preference)? On unless switched off. */
const TOGETHER_KEY = "medieval.arriveTogether";
function readTogether() {
  try { return localStorage.getItem(TOGETHER_KEY) !== "0"; } catch { return true; }
}

/** Read the browser environment and tag <body> with the chosen layout. */
function applyLayout() {
  const env = {
    width: window.innerWidth,
    height: window.innerHeight,
    finePointer: window.matchMedia("(pointer: fine)").matches,
  };
  const { layout, input, sheets } = pickLayout(env);
  document.body.dataset.sheets = sheets;
  document.body.dataset.layout = layout;
  document.body.dataset.input = input;
  const info = document.getElementById("layout-info"); // only with ?debug=1
  if (info) info.textContent = `${layout === "pc" ? "PC" : "Mobile"} · ${input} · ${env.width}px`;
}

/** ?seed=123 for reproducible games (number or text); without it every new game gets one of its own (D-161). */
function seedFromUrl() {
  const raw = params.get("seed");
  if (!raw) return 1 + Math.floor(Math.random() * 1e9);
  return /^\d{1,15}$/.test(raw) ? Number(raw) : raw;
}

/**
 * The game to play, started: from the address (?realm=<id>, with ?map, ?scenario, ?difficulty and
 * ?speed if wanted, or ?load=<id of a save>), or from the new-game screen. The game itself runs in
 * a Web Worker (D-157).
 * @returns {Promise<{loaded: any, setup: import("./setup.js").Setup, host: any, resumed?: boolean}>}
 */
async function chooseGame(debug) {
  const saves = createSaves();
  /** Go on with a save, or throw the reason why not. */
  const resume = async (head) => {
    const [loaded, host] = await Promise.all([loadWorld(head.mapId, head.scenarioId), openGame(head).start({ saveId: head.id, playerId: PLAYER_ID, debug })]);
    return { loaded, host, setup: { ...completeSetup(loaded.rules, loaded.world, [head]), pace: host.getState().pace }, resumed: true }; // the head of an older save has no pace
  };
  const begin = async ({ loaded, setup, game = openGame(setup) }) => ({
    loaded, setup,
    host: await game.start({ gameSeed: seedFromUrl(), realmId: setup.realmId, playerId: PLAYER_ID, debug, difficulty: setup.difficulty, pace: setup.pace, speed: loaded.rules.time.gameSpeeds[setup.speed] }),
  });
  const heads = await saves.list().catch(() => []); // where nothing can be kept there is nothing to list
  let note = "";
  const wanted = params.get("load");
  if (wanted) {
    try {
      const head = heads.find((h) => h.id === wanted);
      if (!head) throw new Error("it isn't in this browser");
      return await resume(head);
    } catch (err) { note = `That save can't be loaded: ${err.message}.`; }
  }
  const asked = askedFor(params);
  const last = lastSetup();
  const maps = await loadMapList();
  const where = pickScenario(maps, [asked, last]);
  const early = asked.realmId ? openGame(where) : null; // loads while the page does
  const loaded = await loadWorld(where.mapId, where.scenarioId);
  if (early && playableRealms(loaded.world).includes(asked.realmId)) return begin({ loaded, setup: completeSetup(loaded.rules, loaded.world, [asked]), game: early });
  const behind = /** @type {HTMLElement[]} */ ([...document.body.children].filter((x) => x instanceof HTMLElement && x.id !== "new-game"));
  const chosen = await askNewGame({ el: document.getElementById("new-game"), behind, maps, loaded, wishes: [asked, last], load: loadWorld, note, saves: { heads, remove: saves.remove, resume } });
  if ("resumed" in chosen) return chosen.resumed;
  rememberSetup(chosen.setup);
  return begin(chosen);
}

/** Go to another address of this page; the same address loads it again. */
function goToUrl(next) {
  if (`?${next}` === (location.search || "?")) location.reload(); else location.search = next.toString();
}

/** The shield and name of the player's realm in the top bar; pressing it opens the court. */
function mountRealmButton(realm, onPress) {
  const btn = document.getElementById("btn-realm");
  if (hexColor(realm.color)) btn.style.setProperty("--realm", realm.color);
  document.getElementById("realm-name").textContent = realm.name;
  btn.dataset.hint = `${realm.name}: your ruler, commanders and captives (C)`;
  btn.addEventListener("click", onPress);
}

/** A phone held sideways: windows open at the side (ui/layout.js). */
const sideways = () => document.body.dataset.sheets === "side";

/** How much of the map the windows cover: the army bar its bottom, the province window its left
 *  and the list of the realm its right on a PC. On a phone only one sheet shows: at the bottom, or at
 *  the left when it is held sideways. */
function coveredBy(panelEl, courtEl, barEl, listEl, sheetEl, mapEl) {
  const m = mapEl.getBoundingClientRect();
  const rect = (el) => (el.hidden ? null : el.getBoundingClientRect());
  const b = rect(barEl);
  let p = rect(panelEl);
  if (document.body.dataset.layout === "mobile") {
    const s = b ?? p ?? rect(sheetEl);
    return !s ? {} : sideways() ? { left: s.right - m.left } : { bottom: m.bottom - s.top };
  }
  p ??= rect(courtEl);
  const list = listEl.getBoundingClientRect();
  const open = list.height > LIST_FOLDED_PX;
  return { ...(p && { left: p.right - m.left }), ...(b && { bottom: m.bottom - b.top }), ...(open && { right: m.right - list.left }) };
}

/** Width of the province window with its margin on a PC (styles.css .side-panel). */
const WINDOW_PX = 384;
/** News entries in the overview. */
const HOME_NEWS = 4;
/** Up to this height the list of the realm is only its folded title. */
const LIST_FOLDED_PX = 60;
/** Width of that list with its margin on a PC. */
const LIST_PX = 264;
/** Height of the army bar with its margin on a PC. */
const BAR_PX = 210;
/** Width of a phone's window when it is held sideways. */
const SIDE_PX = 340;
/** Where windows open: the map can be pulled that far past its edge (D-106). */
const windowRoom = (mapHeight) => (document.body.dataset.layout === "mobile" ? (sideways() ? { left: SIDE_PX } : { bottom: mapHeight / 2 }) : { left: WINDOW_PX, bottom: BAR_PX, right: LIST_PX });

/** The army bar's buttons and hotkeys (D-108): most start something, Halt and Pillage are orders. */
function armyCommands({ selection, orders, ownArmy, getInfo, refresh }) {
  return (id) => {
    if (!ownArmy()) return;
    const info = getInfo();
    if (!info?.commandable) return;
    orders.clearNotice("army");
    if (info.blocked[id]) { orders.refuse("army", `${info.blocked[id]}.`); return; }
    if (id === "halt") orders.button("Halt", "");
    else if (id === "raid") orders.button(info.raiding ? "StopPillage" : "Pillage", "");
    else if (id === "force") orders.button(info.forced ? "StopForceMarch" : "ForceMarch", "");
    else if (id === "merge" && info.together.length === 1) orders.button("Merge", info.together[0].id);
    else { selection.setMode(selection.mode === id ? null : id); refresh(); }
  };
}

/** Start a single-player game: the player commands one realm, bots the others. */
async function start() {
  const debug = params.get("debug") === "1";
  const { loaded: { rules, world, mapData }, setup, host, resumed = false } = await chooseGame(debug);
  const { realmId, difficulty, pace } = setup;
  // The page has its own engine only to read: rules, forecasts, checks.
  const engine = createEngine(rules, { world });

  const mapEl = document.getElementById("map");
  const panelEl = document.getElementById("province-panel");
  const courtEl = document.getElementById("realm-window");
  const barEl = document.getElementById("army-bar");
  const listEl = document.getElementById("outliner");
  const sheetEl = document.getElementById("realm-sheet");
  const isMobile = () => document.body.dataset.layout === "mobile";
  let mapHeight = mapEl.clientHeight; // kept: drags ask for it every frame
  const makeRoom = () => {
    mapHeight = mapEl.clientHeight;
    panelEl.classList.toggle("behind-army", isMobile() && !barEl.hidden);
    const pad = coveredBy(panelEl, courtEl, barEl, listEl, sheetEl, mapEl);
    map.setPadding(pad);
    // The zoom buttons stay above a phone's sheet, the alerts beside it.
    mapEl.parentElement.style.setProperty("--covered", `${isMobile() ? Math.round(pad.bottom ?? 0) : 0}px`);
    mapEl.parentElement.style.setProperty("--side", `${isMobile() ? Math.round(pad.left ?? 0) : 0}px`);
  };
  /** The phone's tabs; mounted once the windows they open exist. */
  let tabBar = { refresh() {}, close() {}, openPage(_page, _section) {} };
  const selection = createSelection();
  const orders = createOrders({ host, playerId: PLAYER_ID, selection, onDone: () => windows.refresh(), onNewArmy: (id) => pickArmy(id) });
  const ownArmy = () => {
    const a = selection.army && armyAnywhere(host.getState(), selection.army);
    return a && a.owner === realmId ? a : null;
  };
  const deselectArmy = () => { selection.pickArmy(null); map.selectArmies([]); orders.clearNotice("army"); windows.refresh(); makeRoom(); };
  /** Select an army: the army bar opens, not the province window. On a phone it takes the sheet's place. */
  const pickArmy = (id) => {
    if (!armyAnywhere(host.getState(), id)) return;
    if (isMobile() && selection.province) map.select(null);
    tabBar.close();
    if (selection.army !== id) orders.clearNotice("army");
    selection.pickArmy(id);
    map.selectArmies([id]);
    windows.refresh();
    makeRoom();
    map.reveal(whereIs(id));
  };
  /** The province an army is in, or the sea. */
  const whereIs = (id) => {
    const state = host.getState(), v = state.voyages[id];
    return v ? voyageZone(world, v, state.time) : state.armies[id]?.location ?? null;
  };
  /** Select a fleet (D-193): the bar shows it as it does an army. */
  const pickFleet = (id) => {
    if (!host.getState().fleets[id]) return;
    if (isMobile() && selection.province) map.select(null);
    tabBar.close();
    if (selection.fleet !== id) orders.clearNotice("army");
    selection.pickFleet(id);
    map.selectFleet(id);
    windows.refresh();
    makeRoom();
    const f = host.getState().fleets[id];
    if (isMobile()) map.reveal(f.move?.leg.to ?? f.at); // on PC the map stays put under the mouse
  };
  const ownFleet = () => host.getState().fleets[selection.fleet]?.owner === realmId;
  /** Select several own armies at once (D-170); one is selected as usual, none clears. */
  const pickArmies = (ids) => {
    if (ids.length === 1) { pickArmy(ids[0]); return; }
    if (!ids.length) { if (selection.any()) deselectArmy(); return; }
    if (isMobile() && selection.province) map.select(null);
    tabBar.close();
    orders.clearNotice("army");
    selection.pickArmies(ids);
    map.selectArmies(ids);
    windows.refresh();
    makeRoom();
  };
  /** Add an own army to the selection, or take it out. */
  const toggleArmy = (id) => {
    const now = selection.group.length || ownArmy() ? selection.armies() : [];
    pickArmies(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
  };
  const isOwn = (id) => { const a = host.getState().armies[id]; return a?.owner === realmId && a.role === "field"; };
  /** March every army of the group that can go; to arrive together if the player wants that (D-171). */
  const marchGroup = (target) => {
    const state = host.getState();
    const m = groupMarch(selection.group, target, { world, engine, state, playerId: PLAYER_ID }, selection);
    if (!m) { orders.refuse("army", "They are already there or on their way."); return; }
    orders.each(groupOrders(m, targetPayload(target), state.time),
      (n) => (n > 1 && m.together ? `Order given: ${n} armies will arrive together.` : `Order given: ${n === 1 ? "one army is" : `${n} armies are`} on the way.`), m.together);
  };
  const groups = createArmyGroups(host.gameId);
  selection.together = readTogether();
  const switchTogether = () => {
    selection.together = !selection.together;
    try { localStorage.setItem(TOGETHER_KEY, selection.together ? "1" : "0"); } catch { /* not kept: fine */ }
    windows.refresh();
  };
  /** The last click or tap on an own army, and which of them were in view then. @type {{x: number, y: number, at: number, view: string[]}|null} */
  let tapped = null;
  /** The second click on an own army: select all that were in view at the first one, before windows opened and the map moved. */
  const doubleTapped = (x, y, army) => {
    const now = { x, y, at: performance.now(), view: [] };
    if (isDoubleTap(tapped, now)) {
      const ids = tapped.view.filter(isOwn);
      tapped = null;
      pickArmies(ids);
      return true;
    }
    tapped = army && isOwn(army) ? { ...now, view: map.armiesInView() } : null;
    return false;
  };
  /** The commands of a group: Move, Halt, Merge (D-170). */
  const groupCommand = (id) => {
    const state = host.getState();
    const g = groupInfo(selection.group, null, { world, engine, state, playerId: PLAYER_ID });
    const why = groupBlocked(id, g);
    orders.clearNotice("army");
    if (why) orders.refuse("army", `${why}.`);
    else if (id === "move") { selection.setMode(selection.mode === "move" ? null : "move"); windows.refresh(); }
    else if (id === "force") {
      const on = !g.forced;
      orders.each(g.armies.filter((a) => !a.fighting && a.forced !== on).map((a) => ({ type: on ? "ForceMarch" : "StopForceMarch", payload: { armyId: a.id } })), () => (on ? "They will hurry." : "They go at their usual pace."));
    } else if (id === "halt") orders.each(g.armies.filter((a) => a.moving).map((a) => ({ type: "Halt", payload: { armyId: a.id } })), (n) => (n === 1 ? "One army has halted." : `${n} armies have halted.`));
    else orders.each(g.merges.flatMap((m) => m.from.map((armyId) => ({ type: "Merge", payload: { armyId, intoArmyId: m.into } }))), () => "The armies have joined.");
  };
  /** Point the selected army at a target: the bar asks to confirm it. */
  const aim = (target, near = null) => {
    selection.aimAt(target, near);
    orders.clearNotice("army");
    windows.refresh();
    makeRoom();
    if (target.province ?? target.place) map.reveal(target.province ?? target.place);
  };
  const goTo = (id) => { if (Object.hasOwn(world.seas?.zones ?? {}, id)) { map.centerOn(id); return; } map.select(id); map.centerOn(id); };
  /** Court, Diplomacy and Trade: a window on a PC, pages of the Realm tab on a phone. */
  const openPage = (page, section = "") => { if (isMobile()) tabBar.openPage(page, section); else windows.court.open(page, section); };
  /** Go where a row of the list, or an alert, points. */
  const follow = (kind, id) => {
    if (kind === "army") {
      pickArmy(id);
      if (whereIs(id)) map.centerOn(whereIs(id));
      return;
    }
    if (kind === "fleet") {
      pickFleet(id);
      const f = host.getState().fleets[id];
      if (f) map.centerOn(f.move?.leg.to ?? f.at);
      return;
    }
    if (kind === "court") { openPage("court"); return; }
    if (kind === "captives") { openPage("court", "captives"); return; }
    if (kind === "trade") { openPage("trade"); return; }
    if (kind === "diplomacy") { openPage("diplomacy"); return; }
    if (kind === "realm") { // one realm, unfolded
      Object.assign(selection, { realm: id, confirm: null });
      openPage("diplomacy");
      document.querySelector(`[data-dip="open:${CSS.escape(id)}"]`)?.scrollIntoView({ block: "start" });
      return;
    }
    if (kind === "resources") { windows.openTip(document.querySelector(`[data-tip="resource:${id}"]`)); return; }
    if (kind === "look") { if (isMobile()) goTo(id); else map.centerOn(id); return; } // on a PC the list stays open
    goTo(id);
    if (kind !== "province") windows.openTab(kind);
  };

  /** A button on a page of the realm that is no link. */
  const atCourt = (b) => pressRealm(b, { selection, orders, openPage, refresh: () => windows.refresh(), ctx: () => ({ world, engine, state: host.getState(), playerId: PLAYER_ID }) });

  /** @type {ReturnType<typeof mountMinimap>|null} */
  let minimap = null;
  const map = mountMap(mapEl, {
    mapData, world, view: host.getState(), debug, playerRealm: realmId,
    buildingOrder: Object.keys(rules.data.buildings.buildings),
    isPort: (p) => hasPort(rules, p),
    crossings: crossingClock(rules, world),
    foodMax: (p) => foodMaxDays(rules.buildings, p.fortLevel, p.buildings ?? {}),
    room: () => windowRoom(mapHeight),
    openingPad: document.body.dataset.layout === "mobile" ? {} : { left: WINDOW_PX },
    onHover: (id, army, sea) => { selection.hoveredSea = sea; selection.hovered = id; selection.hoveredArmy = army; windows.refreshTooltip(); },
    onHold: (at) => windows.explain(at),
    onSelect: (id) => {
      selection.province = id;
      orders.clearNotice();
      if (id) { tabBar.close(); windows.court.toggle(false); }
      if (id && isMobile() && selection.any()) { selection.pickArmy(null); map.selectArmies([]); } // one sheet at a time
      windows.refresh();
      makeRoom();
      if (id) map.reveal(id);
    },
    // While the bar waits for a target (or with Shift on a road) a click aims; else it selects.
    onTap: ({ province, army, fleet, target, road, shift, x, y }) => {
      if (!shift && !selection.isAiming() && doubleTapped(x, y, army)) return;
      if (army && shift && isOwn(army)) { toggleArmy(army); return; }
      if ((ownArmy() || selection.group.length) && (selection.isAiming() || (shift && target?.road))) { if (target) aim(target, road); return; }
      if (ownFleet() && selection.isAiming()) { if (target?.place) aim(target); return; }
      const lost = seenArmy(army) && host.getState().lastSeen?.[seenArmy(army)];
      if (lost) { map.select(lost.province); windows.showTab("troops"); return; } // an army out of sight: where it went
      if (army) { pickArmy(army); return; }
      if (fleet) { pickFleet(fleet); return; }
      if (!province && selection.any()) deselectArmy(); // the sea clears both
      map.select(province);
    },
    // Right-click (PC): march at once to a province, or with Shift to hold a road (D-108).
    onCommand: (target) => {
      if (selection.fleet) { // it keeps its task there
        if (ownFleet() && target?.place) orders.give({ type: "MoveFleet", payload: { fleetId: selection.fleet, to: target.place }, section: "army" });
        return;
      }
      if (selection.group.length) { if (target) marchGroup(target); return; }
      if (!ownArmy()) return;
      if (selection.mode === "retreat") { if (target) aim(target); return; }
      if (target) { const way = wayInfo(selection.army, target, { world, engine, state: host.getState(), playerId: PLAYER_ID }); orders.march(target, way?.sea ? way.type : null); } else orders.refuse("army", "No road there: hold Shift and right-click on a road to hold it.");
    },
    onLasso: pickArmies,
    onView: (area) => minimap?.setView(area),
    onAim: (target) => { selection.aim = target; windows.refreshTooltip(); },
  });
  const commandOne = armyCommands({
    selection, orders, ownArmy, refresh: () => windows.refresh(),
    getInfo: () => armyInfo(selection.army, null, { world, engine, state: host.getState(), playerId: PLAYER_ID }),
  });
  /** Move, Split, Merge and Pay off of a fleet; why one can't be used now is said in the bar. */
  const fleetCommand = (id) => {
    if (!ownFleet()) return;
    const info = fleetInfo(selection.fleet, null, { world, engine, state: host.getState(), playerId: PLAYER_ID });
    if (!info?.commandable) return;
    orders.clearNotice("army");
    if (!["move", "split", "merge", "disband"].includes(id)) return;
    if (info.blocked[id]) { orders.refuse("army", `${info.blocked[id]}.`); return; }
    selection.setMode(selection.mode === id ? null : id);
    windows.refresh();
  };
  const command = (id) => (selection.fleet ? fleetCommand(id) : selection.group.length ? groupCommand(id) : commandOne(id));
  const windows = mountWindows({
    world, engine, host, playerId: PLAYER_ID, realmId, debug, selection, orders, map, mapEl,
    actions: {
      onClose: () => map.select(null), onPick: goTo, onPickArmy: pickArmy, onGo: follow, onPress: atCourt,
      onCourt: (open) => { if (open && selection.province) map.select(null); makeRoom(); },
      onLists: () => tabBar.refresh(), numbersOf: groups.of,
      onAction: ({ type, value }) => (type === "RaiseRealm" ? orders.raiseRealm(value) : orders.button(type, value)),
      bar: {
        onDeselect: deselectArmy, onCommand: command, onPick: pickArmy, onDrop: toggleArmy, onGroupMove: () => { if (selection.target) marchGroup(selection.target); }, onTogether: switchTogether,
        onCancel: () => { selection.setMode(null); orders.clearNotice("army"); windows.refresh(); },
        onWay: (by) => { selection.by = by === "sea" ? "sea" : "land"; windows.refresh(); },
        onHold: (hold) => { selection.hold = hold; windows.refresh(); },
        onSplit: (unit, by, max) => { selection.splitBy(unit, by, max); windows.refresh(); },
        onAction: ({ type, value }) => orders.button(type, value),
        onFleet: (what) => orders.button("Fleet", what.startsWith("go:") ? `${what}:${selection.target?.place}` : what),
      },
    },
  });

  mountRealmButton(world.realms[realmId], () => { if (!isMobile() && windows.court.isOpen()) windows.court.toggle(false); else openPage("court"); });
  // The windows can grow, shrink or change place while they are open.
  const covered = new ResizeObserver(makeRoom);
  covered.observe(panelEl);
  covered.observe(courtEl);
  covered.observe(barEl);
  covered.observe(listEl);
  covered.observe(mapEl);
  covered.observe(sheetEl);

  const modes = mountMapModes({
    el: document.getElementById("map-modes"), controls: /** @type {HTMLElement} */ (mapEl.querySelector(".map-controls")), map,
    ctx: () => ({ world, rules: engine.rules, state: host.getState(), realmId }),
  });
  /** Save, then go to another address; only when `sure` also if that fails. False: not saved, still here. */
  const leave = async (next, sure) => {
    const saved = await saver.auto();
    if (saved || sure) goToUrl(next(saved));
    return saved || sure;
  };
  const newGame = (sure) => leave(() => newGameUrl(params), sure);
  // Mounted before the other hotkeys: Esc closes the menu first.
  const victory = mountVictory({
    el: document.getElementById("victory-window"), btn: document.getElementById("btn-victory"),
    ctx: () => ({ world, rules, state: host.getState(), realmId }), onOpen: () => { menu.close(); notices.toggleLog(false); tabBar.close(); }, onAgain: () => newGame(true),
  });
  const menu = mountMenu({
    debug, playing: `${world.realms[realmId].name} · ${rules.data.difficulty.levels[difficulty].name} · ${rules.data.time.paces[pace].name} pace`, onNewGame: newGame,
    onSave: () => { navigator.storage?.persist?.(); saver.manual(); }, // ask the browser to keep it for good
    // The debug tools need a new page: with this game, or if it can't be saved, a new one as the same realm.
    onDebug: (sure) => leave((saved) => {
      const next = saved ? savedGameUrl(params, `auto_${host.gameId}`) : gameUrl(params, setup);
      if (debug) next.delete("debug"); else next.set("debug", "1");
      return next;
    }, sure),
    onOpen: () => { notices.toggleLog(false); tabBar.close(); victory.toggle(false); },
  });
  // Away from the page the game waits: it would have to catch up on hours at once (D-165).
  document.addEventListener("visibilitychange", () => { if (document.hidden) host.pause(); });
  const saver = createSaver({ host, onNews: menu.news });

  const steward = mountSteward({
    menuEl: document.getElementById("menu-steward"), barEl: document.getElementById("steward-bar"), orders,
    ctx: () => ({ engine, state: host.getState(), playerId: PLAYER_ID }),
    onHandedOver: () => { menu.close(); tabBar.close(); if (selection.any()) deselectArmy(); if (selection.province) map.select(null); },
  });

  // Esc cancels what the army bar is busy with, then closes the bar, then the window. M moves, H
  // halts, P raids, Q hurries; B opens the window's Build tab, R Recruit and L its levies (GDD §21).
  // Without a province window, B and R open the Build page of the realm (D-183).
  onHotkey((key) => {
    if (key === "escape") {
      if (map.cancelLasso()) return;
      if (selection.mode) { selection.setMode(null); windows.refresh(); }
      else if (selection.any()) deselectArmy();
      else if (windows.isPanelOpen()) map.select(null);
      else if (windows.court.isOpen()) windows.court.toggle(false);
      else modes.close();
      return;
    }
    const cmd = { m: "move", h: "halt", p: "raid", q: "force" }[key];
    if (cmd) { command(cmd); return; }
    if (!windows.isPanelOpen()) {
      const kind = { b: "build", r: "recruit" }[key];
      if (!kind) return;
      const same = selection.works.kind === kind;
      if (!same) selection.works = { ...newWorks(), kind };
      if (isMobile()) openPage("works"); else if (same) windows.court.flip("works"); else windows.court.open("works");
      return;
    }
    if (key === "b") windows.openTab("build", "button[data-build]:not([disabled])");
    else if (key === "r") windows.openTab("recruit", "button[data-recruit]:not([disabled])");
    else if (key === "l") windows.openTab("recruit", "button[data-raise]:not([disabled])");
  });
  // Ctrl + 1–9 keeps the selected armies under a number, the number selects them; again: the map goes there (D-184).
  window.addEventListener("keydown", (e) => {
    const n = groupKey(e);
    if (n === null || isTyping(e.target)) return;
    e.preventDefault(); // Ctrl + 1 would change the browser's tab
    if (e.repeat) return;
    if (e.ctrlKey || e.metaKey) {
      const ids = selection.armies().filter(isOwn);
      if (ids.length) { groups.set(n, ids); windows.refresh(); }
      notices.say(ids.length ? `Group ${n}: ${ids.length === 1 ? "one army" : `${ids.length} armies`}` : "Select armies first, then press Ctrl and a number");
      return;
    }
    const ids = groups.get(n, isOwn);
    if (!ids.length) { notices.say(`Group ${n} is empty. Select armies and press Ctrl + ${n}`); return; }
    const now = selection.armies();
    if (now.length === ids.length && ids.every((id) => now.includes(id))) map.centerOn(host.getState().armies[ids[0]].location);
    else pickArmies(ids);
  });
  // Tab: the next idle army; Shift + Tab: the next province where something could be built (D-172).
  // Whoever moves through the buttons with the keyboard, or has a window over the map open, keeps the browser's Tab.
  onHotkey((key, e) => {
    if (key !== "tab" || ["menu", "victory-window", "notice-log"].some((id) => !document.getElementById(id).hidden)) return;
    if (document.activeElement !== document.body && document.activeElement?.matches(":focus-visible")) return;
    e.preventDefault();
    const found = windows.nextAlert(e.shiftKey ? "build" : "idle");
    /** @type {HTMLElement} */ (document.activeElement).blur(); // the window took the focus: the next Tab goes on to the next one (B focuses it)
    if (!found) notices.say(e.shiftKey ? "Nothing to build now in your provinces" : "No idle armies");
  });
  // Debug realm overview (?debug=1, D-091): the Realms button or O opens it, Esc closes it.
  const overview = debug ? mountOverview(world, engine, host, realmId) : null;
  // Notifications from the event log (M5, D-100): cards, the News log (N) and auto-pause.
  const notices = mountNotifications({
    onOpenLog: () => { menu.close(); tabBar.close(); },
    mapEl, logEl: document.getElementById("notice-log"),
    bells: /** @type {HTMLButtonElement[]} */ ([document.getElementById("btn-news"), document.querySelector('[data-nav="news"]')]),
    pauseBtn: /** @type {HTMLButtonElement} */ (document.getElementById("btn-autopause")),
    ctx: { world, rules: engine.rules, realmId }, host, loaded: resumed,
    onOpen: goTo, onGo: (page) => openPage(page),
  });
  minimap = mountMinimap(document.getElementById("minimap"), { map, world, realmId, getState: host.getState });
  const home = mountHome(document.getElementById("home-panel"), {
    ctx: () => ({ world, engine, state: host.getState(), playerId: PLAYER_ID }), alerts: windows.alerts, news: () => notices.latest(HOME_NEWS),
    onAlert: windows.nextAlert, onGo: follow, onProvince: goTo, onPage: openPage, onRanking: () => victory.toggle(true), onNews: () => notices.toggleLog(true),
    onWorks: (kind) => { selection.works = { ...newWorks(), kind }; openPage("works"); },
  });
  if (debug) mountFriendlyBots(host);
  if (debug) mountFullMap(host, () => { notices.skip(); map.update(host.getState()); windows.refresh(); modes.refresh(); });
  tabBar = mountTabBar({
    bar: document.getElementById("tabbar"), sheetEl, view: () => windows.courtView(), onGo: follow, onPress: atCourt,
    ctx: () => ({ world, engine, state: host.getState(), playerId: PLAYER_ID }),
    clearMap: () => { if (selection.any()) deselectArmy(); if (selection.province) map.select(null); },
    windows: { news: { el: document.getElementById("notice-log"), toggle: notices.toggleLog }, menu },
  });
  const canDrag = () => isMobile() && !sideways();
  mountSheet(panelEl, { canDrag, onClose: () => map.select(null) });
  mountSheet(sheetEl, { canDrag, onClose: () => tabBar.close() });
  mountSheet(document.getElementById("notice-log"), { canDrag, onClose: () => notices.toggleLog(false) });
  onHotkey((key) => { if (key === "c") document.getElementById("btn-realm").click(); else if (key === "f" || key === "t") windows.court.flip(key === "f" ? "diplomacy" : "trade"); else if (key === "n") notices.toggleLog(); else if (key === "g") windows.toggleOutliner(); else if (key === "v") modes.next(); });
  mapEl.removeAttribute("aria-busy");
  windows.refresh();
  startClock({
    host, engine,
    onState: (s) => eachOf([() => map.update(s), () => windows.tick(), () => overview?.refresh(), () => notices.refresh(), () => victory.refresh(), () => steward.refresh(), () => minimap.refresh(), home.refresh]),
    onOver: () => victory.toggle(true),
    onTrouble: mountTrouble(),
  });
}

/** The debug switch that makes bots accept every offer and call to arms (D-145). */
function mountFriendlyBots(host) {
  const btn = document.getElementById("btn-friendly");
  btn.addEventListener("click", () => {
    host.setFriendlyBots(!host.isFriendlyBots());
    btn.setAttribute("aria-pressed", String(host.isFriendlyBots()));
  });
}

/** The debug switch that lifts the fog of war (D-136). */
function mountFullMap(host, onChange) {
  const btn = document.getElementById("btn-full-map");
  btn.addEventListener("click", async () => {
    const shown = host.setFullMap(!host.isFullMap());
    btn.setAttribute("aria-pressed", String(host.isFullMap()));
    await shown;
    onChange();
  });
}

/** The debug realm overview: its button in the menu, the O hotkey and Esc. */
function mountOverview(world, engine, host, realmId) {
  const el = document.getElementById("realm-overview");
  const btn = document.getElementById("btn-overview");
  const overview = mountRealmOverview(el, { world, engine, getState: host.fullState, getMind: host.botMind, playerRealm: realmId });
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
  document.getElementById("new-game").remove();
  document.getElementById("map").textContent = `The game failed to start: ${err.message}`;
  console.error(err);
});
