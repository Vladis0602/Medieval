// Puts the army bar on the page (D-108): at the bottom of the map on a PC, at the bottom of the
// screen on a phone (styles.css). The content comes from army.js; what was pressed goes to main.js.

import { patchHtml } from "../dom/patch.js";
import { keepStep } from "../parts/stepper.js";
import { mountCardDrag } from "../parts/cardDrag.js";

/**
 * @param {HTMLElement} el  hidden while no army is selected
 * @param {object} on
 * @param {() => void} on.onDeselect
 * @param {(id: string) => void} on.onCommand   move, halt, split, merge, disband, raid, retreat, assault, engines, orders, commander
 * @param {() => void} on.onCancel              back to the commands
 * @param {(hold: boolean) => void} on.onHold   hold the road instead of going to the province
 * @param {(unit: string, by: number, max: number) => void} on.onSplit   one company more or fewer
 * @param {(id: string) => void} on.onPick      select only this army of a group (D-170)
 * @param {(id: string) => void} [on.onProvince]  the window of the province the army is in (D-288)
 * @param {(id: string) => void} on.onDrop      take it out of the group
 * @param {() => void} on.onGroupMove           march the group to the target picked
 * @param {(what: string) => void} [on.onFleet]  a button of the fleet bar: "task:raid", "go:guard" (D-193)
 * @param {(by: string) => void} [on.onWay]  "land" or "sea" (D-198)
 * @param {() => void} [on.onDropStop]           take back the last stop of a way (D-275)
 * @param {() => void} [on.onAddStop]            every click sets a stop, or no longer (D-299)
 * @param {(kind: string, id: string) => void} [on.onStep]  the arrows: to the next army or fleet (D-312)
 * @param {() => void} [on.onUndo]               take the last march back (D-296)
 * @param {() => void} on.onTogether            switch "Arrive together" (D-171)
 * @param {(o: {type: string, value: string}) => void} on.onAction  an order: Move, Redirect, Merge, Split, standing orders
 */
export function mountArmyBar(el, { onDeselect, onCommand, onCancel, onHold, onSplit, onAction, onPick, onStep = () => {}, onDrop, onGroupMove, onTogether, onUndo = () => {}, onProvince = () => {}, onFleet = () => {}, onWay = () => {}, onDropStop = () => {}, onAddStop = () => {} }) {
  let html = "";
  let shown = "";
  const cards = mountCardDrag(el, (value) => onAction({ type: "PassStrength", value }));
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b || !el.contains(b)) return;
    const d = b.dataset;
    if (d.step) onStep(...d.step.split(":"));
    else if (d.command) onCommand(d.command);
    else if (d.fleet) onFleet(d.fleet);
    else if (d.pickArmy) onPick(d.pickArmy);
    else if (d.province) onProvince(d.province);
    else if (d.dropArmy) onDrop(d.dropArmy);
    else if (b.hasAttribute("data-group-move")) onGroupMove();
    else if (b.hasAttribute("data-group-together")) onTogether();
    else if (b.hasAttribute("data-deselect-army")) onDeselect();
    else if (b.hasAttribute("data-army-cancel")) onCancel();
    else if (b.hasAttribute("data-undo")) onUndo();
    else if (d.by !== undefined && !d.splitUnit) onWay(d.by);
    else if (b.hasAttribute("data-drop-stop")) onDropStop();
    else if (b.hasAttribute("data-add-stop")) onAddStop();
    else if (d.hold) onHold(d.hold === "1");
    else if (d.splitUnit) onSplit(d.splitUnit, Number(d.by), Number(d.max));
    else if (b.hasAttribute("data-split-go")) onAction({ type: "Split", value: "" });
    else if (b.hasAttribute("data-disband-go")) onAction({ type: "Disband", value: "" });
    else if (d.spy) onAction({ type: "Agent", value: d.spy });
    else if (d.lead) onAction({ type: "AssignCommander", value: d.lead });
    else if (d.relieve) onAction({ type: "AssignCommander", value: `${d.relieve}:off` });
    else if (b.hasAttribute("data-appoint")) onAction({ type: "AppointCommander", value: "" });
    else if (d.siegeOrder) onAction({ type: "SetSiegeOrder", value: d.siegeOrder });
    else if (d.siege) onAction({ type: "SiegeStance", value: d.siege });
    else if (d.buildEngine) onAction({ type: "BuildEngine", value: d.buildEngine });
    else if (d.cancelEngine) onAction({ type: "CancelEngine", value: d.cancelEngine });
    else if (b.hasAttribute("data-assault-go")) onAction({ type: "Assault", value: "" });
    else if (d.merge) onAction({ type: "Merge", value: d.merge });
    else if (d.move) onAction({ type: d.move, value: d.target ?? "" });
    else if (d.standing) onAction({ type: d.standing === "set" ? "SetStandingOrder" : "ClearStandingOrder", value: d.target ?? "" });
  });
  return {
    /** Show an army, or refresh it in place (ui/dom/patch.js). */
    show(armyId, next) {
      if (armyId !== shown) cards.clear();
      if (armyId !== shown) keepStep(el, () => { el.innerHTML = next; }); else if (next !== html) patchHtml(el, next);
      html = next;
      shown = armyId;
      cards.mark();
      el.hidden = false;
    },
    hide() {
      if (el.hidden) return;
      el.hidden = true;
      el.innerHTML = "";
      cards.clear();
      html = shown = "";
    },
    isOpen: () => !el.hidden,
  };
}
