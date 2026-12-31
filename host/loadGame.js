// Loads a map + scenario from map/<mapId>/ and starts a match. Works in the browser (fetch) and in
// Node (file: URLs), like loadRules. The engine itself never reads files: it gets the parsed JSON.

import { createEngine, buildWorld, isId } from "../engine/index.js";
import { loadRules, readJson } from "./loadRules.js";

/** Folder holding one sub-folder per map. Tests pass tests/fixtures/maps/ instead. */
export const MAP_ROOT = new URL("../map/", import.meta.url);

/**
 * Read map/<mapId>/map.json and map/<mapId>/scenario-<scenarioId>.json.
 * @param {string} mapId
 * @param {string} scenarioId
 * @param {URL} [root]
 * @returns {Promise<{map: any, scenario: any}>}
 */
export async function loadMapFiles(mapId, scenarioId, root = MAP_ROOT) {
  // Ids may come from a URL or a save file: only plain ids, never paths.
  if (!isId(mapId) || !isId(scenarioId)) throw new Error(`loadMapFiles: bad map or scenario id "${mapId}" / "${scenarioId}"`);
  const dir = new URL(`${mapId}/`, root);
  const [map, scenario] = await Promise.all([
    readJson(new URL("map.json", dir)),
    readJson(new URL(`scenario-${scenarioId}.json`, dir)),
  ]);
  return { map, scenario };
}

/**
 * Every map and scenario there is (map/index.json, made by tools/build_docs.py), for the new-game
 * screen: a web page can't look into a folder.
 * @param {URL} [root]
 * @returns {Promise<{id: string, name: string, scenarios: {id: string, name: string}[]}[]>}
 */
export async function loadMapList(root = MAP_ROOT) {
  return (await readJson(new URL("index.json", root))).maps;
}

/**
 * Load the rules, a map and a scenario, and build the world.
 * @param {string} mapId
 * @param {string} scenarioId
 * @param {{root?: URL, rules?: import("../engine/rules.js").Rules}} [opts]
 * @returns {Promise<{rules: import("../engine/rules.js").Rules, world: import("../engine/world.js").World, mapData: any}>}
 *   mapData is the map file as loaded, polygons included: the map renderer draws from it.
 */
export async function loadWorld(mapId, scenarioId, { root = MAP_ROOT, rules } = {}) {
  const [r, files] = await Promise.all([rules ?? loadRules(), loadMapFiles(mapId, scenarioId, root)]);
  return { rules: r, world: buildWorld(r, files.map, files.scenario), mapData: files.map };
}

/**
 * The rivers of a map as they are drawn, worked out beforehand (map/<mapId>/rivers.json, tools/build_rivers.js):
 * only the screen needs them. Null where there are none: it works them out itself.
 * @param {string} mapId
 * @param {URL} [root]
 */
export async function loadRivers(mapId, root = MAP_ROOT) {
  return isId(mapId) ? readJson(new URL(`${mapId}/rivers.json`, root)).catch(() => null) : null;
}

/**
 * Start a new match: an engine bound to the map + scenario, its initial state, and the map file
 * (for the renderer).
 * @param {string} mapId
 * @param {string} scenarioId
 * @param {number|string} seed  the game seed
 * @param {{players?: import("../engine/game.js").PlayerSetup[], root?: URL, rules?: import("../engine/rules.js").Rules}} [opts]
 */
export async function createGame(mapId, scenarioId, seed, { players, root, rules } = {}) {
  const loaded = await loadWorld(mapId, scenarioId, { root, rules });
  const engine = createEngine(loaded.rules, { world: loaded.world });
  return { engine, world: loaded.world, mapData: loaded.mapData, state: engine.createGame({ gameSeed: seed, players }) };
}

/** The scenario's first moment for the map of the new-game screen: what a scenario file says anyway, without its armies. */
export const openingView = ({ rules, world }) => ({ ...createEngine(rules, { world }).createGame({ gameSeed: 1, players: [] }), armies: {} });
