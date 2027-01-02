// Selecting armies and fleets and telling them what to do: what a click on the map, the army bar
// and the hotkeys share. The parts of the page it moves (map, windows, tabs) are in `page`.

import { armyAnywhere, voyageZone } from "../engine/index.js";
import { armyInfo, marchGoal } from "./panels/army.js";
import { wayInfo } from "./panels/crossing.js";
import { bentStops } from "./map/bends.js";
import { fleetInfo } from "./panels/fleet.js";
import { groupBlocked, groupInfo, groupMarch, groupOrders } from "./panels/armyGroup.js";
import { isDoubleTap } from "./map/gestures.js";
import { targetPayload } from "./map/roads.js";

/** localStorage key: do a group's armies arrive together (an interface preference)? On unless switched off. */
const TOGETHER_KEY = "medieval.arriveTogether";
function readTogether() {
  try { return localStorage.getItem(TOGETHER_KEY) !== "0"; } catch { return true; }
}

/**
 * @param {object} o
 * @param {{map: any, windows: any, tabBar: any, makeRoom: () => void}} o.page  filled in as the page is built
 * @param {any} o.world
 * @param {any} o.engine
 * @param {any} o.host
 * @param {string} o.playerId
 * @param {string} o.realmId
 * @param {any} o.selection
 * @param {any} o.orders
 * @param {() => boolean} o.isMobile
 */
export function createArmyControl({ page, world, engine, host, playerId, realmId, selection, orders, isMobile }) {
  const ctx = () => ({ world, engine, state: host.getState(), playerId });
  const ownArmy = () => {
    const a = selection.army && armyAnywhere(host.getState(), selection.army);
    return a && a.owner === realmId ? a : null;
  };
  const deselectArmy = () => { selection.pickArmy(null); page.map.selectArmies([]); orders.clearNotice("army"); page.windows.refresh(); page.makeRoom(); };
  /** Select an army: the army bar opens, not the province window. On a phone it takes the sheet's place. */
  const pickArmy = (id) => {
    if (!armyAnywhere(host.getState(), id)) return;
    if (isMobile() && selection.province) page.map.select(null);
    page.tabBar.close();
    if (selection.army !== id) orders.clearNotice("army");
    selection.pickArmy(id);
    page.map.selectArmies([id]);
    page.windows.refresh();
    page.makeRoom();
    page.map.reveal(whereIs(id));
  };
  /** The province an army is in, or the sea. */
  const whereIs = (id) => {
    const state = host.getState(), v = state.voyages[id];
    return v ? voyageZone(world, v, state.time) : state.armies[id]?.location ?? null;
  };
  /** Select a fleet (D-193): the bar shows it as it does an army. */
  const pickFleet = (id) => {
    if (!host.getState().fleets[id]) return;
    if (isMobile() && selection.province) page.map.select(null);
    page.tabBar.close();
    if (selection.fleet !== id) orders.clearNotice("army");
    selection.pickFleet(id);
    page.map.selectFleet(id);
    page.windows.refresh();
    page.makeRoom();
    const f = host.getState().fleets[id];
    if (isMobile()) page.map.reveal(f.move?.leg.to ?? f.at); // on PC the map stays put under the mouse
  };
  const ownFleet = () => host.getState().fleets[selection.fleet]?.owner === realmId;
  /** Select several own armies at once (D-170); one is selected as usual, none clears. */
  const pickArmies = (ids) => {
    if (ids.length === 1) { pickArmy(ids[0]); return; }
    if (!ids.length) { if (selection.any()) deselectArmy(); return; }
    if (isMobile() && selection.province) page.map.select(null);
    page.tabBar.close();
    orders.clearNotice("army");
    selection.pickArmies(ids);
    page.map.selectArmies(ids);
    page.windows.refresh();
    page.makeRoom();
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
    const m = groupMarch(selection.group, target, ctx(), selection);
    if (!m) { orders.refuse("army", "They are already there or on their way."); return; }
    orders.each(groupOrders(m, targetPayload(target), state.time),
      (n) => (n > 1 && m.together ? `Order given: ${n} armies will arrive together.` : `Order given: ${n === 1 ? "one army is" : `${n} armies are`} on the way.`), m.together);
  };
  selection.together = readTogether();
  const switchTogether = () => {
    selection.together = !selection.together;
    try { localStorage.setItem(TOGETHER_KEY, selection.together ? "1" : "0"); } catch { /* not kept: fine */ }
    page.windows.refresh();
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
    tapped = army && isOwn(army) ? { ...now, view: page.map.armiesInView() } : null;
    return false;
  };
  /** The commands of a group: Move, Halt, Merge (D-170). */
  const groupCommand = (id) => {
    const state = host.getState();
    const g = groupInfo(selection.group, null, ctx());
    const why = groupBlocked(id, g);
    orders.clearNotice("army");
    if (why) orders.refuse("army", `${why}.`);
    else if (id === "move") { selection.setMode(selection.mode === "move" ? null : "move"); page.windows.refresh(); }
    else if (id === "force") {
      const on = !g.forced;
      orders.each(g.armies.filter((a) => !a.fighting && a.forced !== on).map((a) => ({ type: on ? "ForceMarch" : "StopForceMarch", payload: { armyId: a.id } })), () => (on ? "They will hurry." : "They go at their usual pace."));
    } else if (id === "pack") {
      const on = !g.pack;
      orders.each(g.armies.filter((a) => !a.fighting && a.pack !== on).map((a) => ({ type: on ? "PackHorses" : "StopPackHorses", payload: { armyId: a.id } })), () => (on ? "Pack horses carry their food now." : "The pack horses have gone home."));
    } else if (id === "halt") orders.each(g.armies.filter((a) => a.moving).map((a) => ({ type: "Halt", payload: { armyId: a.id } })), (n) => (n === 1 ? "One army has halted." : `${n} armies have halted.`));
    else orders.each(g.merges.flatMap((m) => m.from.map((armyId) => ({ type: "Merge", payload: { armyId, intoArmyId: m.into } }))), () => "The armies have joined.");
  };
  /** Shift + click (D-275): the way of the selected armies goes through there, and ends there until the next one. */
  const addStop = (target) => {
    if (!selection.isRouting() && selection.armies().every((id) => host.getState().voyages[id])) { orders.refuse("army", "Ships sail straight to a coast: only the way to the ships can have stops."); return; }
    selection.addStop(target);
    orders.clearNotice("army");
    page.windows.refresh();
    page.makeRoom();
  };
  /** Its way as it can be bent (D-299): where it goes, and the stops on it. Null: there is none, or it is not his to change. */
  const wayNow = () => {
    if (selection.isAiming()) return selection.mode === "move" && selection.target && !selection.target.place ? { by: selection.by, via: [], ...selection.target } : null;
    const a = ownArmy(), m = a?.move, ships = host.getState().embarks[a?.id];
    if (!m || m.retreat) return null;
    const goal = marchGoal(a);
    return { by: ships ? "sea" : "land", via: m.via ?? [], ...(ships ? { province: ships.dest } : goal.toward === undefined ? { province: goal.province } : { road: { a: goal.province, b: goal.toward, f: goal.frac } }) };
  };
  /** Which way on the map can be taken hold of: the one being planned, or the one under way. @returns {"plan"|"way"|null} */
  const bending = () => (selection.isAiming() ? (wayNow() ? "plan" : null) : selection.army && !selection.fleet ? "way" : null);
  /** The way is pulled to a target, or let go there (`done`); without a target nothing changes, or with `remove` the stop is taken away. */
  const pull = (grip, target, done = false, remove = false) => {
    const { by, ...way } = wayNow() ?? {};
    const change = way.via && grip.index <= way.via.length && (target || remove) ? { ...way, via: bentStops(way.via, grip, target?.road ?? target?.province ?? null) } : null;
    selection.pulled = done || !change ? null : { ...change, by };
    if (!done || !change) { page.windows.refreshTooltip(); return; }
    orders.clearNotice("army");
    if (selection.isAiming()) { selection.target = change; page.windows.refresh(); return; }
    const plan = wayInfo(selection.army, change, ctx(), by);
    if (plan?.blocked) orders.refuse("army", `${plan.blocked}.`);
    else if (plan?.ask) { selection.setMode("move"); Object.assign(selection, { target: change, by }); page.windows.refresh(); page.makeRoom(); }
    else if (plan) orders.march(change, plan.sea ? plan.type : null);
  };
  const switchAdding = () => { selection.adding = !selection.adding; page.windows.refresh(); };
  const dropStop = () => { selection.dropStop(); orders.clearNotice("army"); page.windows.refresh(); };
  /** Point the selected army at a target: the bar asks to confirm it. On a road (D-249) it stops at that point, and one army is offered the town too. */
  const aim = (target) => {
    if (selection.isRouting() || (selection.adding && selection.mode === "move")) { addStop(target); return; }
    const town = target.road && target.near;
    if (town && (selection.mode === "retreat" || !selection.group.length)) selection.aimAt({ province: town }, target.road);
    else selection.aimAt(target);
    orders.clearNotice("army");
    page.windows.refresh();
    page.makeRoom();
    if (target.province ?? target.place) page.map.reveal(target.province ?? target.place);
  };
  /** One army's buttons: most start something, Halt and Pillage are orders. */
  const armyCommand = (id) => {
    if (!ownArmy()) return;
    const info = armyInfo(selection.army, null, ctx());
    if (!info?.commandable) return;
    orders.clearNotice("army");
    if (info.blocked[id]) { orders.refuse("army", `${info.blocked[id]}.`); return; }
    if (id === "halt") orders.button("Halt", "");
    else if (id === "raid") orders.button(info.raiding ? "StopPillage" : "Pillage", "");
    else if (id === "force") orders.button(info.forced ? "StopForceMarch" : "ForceMarch", "");
    else if (id === "pack") orders.button(info.pack ? "StopPackHorses" : "PackHorses", "");
    else if (id === "merge" && info.together.length === 1) orders.button("Merge", info.together[0].id);
    else { selection.setMode(selection.mode === id ? null : id); page.windows.refresh(); }
  };
  /** Move, Split, Merge and Pay off of a fleet; why one can't be used now is said in the bar. */
  const fleetCommand = (id) => {
    if (!ownFleet()) return;
    const info = fleetInfo(selection.fleet, null, ctx());
    if (!info?.commandable) return;
    orders.clearNotice("army");
    if (!["move", "split", "merge", "disband"].includes(id)) return;
    if (info.blocked[id]) { orders.refuse("army", `${info.blocked[id]}.`); return; }
    selection.setMode(selection.mode === id ? null : id);
    page.windows.refresh();
  };
  const command = (id) => (selection.fleet ? fleetCommand(id) : selection.group.length ? groupCommand(id) : armyCommand(id));

  return { ownArmy, ownFleet, isOwn, pickArmy, pickArmies, pickFleet, toggleArmy, deselectArmy, whereIs, marchGroup, switchTogether, doubleTapped, aim, addStop, dropStop, switchAdding, bending, pull, command };
}
