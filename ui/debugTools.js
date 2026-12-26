// The tools of ?debug=1 in the menu: friendly bots, the full map and the realm overview.

import { onHotkey } from "./keys.js";
import { mountRealmOverview } from "./panels/realmOverview.js";

/** The debug switch that makes bots accept every offer and call to arms (D-145). */
export function mountFriendlyBots(host) {
  const btn = document.getElementById("btn-friendly");
  btn.addEventListener("click", () => {
    host.setFriendlyBots(!host.isFriendlyBots());
    btn.setAttribute("aria-pressed", String(host.isFriendlyBots()));
  });
}

/** The debug switch that lifts the fog of war (D-136). */
export function mountFullMap(host, onChange) {
  const btn = document.getElementById("btn-full-map");
  btn.addEventListener("click", async () => {
    const shown = host.setFullMap(!host.isFullMap());
    btn.setAttribute("aria-pressed", String(host.isFullMap()));
    await shown;
    onChange();
  });
}

/** The debug realm overview: its button in the menu, the O hotkey and Esc. */
export function mountOverview(world, engine, host, realmId) {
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
