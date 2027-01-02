// Keeps the panels, tooltips and resource bar in step with the game and the selection (split from
// main.js, M5.5). Everything is read from the state and the rules; refreshing is cheap when nothing
// changed.

import { finishedLineHtml, greatWorkHtml, greatWorkInfo, isFinished } from "./panels/greatWork.js";
import { harmHtml, harmOffer, missionHtml, missionOffer, watchHtml, watchInfo } from "./panels/agents.js";
import { armyAnywhere, taxLevel } from "../engine/index.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { seenArmy } from "./map/armies.js";
import { riderOf } from "./map/riders.js";
import { riderTipHtml } from "./panels/commander.js";
import { lastSeenInfo, lastSeenTipHtml } from "./panels/sight.js";
import { patchHtml } from "./dom/patch.js";
import { provinceInfo, provinceLineHtml, provinceTooltipHtml } from "./panels/provinceInfo.js";
import { mountProvincePanel } from "./panels/provincePanel.js";
import { buildInfo, buildSectionHtml } from "./panels/build.js";
import { recruitInfo, recruitSectionHtml } from "./panels/recruit.js";
import { armyBarHtml, armyInfo, groupTold, wayTold } from "./panels/army.js";
import { groupBarHtml, groupInfo, groupMarch, groupTooltipHtml } from "./panels/armyGroup.js";
import { battlefieldTipHtml } from "./panels/battleReport.js";
import { fleetBarHtml, fleetInfo, fleetStatus, fleetTipHtml, goalName, goalOf, seaTipHtml, voyageTipHtml } from "./panels/fleet.js";
import { mountArmyBar } from "./panels/armyBar.js";
import { captureAlert, captureInfo, captureSectionHtml, captureTooltipHtml } from "./panels/capture.js";
import { wayInfo, wayTooltipHtml } from "./panels/crossing.js";
import { createChores } from "./chores.js";
import { mountAlerts } from "./panels/alerts.js";
import { mountHints } from "./panels/hints.js";
import { mountOutliner } from "./panels/outliner.js";
import { mountRealmWindow } from "./pc/realmWindow.js";
import { realmEconomy, resourceBarHtml, resourceTipHtml } from "./panels/resourceBar.js";
import { seasonLine } from "./panels/topBar.js";
import { armyTipHtml, tipHtml } from "./panels/tips.js";
import { stepperHtml, stepsOf } from "./parts/stepper.js";
import { mountElementTips, mountTooltip } from "./parts/tooltip.js";

/** Narrower than this, the list of the realm starts folded. */
const OUTLINER_OPEN_PX = 1200;
/**
 * @param {object} o
 * @param {any} o.world
 * @param {any} o.engine
 * @param {any} o.host
 * @param {string} o.playerId
 * @param {string} o.realmId
 * @param {boolean} o.debug
 * @param {ReturnType<typeof import("./selection.js").createSelection>} o.selection
 * @param {{notice: (section: string) => string, done: () => string}} o.orders
 * @param {any} o.map  the mounted map (ui/map/mapView.js)
 * @param {HTMLElement} o.mapEl
 * @param {{onClose: () => void, onPickArmy: (id: string) => void, onGo: (kind: string, id: string) => void, onPress: (b: HTMLElement) => boolean, onCourt: (open: boolean) => void, onLists: () => void, numbersOf: (id: string) => string[], bar: Parameters<typeof mountArmyBar>[1], onPick: (id: string) => void, onAction: (a: {type: string, value: string}) => void}} o.actions
 */
export function mountWindows({ world, engine, host, playerId, realmId, debug, selection, orders, map, mapEl, actions }) {
  const panel = mountProvincePanel(document.getElementById("province-panel"), { debug, ...actions, onView: () => refreshPanel() });
  const bar = mountArmyBar(document.getElementById("army-bar"), actions.bar);
  const tooltip = mountTooltip(mapEl, () => [...mapEl.querySelectorAll(".way-label")]);
  const resourcesEl = document.getElementById("resources");
  const seasonEl = document.getElementById("clock-season");
  let resourcesHtml = "";
  let economy = realmEconomy(world, engine.rules, host.getState(), realmId);
  const tips = mountElementTips(document.body, (key) => tipFor(key));
  const context = () => ({ world, engine, state: host.getState(), playerId });
  const courtView = () => ({ ...selection, captiveNotice: orders.notice("captives"), courtNotice: orders.notice("court"), dipNotice: orders.notice("diplomacy"), tradeNotice: orders.notice("trade"), agentsNotice: orders.notice("agents"), ruleNotice: orders.notice("rules"), taxNotice: orders.notice("taxes"), worksNotice: orders.notice("works") });
  const outliner = mountOutliner(document.getElementById("outliner"), {
    ctx: context, view: () => ({ ...selection, numbers: actions.numbersOf }), onGo: actions.onGo, startOpen: window.innerWidth >= OUTLINER_OPEN_PX,
  });
  const court = mountRealmWindow(document.getElementById("realm-window"), {
    name: world.realms[realmId].name, ctx: context, view: courtView, onGo: actions.onGo, onPress: actions.onPress, onToggle: actions.onCourt,
  });
  const alerts = mountAlerts(document.getElementById("alerts"), { ctx: context, onGo: actions.onGo, onAsk: actions.onAsk, canAsk: actions.canAsk });
  const hints = mountHints({ el: document.getElementById("hint"), btn: document.getElementById("btn-hints"), ctx: () => ({ ...context(), fast: host.getSpeed() > engine.rules.time.gameSpeeds.singleplayerDefault }), onGo: actions.onGo });
  window.addEventListener("pointerdown", () => { if (held) { held = null; tooltip.hide(); } }, { capture: true });

  /** The content of an element's tooltip, by its data-tip ("resource:gold"). */
  function tipFor(key) {
    const [kind, id] = key.split(":");
    if (kind === "resource") return resourceTipHtml(economy.find((e) => e.id === id), id === "gold" ? taxLevel(engine.rules, host.getState(), realmId) : null);
    if (kind === "alert") return alerts.tip(id);
    return tipHtml(key, context());
  }

  /** The card of our Great Work, in the city where it stands. */
  const workCard = (id, ctx) => (world.realms[realmId].greatWork?.provinceId === id ? cardOf(greatWorkInfo(ctx)) : {});
  const cardOf = (w) => (isFinished(w) ? { end: finishedLineHtml(w) } : { top: greatWorkHtml(w, { notice: orders.notice("great") }) });

  /** The arrows to the one before and after in a window's head (D-312). */
  const arrows = (kind, id) => { const ctx = context(); return stepperHtml(stepsOf(kind, id, ctx), ctx); };

  /** Show the selected province in the panel, or close it. */
  function refreshPanel() {
    const ctx = context();
    const id = selection.province;
    const info = id && provinceInfo(id, { world, rules: engine.rules, view: ctx.state, realmId });
    if (!info) { panel.hide(); return; }
    const own = info.owner?.id === realmId;
    const tab = panel.tabFor(own);
    const view = panel.view(id);
    const content = tab === "build" ? buildSectionHtml(buildInfo(id, ctx), orders.notice("build"), { ...view, work: workCard(id, ctx) })
      : tab === "recruit" ? recruitSectionHtml(recruitInfo(id, ctx), orders.notice("recruit"), view) : "";
    const capture = captureInfo(id, ctx);
    panel.show(info, {
      own, tab, content, folds: view.folds, stepper: arrows("province", id),
      capture: captureSectionHtml(capture, orders.notice("capture")),
      agents: tab !== "overview" ? "" : own ? watchHtml(watchInfo(id, ctx), orders.notice("agents")) : missionHtml(missionOffer("scout", id, ctx), orders.notice("agents")) + harmHtml(harmOffer(id, ctx), Boolean(view.folds.sabotage)),
      alert: captureAlert(capture),
    });
  }

  /** Show the selected army in the bar, or close it. */
  function refreshArmy() {
    if (selection.fleet) return refreshFleet();
    if (selection.group.length) return refreshGroup();
    const { army, target, near, hold, mode, split } = selection;
    const info = army && armyInfo(army, target, context(), { near, hold, by: selection.by, assault: mode === "assault", commander: mode === "commander" });
    if (army && !info) { selection.pickArmy(null); map.selectArmies([]); } // destroyed
    map.setAiming(Boolean(info) && selection.isAiming());
    if (!info) { bar.hide(); return null; }
    bar.show(army, armyBarHtml(info, { stepper: arrows("army", army), mode, split, by: selection.by, adding: selection.adding, notice: orders.notice("army"), done: orders.done(), undo: orders.canUndo(), input: document.body.dataset.input === "touch" ? "touch" : "pc" }));
    return info;
  }

  /** The selected fleet in the bar (D-193). */
  function refreshFleet() {
    const { fleet, target, mode, split } = selection;
    const info = fleetInfo(fleet, target, context());
    if (!info) { selection.pickArmy(null); map.selectArmies([]); bar.hide(); return null; } // sunk, or out of sight
    map.setAiming(selection.isAiming() && info.commandable);
    bar.show(fleet, fleetBarHtml(info, { stepper: arrows("fleet", fleet), mode, split, notice: orders.notice("army"), done: orders.done(), undo: orders.canUndo(), input: document.body.dataset.input === "touch" ? "touch" : "pc" }));
    return null;
  }

  /** Several armies in the bar (D-170). Those that are gone drop out; the last one left is shown by itself. */
  function refreshGroup() {
    const { armies } = host.getState();
    const left = selection.group.filter((id) => armies[id]?.owner === realmId);
    if (left.length < selection.group.length) {
      const { mode, target } = selection;
      selection.pickArmies(left);
      if (left.length > 1) Object.assign(selection, { mode, target });
      map.selectArmies(left);
      if (left.length < 2) return refreshArmy();
    }
    map.setAiming(selection.isAiming());
    bar.show("group", groupBarHtml(groupInfo(selection.group, selection.target, context(), selection), { mode: selection.mode, adding: selection.adding, together: selection.together, notice: orders.notice("army"), done: orders.done(), undo: orders.canUndo(), input: document.body.dataset.input === "touch" ? "touch" : "pc" }));
    return null;
  }

  /** The top bar: season and VP, stock and net per hour of the player's realm, and the open resource tooltip. */
  function refreshTopBar() {
    const view = host.getState();
    const line = seasonLine({ world, rules: engine.rules, state: view, realmId });
    if (seasonEl.textContent !== line) seasonEl.textContent = line;
    economy = realmEconomy(world, engine.rules, view, realmId);
    const html = resourceBarHtml(economy, { unpaid: view.realms[realmId].upkeepUnpaid && !view.result && view.realms[realmId].status === "active" });
    if (html !== resourcesHtml) { patchHtml(resourcesEl, html); resourcesHtml = html; }
    tips.refresh();
  }

  /** A fleet, a commander on his way (riders.js), or a sea. */
  const seaTip = (id, ctx) => (riderOf(id) ? riderTipHtml(ctx.state.characters[riderOf(id)], ctx) : ctx.state.fleets?.[id] ? fleetTipHtml(fleetInfo(id, null, ctx)) : seaTipHtml(id, ctx));

  /** An army, and those on the same spot that its mark stands for. */
  const armyTip = (id, ctx) => armyTipHtml(armyInfo(id, null, ctx, {}), engine.rules, map.othersAt(id).map((o) => armyInfo(o, null, ctx, {})).filter(Boolean));

  /** What a long press shows: the army there, or the province. */
  function tileTip(at, ctx) {
    if (at.sea) return seaTip(at.sea, ctx);
    const lost = lastSeenInfo(seenArmy(at.army), { world, view: ctx.state });
    if (lost) return lastSeenTipHtml(lost);
    if (at.army && armyAnywhere(ctx.state, at.army)) return armyTip(at.army, ctx);
    const info = at.province && provinceInfo(at.province, { world, rules: engine.rules, view: ctx.state, realmId });
    return info ? provinceTooltipHtml(info, { hover: false }) + captureTooltipHtml(captureInfo(at.province, ctx)) : "";
  }

  /** Over the way of an army that can be bent (D-299). */
  const gripTipHtml = (grip) => (grip.stop ? `<strong>Stop ${grip.index + 1}</strong><p class="muted">Drag it elsewhere, or click to remove it</p>` : `<strong>Pull the way</strong><p class="muted">over a town or a road to add a stop there</p>`);
  /** While an army is dragged, letting go gives the order; after Move a click does (D-228, D-296). */
  const how = (html) => (map.carrying() ? html.replace("Right-click:", "Let go:") : selection.mode === "move" ? html.replace("Right-click:", "Click:").replace("Choose with Move (M).", "Choose it in the bar below.") : html);
  /** A proposed march for the map: its way, and what to write at its end. */
  const wishOf = (p, ctx) => ({ path: p.path, point: p.point, line: p.line, back: p.back, name: p.road ? p.fort || "On the road" : p.provinceName, eta: p.eta ?? ctx.state.time + p.hours * MS_PER_HOUR, startAt: p.startAt, times: p.times, via: p.via ?? (selection.target ? [] : undefined) });
  /** The same for the way the selected army or fleet is on. */
  function toldOf(ctx) {
    const { army, fleet } = selection, f = ctx.state.fleets?.[fleet];
    if (f?.owner === realmId && f.move) return { [fleet]: { name: goalName(world, ...goalOf(f.move)), eta: fleetStatus(f, ctx).etaAt } };
    if (selection.group.length) return groupTold(selection.group, ctx);
    const told = army && armyAnywhere(ctx.state, army)?.owner === realmId ? wayTold(army, ctx) : null;
    return told ? { [army]: told } : {};
  }
  /** @type {{province: string|null, army: string|null, x: number, y: number}|null} */
  let held = null;
  /**
   * Hover tooltip (mouse only) and the route preview (D-095). With an own army selected, what the
   * mouse is over (PC) or else the target in the army bar (both layouts) gets a proposed route on
   * the map; the tooltip then starts with its length and warnings, and right-click confirms.
   * Without a route, the tooltip is hidden over the selected province, which the window shows.
   */
  function refreshTooltip(shownArmy = selection.army ? armyInfo(selection.army, selection.target, context(), selection) : null) {
    const ctx = context();
    const { army, group, hovered, mode } = selection;
    const { pulled } = selection;
    const aim = pulled ?? selection.onRoute(selection.aim);
    const march = group.length && (aim ?? selection.target) ? groupMarch(group, aim ?? selection.target, ctx, selection) : null;
    const sailing = selection.fleet && ctx.state.fleets?.[selection.fleet]?.owner === realmId ? fleetInfo(selection.fleet, aim ?? selection.target, ctx) : null;
    map.setVoyage(sailing?.order && !sailing.order.blocked ? { path: sailing.order.path, back: sailing.order.back, stop: sailing.order.stop, name: sailing.order.name, eta: ctx.state.time + sailing.order.hours * MS_PER_HOUR } : null);
    const hoverRoute = army && aim && mode !== "retreat" ? wayInfo(army, aim, ctx, pulled ? pulled.by : selection.by) : null;
    const shown = hoverRoute ?? (mode === "move" ? shownArmy?.order : null);
    if (group.length) map.setRoutePreview((march?.going ?? []).map((a, i, all) => ({ armyId: a.id, ...wishOf(a.preview, ctx), ...(i < all.length - 1 && { name: "" }) })));
    else map.setRoutePreview(shown && !shown.blocked && (shown.path.length || shown.point || shown.line) ? { armyId: army, ...wishOf(shown, ctx) } : null);
    map.setTold(toldOf(ctx));
    if (held) { // a long press on a touch screen: stays until the next touch
      const html = tileTip(held, ctx);
      if (html) tooltip.showAt(html, held.x, held.y); else held = null;
      return;
    }
    if (selection.grip && !pulled) { tooltip.show(gripTipHtml(selection.grip)); return; }
    if (sailing?.order && aim?.place && !selection.hoveredArmy) {
      const { hoveredSea } = selection;
      tooltip.show(how(voyageTipHtml(sailing)) + (hoveredSea && hoveredSea !== selection.fleet ? seaTip(hoveredSea, ctx) : ""));
      return;
    }
    if (selection.hoveredSea && !selection.hoveredArmy && !hoverRoute && !(march && aim)) { tooltip.show(seaTip(selection.hoveredSea, ctx)); return; }
    if (selection.hoveredArmy && !hoverRoute && !(march && aim)) {
      const lost = lastSeenInfo(seenArmy(selection.hoveredArmy), { world, view: ctx.state });
      tooltip.show(lost ? lastSeenTipHtml(lost) : armyTip(selection.hoveredArmy, ctx));
      return;
    }
    const field = selection.hoveredBattle && !hoverRoute && !(march && aim) ? battlefieldTipHtml(selection.hoveredBattle, ctx) : "";
    if (field) { tooltip.show(field); return; }
    const info = hovered && (hovered !== selection.province || hoverRoute || (march && aim)) && provinceInfo(hovered, { world, rules: engine.rules, view: ctx.state, realmId });
    if (!info) { tooltip.hide(); return; }
    tooltip.show(how(hoverRoute ? wayTooltipHtml(hoverRoute) : march && aim ? groupTooltipHtml(march) : "") + (hoverRoute || (march && aim) ? provinceLineHtml(info) : provinceTooltipHtml(info) + captureTooltipHtml(captureInfo(hovered, ctx))));
  }

  const chores = createChores([
    { every: 100, run: refreshPanel },
    { every: 100, run: () => { refreshTooltip(refreshArmy()); actions.onArmies(selection.armies()); } },
    { every: 250, run: refreshTopBar },
    { every: 400, run: () => { outliner.refresh(); court.refresh(); actions.onLists(); } },
    { every: 400, run: () => alerts.refresh() },
    { every: 400, run: hints.refresh },
  ], { busy: () => map.moving() });

  return {
    isPanelOpen: () => panel.isOpen(),
    refreshTooltip: () => refreshTooltip(),
    /** Long press on the map: explain what is there until the next touch. */
    explain(at) { held = at; refreshTooltip(); },
    openTip: tips.open,
    /** Go to the next case of an alert (Tab). @param {string} id */
    nextAlert(id) { alerts.refresh(); return alerts.next(id); },
    alerts: () => alerts.list(),
    /** The hint of the moment, or null. */
    hint: () => hints.current(),
    toggleOutliner: () => outliner.toggle(),
    /** Between the armies and the provinces of the list (E). */
    flipOutliner: () => outliner.flip(),
    courtView,
    /** The window of the realm (PC). */
    court,
    /** Everything now, after an order or a selection. */
    refresh: chores.all,
    /** After the game moved on: a part of it each frame (ui/chores.js). */
    tick: chores.tick,
    /** Show a tab of whatever province is open. */
    showTab: (tab) => panel.openTab(tab),
    /** Open a tab of the player's own province and focus its first usable order (hotkeys B and R), or the tab. */
    openTab(tab, buttonSelector = "") {
      if (host.getState().provinces[selection.province]?.owner !== realmId) return;
      panel.openTab(tab);
      const button = (buttonSelector ? document.querySelector(`#tab-body ${buttonSelector}`) : null) ?? document.getElementById(`tab-${tab}`);
      /** @type {HTMLElement|null} */ (button)?.focus({ preventScroll: true });
    },
  };
}
