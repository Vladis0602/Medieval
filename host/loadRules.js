// Loads the /engine/data files and builds the engine rules. Works in the browser (fetch over
// http/https) and in Node (file: URLs), so the same code serves the game page, tools and tests.

import { buildRules, RULE_FILES } from "../engine/rules.js";

const DATA_DIR = new URL("../engine/data/", import.meta.url);

/**
 * Read and parse one JSON file.
 * @param {URL} url
 * @returns {Promise<any>}
 */
export async function readJson(url) {
  if (url.protocol === "file:") {
    const { readFile } = await import("node:fs/promises");
    return JSON.parse(await readFile(url, "utf8"));
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status})`);
  return res.json();
}

/**
 * Load every data file the engine needs and build the rules.
 * @param {URL} [dataDir]  folder holding the data files (default: /engine/data)
 * @returns {Promise<import("../engine/rules.js").Rules>}
 */
export async function loadRules(dataDir = DATA_DIR) {
  const entries = await Promise.all(
    Object.entries(RULE_FILES).map(async ([name, file]) => [name, await readJson(new URL(file, dataDir))]),
  );
  return buildRules(Object.fromEntries(entries));
}
