// Saving as the player meets it (M12, D-164): the list of saved games on the new-game screen, and
// the autosave of the running one. The saves themselves: storage/saves.js.

import { esc, hexColor } from "./html.js";
import { formatGameTime } from "./format.js";
import { shieldIcon } from "./parts/icons.js";

/** An autosave every so often in real time, if anything has happened. */
const AUTOSAVE_MS = 30_000;
/** Saves listed before "Show all". */
const SHOWN = 3;

/** When it was saved, in the player's own time zone and way of writing. */
const when = (ms) => new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/** "All Europe" of "All Europe (Portugal to Kievan Rus)"; nothing where there is only one map. */
const mapName = (h, maps) => (maps.length > 1 ? maps.find((m) => m.id === h.mapId)?.name.split(" (")[0] : null);

const rowHtml = (h, { levels, paces, maps }, sure) => {
  const what = [h.over ? "Finished" : formatGameTime(h.time), mapName(h, maps), levels[h.difficulty]?.name, paces[h.pace]?.name, h.years && (h.years === 1 ? "1 year" : `${h.years} years`), h.kind === "auto" ? "Autosave" : "Saved by you", when(h.savedAt)].filter(Boolean).join(" · ");
  return `<li class="ng-save"><button type="button" class="ng-realm" data-load="${esc(h.id)}"${hexColor(h.color) ? ` style="--realm: ${h.color}"` : ""}>${shieldIcon(h.color)}<span class="ng-name">${esc(h.realmName)}<span class="muted ng-when">${esc(what)}</span></span></button>`
    + `<button type="button" class="btn btn-secondary" data-file="${esc(h.id)}" aria-label="Save to a file: ${esc(h.realmName)}, ${esc(what)}">To file</button>`
    + `<button type="button" class="btn btn-secondary${sure ? " ng-sure" : ""}" data-remove="${esc(h.id)}" aria-label="${sure ? "Press again to delete" : "Delete"}: ${esc(h.realmName)}, ${esc(what)}">${sure ? "Sure?" : "Delete"}</button></li>`;
};

/**
 * The saved games, newest first; the last unfinished one gets the big button.
 * @param {{heads: import("../storage/saves.js").SaveHead[], levels: any, paces?: any, maps?: {id: string, name: string}[], all?: boolean, sure?: string|null, busy?: boolean}} o  sure: the save whose Delete was pressed once
 */
export function savesHtml({ heads, levels, paces = {}, maps = [], all = false, sure = null, busy = false }) {
  if (!heads.length) return "";
  const last = heads.find((h) => !h.over);
  const shown = all ? heads : heads.slice(0, SHOWN);
  return `<section class="ng-saves" aria-labelledby="ng-saves-title"><h2 id="ng-saves-title">Saved games</h2>`
    + (last ? `<button type="button" class="btn ng-continue" data-load="${esc(last.id)}" data-continue${busy ? " disabled" : ""}>${busy ? "Loading…" : `Continue as ${esc(last.realmName)} · ${formatGameTime(last.time).split(" · ")[0]}`}</button>` : "")
    + `<ul>${shown.map((h) => rowHtml(h, { levels, paces, maps }, h.id === sure)).join("")}</ul>`
    + (heads.length > shown.length ? `<button type="button" class="btn btn-secondary" data-all-saves>Show all ${heads.length}</button>` : "")
    + `</section>`;
}

/**
 * Saves the running game: now and then, when the page is left or hidden, and when asked.
 * @param {{host: {save: (kind: "auto"|"manual") => Promise<any>, getState: () => any}, onNews: (text: string, bad: boolean) => void, onUnsaved?: (text: string) => void, page?: Document, every?: (fn: () => void, ms: number) => any}} o
 *   onNews: what to tell the player about it
 *   onUnsaved: the game can't save itself any more; told once, until it can again
 */
export function createSaver({ host, onNews, onUnsaved = () => {}, page = document, every = (fn, ms) => setInterval(fn, ms) }) {
  let saved = null; // the view at the last autosave: a new one means something has happened. A save by hand is another file.
  let failing = false;
  /** @returns {Promise<boolean>} */
  const save = async (kind) => {
    const view = host.getState();
    try {
      const head = await host.save(kind);
      if (kind === "auto") { saved = view; failing = false; }
      onNews(`${kind === "auto" ? "Autosaved" : "Saved"}: ${formatGameTime(head.time)}`, false);
      return true;
    } catch (err) {
      onNews(`Not saved: ${err.message}`, true);
      if (kind === "auto" && !failing) { failing = true; onUnsaved(`Not saved: ${err.message}`); }
      return false;
    }
  };
  let writing = null;
  /** @returns {Promise<boolean>} true if the autosave holds everything so far */
  const auto = () => (host.getState() === saved ? Promise.resolve(true) : (writing ??= save("auto").finally(() => { writing = null; })));
  every(auto, AUTOSAVE_MS);
  page.addEventListener("visibilitychange", () => { if (page.visibilityState === "hidden") auto(); });
  return { auto, manual: () => save("manual") };
}
