// Which game the page plays: from its address, from a save, or from the new-game screen.

import { loadMapList, loadRivers, loadWorld as loadRules, openingView } from "../host/loadGame.js";
import { openGame } from "../host/gameHost.js";
import { unpackSave } from "../storage/saveFile.js";
import { createSaves } from "../storage/saves.js";
import { keepRivers } from "./map/crossRivers.js";
import { askNewGame, yearsOf } from "./newGame.js";
import { keepAsFile } from "./saveFiles.js";
import { askedFor, completeSetup, lastSetup, pickScenario, playableRealms, rememberSetup } from "./setup.js";

/** The rules, the world and the map, with its rivers ready to draw. @param {string} mapId @param {string} scenarioId */
async function loadWorld(mapId, scenarioId) {
  const [loaded, rivers] = await Promise.all([loadRules(mapId, scenarioId), loadRivers(mapId)]);
  keepRivers(loaded.mapData, rivers);
  return loaded;
}

/** ?seed=123 for reproducible games (number or text); without it every new game gets one of its own (D-161). */
function seedFromUrl(params) {
  const raw = params.get("seed");
  if (!raw) return 1 + Math.floor(Math.random() * 1e9);
  return /^\d{1,15}$/.test(raw) ? Number(raw) : raw;
}

/**
 * The game to play, started: from the address (?realm=<id>, with ?map, ?scenario, ?difficulty, ?length and
 * ?speed if wanted, or ?load=<id of a save>), or from the new-game screen. The game itself runs in
 * a Web Worker (D-157).
 * @param {URLSearchParams} params
 * @param {string} playerId
 * @param {boolean} debug
 * @returns {Promise<{loaded: any, setup: import("./setup.js").Setup, host: any, resumed?: boolean}>}
 */
export async function chooseGame(params, playerId, debug) {
  const saves = createSaves();
  /** Go on with a save, or throw the reason why not. */
  const resume = async (head) => {
    const [loaded, host] = await Promise.all([loadWorld(head.mapId, head.scenarioId), openGame(head).start({ saveId: head.id, playerId, debug })]);
    return { loaded, host, setup: { ...completeSetup(loaded.rules, loaded.world, [head]), pace: host.getState().pace }, resumed: true }; // the head of an older save has no pace
  };
  const toFile = async (id) => keepAsFile(await saves.raw(id));
  /** Keep a save out of a file; its head, or throw the reason why not. */
  const fromFile = async (file) => {
    const save = await unpackSave(file);
    if (save.game.playerId !== playerId || !(await loadMapList()).some((m) => m.id === save.head.mapId && m.scenarios.some((s) => s.id === save.head.scenarioId))) throw new Error("this version of the game doesn't have its map");
    return saves.adopt(save);
  };
  const begin = async ({ loaded, setup, game = openGame(setup) }) => ({
    loaded, setup,
    host: await game.start({ gameSeed: seedFromUrl(params), realmId: setup.realmId, playerId, debug, difficulty: setup.difficulty, pace: setup.pace, years: yearsOf(loaded.rules, loaded.world, setup), speed: loaded.rules.time.gameSpeeds[setup.speed] }),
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
  const chosen = await askNewGame({ el: document.getElementById("new-game"), behind, maps, loaded, wishes: [asked, last], load: loadWorld, opening: openingView, note, saves: { heads, remove: saves.remove, resume, toFile, fromFile } });
  if ("resumed" in chosen) return chosen.resumed;
  rememberSetup(chosen.setup);
  return begin(chosen);
}

/** Go to another address of this page; the same address loads it again. */
export function goToUrl(next) {
  if (`?${next}` === (location.search || "?")) location.reload(); else location.search = next.toString();
}
