// Starts the game page and connects its parts: which game (chooseGame.js), what is selected and ordered
// (selection.js, armyControl.js, orders.js), the keys (hotkeys.js), windows.js, clock.js, map/, panels/
// and notifications/.

import { eachOf, mountTrouble } from "./trouble.js";
import { pickLayout } from "./layout.js";
import { knowArms } from "./parts/arms.js";
import { iconSprite, shieldIcon } from "./parts/icons.js";
import { createEngine, foodMaxDays, hasPort, seasonAt } from "../engine/index.js";
import { mountMap } from "./map/mapView.js";
import { crossingClock } from "./map/crossings.js";
import { seenArmy } from "./map/armies.js";
import { chooseGame, goToUrl } from "./chooseGame.js";
import { coveredBy, sideways, windowPx, windowRoom } from "./room.js";
import { mountFriendlyBots, mountFullMap, mountOverview } from "./debugTools.js";
import { createArmyControl } from "./armyControl.js";
import { goalPayload } from "./panels/fleet.js";
import { mountHotkeys } from "./hotkeys.js";
import { createSelection } from "./selection.js";
import { createOrders } from "./orders.js";
import { mountWindows } from "./windows.js";
import { startClock } from "./clock.js";
import { mountMenu } from "./menu.js";
import { createSounds, mountSounds } from "./sound/player.js";
import { applyTextSize, mountTextSize } from "./textSize.js";
import { gameUrl, newGameUrl, savedGameUrl } from "./setup.js";
import { createSaver } from "./saves.js";
import { keepAsFile } from "./saveFiles.js";
import { createArmyGroups } from "./armyGroups.js";
import { pressRealm } from "./panels/realmPages.js";
import { newWorks } from "./panels/works.js";
import { groupMarch } from "./panels/armyGroup.js";
import { wayInfo } from "./panels/crossing.js";
import { mountMapModes } from "./panels/mapModePicker.js";
import { mountSheet } from "./mobile/sheet.js";
import { mountTabBar } from "./mobile/tabBar.js";
import { mountSteward } from "./panels/steward.js";
import { mountVictory } from "./panels/victory.js";
import { mountAdvisor } from "./panels/advisor.js";
import { mountGoals } from "./panels/goals.js";
import { feedbackFacts } from "./feedback.js";
import { openFeedback } from "./panels/feedback.js";
import { mountChronicle } from "./panels/chronicle.js";
import { mountBattleReport } from "./panels/battleReport.js";
import { mountHome } from "./pc/homePanel.js";
import { mountMinimap } from "./pc/minimap.js";
import { mountNotifications } from "./notifications/view.js";
import { hexColor } from "./html.js";

applyTextSize();
const params = new URLSearchParams(location.search);

const PLAYER_ID = "player_1";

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

/** The shield and name of the player's realm in the top bar; pressing it opens the court. */
function mountRealmButton(realm, onPress) {
  const btn = document.getElementById("btn-realm");
  if (hexColor(realm.color)) btn.style.setProperty("--realm", realm.color);
  btn.querySelector(".icon").outerHTML = shieldIcon(realm.color);
  document.getElementById("realm-name").textContent = realm.name;
  btn.dataset.hint = `${realm.name}: your ruler, commanders and captives (C)`;
  btn.addEventListener("click", onPress);
}

/** Start a single-player game: the player commands one realm, bots the others. */
async function start() {
  const debug = params.get("debug") === "1";
  const { loaded: { rules, world, mapData }, setup, host, resumed = false } = await chooseGame(params, PLAYER_ID, debug);
  const { realmId, difficulty, pace } = setup;
  knowArms(world.scenario.realms);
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
  /** The parts that need each other, filled in below. The phone's tabs come last, once the windows they open exist. */
  const page = { map: null, windows: null, advisor: null, modes: null, tabBar: { refresh() {}, close() {}, openPage(_page, _section) {} }, makeRoom };
  const selection = createSelection();
  const sounds = createSounds();
  const orders = createOrders({ host, world, playerId: PLAYER_ID, selection, onDone: () => windows.refresh(), onNewArmy: (id) => armies.pickArmy(id), onGiven: () => sounds.play("order") });
  const armies = createArmyControl({ page, world, engine, host, playerId: PLAYER_ID, realmId, selection, orders, isMobile });
  const { ownArmy, ownFleet, isOwn, pickArmy, pickArmies, pickFleet, toggleArmy, deselectArmy, whereIs, marchGroup, aim } = armies;
  const groups = createArmyGroups(host.gameId);
  const ctx = () => ({ world, engine, state: host.getState(), playerId: PLAYER_ID });
  const goTo = (id) => { if (Object.hasOwn(world.seas?.zones ?? {}, id)) { map.centerOn(id); return; } map.select(id); map.centerOn(id); };
  /** Court, Diplomacy and Trade: a window on a PC, pages of the Realm tab on a phone. */
  const openPage = (name, section = "") => { if (isMobile()) page.tabBar.openPage(name, section); else windows.court.open(name, section); };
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
    if (kind === "agents") { openPage("agents"); return; }
    if (kind === "trade") { openPage("trade"); return; }
    if (kind === "works") { const [what, pick] = id.split(":"); selection.works = { ...newWorks(), kind: what, pick: pick ?? null }; openPage("works"); return; }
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
  const atCourt = (b) => pressRealm(b, { selection, orders, openPage, refresh: () => windows.refresh(), ctx });

  const isTouch = () => document.body.dataset.input === "touch";
  /** Through hostile land nobody marches without the player saying so: the bar asks first (D-275). */
  const asks = (way) => Boolean(way?.ask);
  /** Send what is selected to a target of the map; with Shift it is one more stop on the way. */
  const command = (aimed, shift = false) => {
    if (!aimed && !shift && (ownArmy() || selection.group.length) && selection.mode !== "retreat") { // open water, or land outside the map
      orders.refuse("army", `An army can't stop there. ${isTouch() ? "Tap" : "Click"} a province or, to cross the sea, the coast where it should land.`);
      return;
    }
    if ((shift || selection.adding) && (aimed?.province || aimed?.road) && selection.any() && !selection.fleet) { armies.addStop(aimed); return; }
    const target = selection.onRoute(aimed);
    if (selection.fleet) { // it keeps its task there
      if (ownFleet() && target?.place) orders.give({ type: "MoveFleet", payload: { fleetId: selection.fleet, ...goalPayload(target) }, section: "army" });
      return;
    }
    if (selection.group.length) { if (target && asks(groupMarch(selection.group, target, ctx(), selection))) aim(aimed); else if (target) marchGroup(target); return; }
    if (!ownArmy()) return;
    if (selection.mode === "retreat") { if (target) aim(target); return; }
    if (target) { const way = wayInfo(selection.army, target, ctx(), selection.by); if (asks(way)) aim(aimed); else orders.march(target, way?.sea ? way.type : null); }
  };

  /** @type {ReturnType<typeof mountMinimap>|null} */
  let minimap = null;
  const map = page.map = mountMap(mapEl, {
    mapData, world, view: host.getState(), debug, playerRealm: realmId,
    buildingOrder: Object.keys(rules.data.buildings.buildings),
    isPort: (p) => hasPort(rules, p),
    seasonOf: (v) => seasonAt(rules.terrain, v.time, world.scenario.startSeason),
    crossings: crossingClock(rules, world),
    rules,
    foodMax: (p) => foodMaxDays(rules.buildings, p.fortLevel, p.buildings ?? {}),
    room: () => windowRoom(mapHeight),
    openingPad: document.body.dataset.layout === "mobile" ? {} : { left: windowPx() },
    onHover: (id, army, sea, battle) => { selection.hoveredBattle = battle; selection.hoveredSea = sea; selection.hovered = id; selection.hoveredArmy = army; windows.refreshTooltip(); },
    onHold: (at) => windows.explain(at),
    onSelect: (id) => {
      selection.province = id;
      orders.clearNotice();
      if (id) { page.tabBar.close(); windows.court.toggle(false); }
      if (id && isMobile() && selection.any()) { selection.pickArmy(null); map.selectArmies([]); } // one sheet at a time
      windows.refresh();
      makeRoom();
      if (id) map.reveal(id);
    },
    // While the bar waits for a target a click sends the army there (D-296), a tap aims first, with Shift it sets a stop; else it selects.
    onTap: ({ province, army, fleet, rider, battle, target, shift, x, y }) => {
      if (!shift && !selection.isAiming() && armies.doubleTapped(x, y, army)) return;
      if (army && shift && isOwn(army)) { toggleArmy(army); return; }
      if ((ownArmy() || selection.group.length) && (shift || (selection.adding && selection.isAiming())) && (target?.province || target?.road)) { armies.addStop(target); return; }
      if ((ownArmy() || selection.group.length) && selection.isAiming()) { if (target && isTouch()) aim(target); else command(target); return; }
      if (ownFleet() && selection.isAiming()) { if (target?.place && isTouch()) aim(target); else if (target?.place) command(target); return; }
      const lost = seenArmy(army) && host.getState().lastSeen?.[seenArmy(army)];
      if (lost) { map.select(lost.province); windows.showTab("troops"); return; } // an army out of sight: where it went
      if (army) { pickArmy(army); return; }
      if (fleet) { pickFleet(fleet); return; }
      if (rider) { pickArmy(rider); return; } // a commander on his way: the army he rides to
      if (battle && !selection.any()) { report.open(battle); return; }
      if (!province && selection.any()) deselectArmy(); // the sea clears both
      map.select(province);
    },
    // Right-click (PC): march at once, to a province or to a point of a road (D-108, D-249).
    onCommand: (target) => command(target),
    onLasso: pickArmies,
    // Dragging a selected army (D-228): with a mouse letting go orders it, as a right-click does; on a touch screen it asks first.
    mayDrag: ({ army, fleet }) => (army ? Boolean(ownArmy()) || isOwn(army) : Boolean(fleet) && ownFleet()),
    bending: () => armies.bending(),
    onGrip: (grip) => { selection.grip = grip; windows.refreshTooltip(); },
    onPull: (...a) => armies.pull(...a),
    onDrop: (target, touch) => { if (!target) windows.refresh(); else if (touch) aim(target); else command(target); },
    onView: (area) => minimap?.setView(area),
    onAim: (target) => { selection.aim = target; windows.refreshTooltip(); },
  });
  const windows = page.windows = mountWindows({
    world, engine, host, playerId: PLAYER_ID, realmId, debug, selection, orders, map, mapEl,
    actions: {
      onClose: () => map.select(null), onPick: goTo, onPickArmy: pickArmy, onGo: follow, onPress: atCourt,
      onArmies: (ids) => page.modes?.follow(ids),
      onCourt: (open) => { if (open && selection.province) map.select(null); makeRoom(); },
      onLists: () => page.tabBar.refresh(), onAsk: () => page.advisor.toggle(true), canAsk: () => page.advisor?.isUsable() ?? false, numbersOf: groups.of,
      onAction: ({ type, value }) => (type === "RaiseRealm" ? orders.raiseRealm(value) : orders.button(type, value)),
      bar: {
        onDeselect: deselectArmy, onCommand: armies.command, onPick: pickArmy, onStep: follow, onProvince: goTo, onDrop: toggleArmy, onGroupMove: () => { if (selection.target) marchGroup(selection.target); }, onTogether: armies.switchTogether, onUndo: orders.undo,
        onCancel: () => { selection.setMode(null); orders.clearNotice("army"); windows.refresh(); },
        onDropStop: armies.dropStop, onAddStop: armies.switchAdding,
        onWay: (by) => { selection.by = by || null; windows.refresh(); },
        onHold: (hold) => { selection.hold = hold; windows.refresh(); },
        onSplit: (unit, by, max) => { selection.splitBy(unit, by, max); windows.refresh(); },
        onAction: ({ type, value }) => orders.button(type, value),
        onFleet: (what) => orders.button("Fleet", what.startsWith("go:") ? `${what}:${Object.values(goalPayload(selection.target)).join("|")}` : what),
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

  const modes = page.modes = mountMapModes({
    el: document.getElementById("map-modes"), controls: /** @type {HTMLElement} */ (mapEl.querySelector(".map-controls")), map,
    ctx: () => ({ world, rules: engine.rules, state: host.getState(), realmId, armies: selection.armies() }),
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
    ctx: () => ({ world, rules, state: host.getState(), realmId }), onOpen: () => { menu.close(); notices.toggleLog(false); page.tabBar.close(); }, onAgain: () => newGame(true), onChronicle: () => chronicle.toggle(true),
  });
  const report = mountBattleReport({ el: document.getElementById("battle-report"), ctx: () => ({ world, rules, state: host.getState(), realmId }), onShow: (place) => { if (isMobile()) notices.toggleLog(false); chronicle.close(); goTo(place); } });
  const chronicle = mountChronicle({
    el: document.getElementById("chronicle"), btn: document.getElementById("btn-chronicle"), ctx: () => ({ world, rules, state: host.getState(), realmId, goals: goals.isOn() }),
    onOpen: () => { menu.close(); notices.toggleLog(false); page.tabBar.close(); victory.toggle(false); }, onReport: report.open,
  });
  const advisor = mountAdvisor({
    el: document.getElementById("advisor"), btn: document.getElementById("btn-advisor"), ctx, ask: host.advise, alerts: windows.alerts, hint: windows.hint, goals: () => goals.html(), onGo: follow,
    onOpen: () => { menu.close(); notices.toggleLog(false); page.tabBar.close(); victory.toggle(false); report.close(); chronicle.close(); },
  });
  page.advisor = advisor;
  /** The feedback window; the match waits while the player writes. */
  const tellUs = ({ error = "", onClose = () => {} }) => {
    const ran = !host.isPaused(), { layout, input } = document.body.dataset;
    if (ran) host.pause();
    openFeedback({
      facts: feedbackFacts({
        world, rules, state: host.getState(), realmId, difficulty, speed: host.getSpeed(), error,
        screen: `${layout} · ${input} · ${window.innerWidth} × ${window.innerHeight}${document.documentElement.dataset.text === "large" ? " · large text" : ""}`, browser: navigator.userAgent,
      }),
      onClose: () => { if (ran && !document.hidden) host.resume(); onClose(); },
    });
  };
  const menu = mountMenu({
    debug, playing: `${world.realms[realmId].name} · ${rules.data.difficulty.levels[difficulty].name} · ${rules.data.time.paces[pace].name} pace`, onNewGame: newGame,
    onSave: () => { navigator.storage?.persist?.(); saver.manual(); }, // ask the browser to keep it for good
    onFeedback: (onClose) => tellUs({ onClose }),
    onSaveFile: () => host.record().then((save) => keepAsFile(save)).then((name) => menu.news(`Your browser saves it as ${name}`, false), (err) => menu.news(`Not saved: ${err.message}`, true)),
    // The debug tools need a new page: with this game, or if it can't be saved, a new one as the same realm.
    onDebug: (sure) => leave((saved) => {
      const next = saved ? savedGameUrl(params, `auto_${host.gameId}`) : gameUrl(params, setup);
      if (debug) next.delete("debug"); else next.set("debug", "1");
      return next;
    }, sure),
    onOpen: () => { notices.toggleLog(false); page.tabBar.close(); victory.toggle(false); report.close(); chronicle.close(); advisor.close(); },
  });
  // Away from the page the game waits: it would have to catch up on hours at once (D-165).
  document.addEventListener("visibilitychange", () => { if (document.hidden) host.pause(); });
  const saver = createSaver({ host, onNews: menu.news, onUnsaved: (text) => notices.say(text) });

  const steward = mountSteward({
    menuEl: document.getElementById("menu-steward"), barEl: document.getElementById("steward-bar"), orders,
    ctx: () => ({ engine, state: host.getState(), playerId: PLAYER_ID }),
    onHandedOver: () => { menu.close(); page.tabBar.close(); if (selection.any()) deselectArmy(); if (selection.province) map.select(null); },
  });

  // Debug realm overview (?debug=1, D-091): the Realms button or O opens it, Esc closes it.
  const overview = debug ? mountOverview(world, engine, host, realmId) : null;
  // Notifications from the event log (M5, D-100): cards, the News log (N) and auto-pause.
  const notices = mountNotifications({
    onOpenLog: () => { menu.close(); page.tabBar.close(); },
    mapEl, logEl: document.getElementById("notice-log"),
    bells: /** @type {HTMLButtonElement[]} */ ([document.getElementById("btn-news"), document.querySelector('[data-nav="news"]')]),
    pauseBtn: /** @type {HTMLButtonElement} */ (document.getElementById("btn-autopause")),
    ctx: { world, rules: engine.rules, realmId }, host, loaded: resumed,
    onOpen: goTo, onGo: (page) => openPage(page), onReport: report.open, onChronicle: () => chronicle.toggle(true), onSounds: sounds.playOne,
  });
  mountSounds({ btn: document.getElementById("btn-sound"), row: document.getElementById("menu-volume"), sounds });
  mountTextSize(document.getElementById("btn-text"));
  const goals = mountGoals({ btn: document.getElementById("btn-goals"), ctx: () => ({ world, rules, state: host.getState(), realmId }), onMet: (title) => notices.say(`Council goal met: ${title}`, "star") });
  minimap = mountMinimap(document.getElementById("minimap"), { map, world, realmId, getState: host.getState });
  const home = mountHome(document.getElementById("home-panel"), {
    busy: () => map.moving(),
    ctx, alerts: windows.alerts, goals: () => goals.html({ title: "home-title" }),
    onAlert: windows.nextAlert, onGo: follow, onPage: openPage, onRanking: () => victory.toggle(true), onAsk: () => advisor.toggle(true), canAsk: advisor.isUsable,
    onWorks: (kind) => { selection.works = { ...newWorks(), kind }; openPage("works"); },
  });
  if (debug) mountFriendlyBots(host);
  if (debug) mountFullMap(host, () => { notices.skip(); map.update(host.getState()); windows.refresh(); modes.refresh(); });
  page.tabBar = mountTabBar({
    bar: document.getElementById("tabbar"), sheetEl, view: () => windows.courtView(), onGo: follow, onPress: atCourt, goals: () => goals.html(),
    ctx,
    clearMap: () => { if (selection.any()) deselectArmy(); if (selection.province) map.select(null); },
    windows: { news: { el: document.getElementById("notice-log"), toggle: notices.toggleLog }, menu },
  });
  const canDrag = () => isMobile() && !sideways();
  mountSheet(panelEl, { canDrag, onClose: () => map.select(null) });
  mountSheet(sheetEl, { canDrag, onClose: () => page.tabBar.close() });
  mountSheet(document.getElementById("notice-log"), { canDrag, onClose: () => notices.toggleLog(false) });
  mountHotkeys({ ctx, follow, host, selection, orders, armies, groups, map, windows, modes, notices, chronicle, advisor, isMobile, openPage });
  mapEl.removeAttribute("aria-busy");
  windows.refresh();
  startClock({
    host, engine,
    onState: (s) => eachOf([() => map.update(s), () => windows.tick(), () => overview?.refresh(), () => notices.refresh(), goals.refresh, () => victory.refresh(), () => chronicle.refresh(), () => steward.refresh(), () => minimap.refresh(), home.refresh]),
    onOver: () => { report.close(); chronicle.close(); advisor.close(); victory.toggle(true); },
    onTrouble: mountTrouble({ onReport: (error) => tellUs({ error }) }),
  });
}

document.body.insertAdjacentHTML("afterbegin", iconSprite());
applyLayout();
window.addEventListener("resize", applyLayout);
start().catch((err) => {
  document.getElementById("new-game").remove();
  document.getElementById("map").textContent = `The game could not start (${err.message}). Check your connection and reload the page.`;
  console.error(err);
});
