// The keys of the game page (GDD §21). Those of the map itself (WASD, + −, Home) are in map/keyPan.js.

import { isTyping, onHotkey } from "./keys.js";
import { groupKey } from "./armyGroups.js";
import { stepsOf } from "./parts/stepper.js";
import { newWorks } from "./panels/works.js";

/** What Tab stops at first in a window: a button that can be pressed. */
const FOCUSABLE = "button:not([disabled]), [tabindex='0']";

/**
 * @param {{host: any, selection: any, orders: any, armies: ReturnType<typeof import("./armyControl.js").createArmyControl>, groups: any, map: any, windows: any, modes: any, notices: any, chronicle: any, advisor: any, isMobile: () => boolean, openPage: (page: string, section?: string) => void}} o
 */
export function mountHotkeys({ ctx, follow, host, selection, orders, armies, groups, map, windows, modes, notices, chronicle, advisor, isMobile, openPage }) {
  // Esc cancels what the army bar is busy with, then closes the bar, then the window. M moves, H
  // halts, P raids, Q hurries; B opens the window's Build tab, R Recruit and L its levies (GDD §21).
  // Backspace takes back the last stop of a way (D-275).
  // Without a province window, B and R open the Build page of the realm (D-183).
  onHotkey((key) => {
    if (key === "escape") {
      if (map.cancelLasso()) return;
      if (selection.mode) { selection.setMode(null); windows.refresh(); }
      else if (selection.any()) armies.deselectArmy();
      else if (windows.isPanelOpen()) map.select(null);
      else if (windows.court.isOpen()) windows.court.toggle(false);
      else modes.close();
      return;
    }
    if (key === "backspace" && selection.isRouting()) { armies.dropStop(); return; }
    if (key === "z") { orders.undo(); return; } // the last march (D-296)
    const cmd = { m: "move", h: "halt", p: "raid", q: "force" }[key];
    if (cmd) { armies.command(cmd); return; }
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
      const ids = selection.armies().filter(armies.isOwn);
      if (ids.length) { groups.set(n, ids); windows.refresh(); }
      notices.say(ids.length ? `Group ${n}: ${ids.length === 1 ? "one army" : `${ids.length} armies`}` : "Select armies first, then press Ctrl and a number");
      return;
    }
    const ids = groups.get(n, armies.isOwn);
    if (!ids.length) { notices.say(`Group ${n} is empty. Select armies and press Ctrl + ${n}`); return; }
    const now = selection.armies();
    if (now.length === ids.length && ids.every((id) => now.includes(id))) map.centerOn(host.getState().armies[ids[0]].location);
    else armies.pickArmies(ids);
  });
  // Tab: the next idle army; Shift + Tab: the next province where something could be built (D-172).
  // Whoever moves through the buttons with the keyboard, or has a window over the map open, keeps the browser's Tab.
  // With the window of the realm or of a province open, Tab goes into it (D-323); from there on the browser moves.
  onHotkey((key, e) => {
    if (key !== "tab" || ["menu", "victory-window", "battle-report", "chronicle", "advisor", "notice-log"].some((id) => !document.getElementById(id).hidden)) return;
    if (document.activeElement !== document.body && document.activeElement?.matches(":focus-visible")) return;
    const open = !e.shiftKey && ["realm-window", "province-panel"].map((id) => document.getElementById(id)).find((el) => !el.hidden && el.checkVisibility());
    if (open) {
      if (open.contains(document.activeElement)) return; // on from the button that was clicked
      e.preventDefault();
      /** @type {HTMLElement|null} */ (open.querySelector(FOCUSABLE))?.focus({ focusVisible: true });
      return;
    }
    e.preventDefault();
    const found = windows.nextAlert(e.shiftKey ? "build" : "idle");
    /** @type {HTMLElement} */ (document.activeElement).blur(); // the window took the focus: the next Tab goes on to the next one (B focuses it)
    if (!found) notices.say(e.shiftKey ? "Nothing to build now in your provinces" : "No idle armies");
  });
  // , and . : the army or fleet before and after the selected one; with Shift, or with none selected, the province (D-312).
  // By the key's place, not its sign: with Shift it writes something else on every keyboard.
  onHotkey((key, e) => {
    const way = { Comma: "prev", Period: "next" }[e.code];
    if (!way) return;
    const [kind, id] = !e.shiftKey && selection.fleet ? ["fleet", selection.fleet] : !e.shiftKey && selection.army ? ["army", selection.army] : ["province", selection.province];
    const to = id && stepsOf(kind, id, ctx());
    if (to) follow(kind, to[way]);
  });
  onHotkey((key) => {
    if (key === "c") document.getElementById("btn-realm").click();
    else if (key === "f" || key === "t") windows.court.flip(key === "f" ? "diplomacy" : "trade");
    else if (key === "n") notices.toggleLog();
    else if (key === "k") chronicle.toggle();
    else if (key === "i") advisor.toggle();
    else if (key === "g") windows.toggleOutliner();
    else if (key === "e") windows.flipOutliner();
    else if (key === "v") modes.next();
    else if (key === "x") modes.flipExtras();
  });
}
