// Static rules: the parsed /engine/data files, checked and frozen. Rules are passed into the
// engine (createEngine) instead of being imported, so the engine does no I/O and runs unchanged
// in the browser, Node and Cloudflare Workers. Loading the JSON is the host's job.

import { minutes } from "./time.js";

/**
 * @typedef {object} TimeRules
 * @property {number} economyTickMs   game ms between economy ticks
 * @property {number} combatRoundMs   game ms between combat rounds
 * @property {{multiplayer: number, singleplayerDefault: number, singleplayerFast: number, debugMax: number}} gameSpeeds
 */

/**
 * @typedef {object} Rules
 * @property {TimeRules} time
 * @property {Record<string, any>} data  the raw data files, by name (e.g. data.time)
 */

/** Data files the engine needs, by name → path relative to /engine/data. */
export const RULE_FILES = Object.freeze({
  time: "time.json",
});

function positive(value, what) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`rules: ${what} must be a positive number, got ${value}`);
  }
  return value;
}

function deepFreeze(obj) {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

/**
 * Check the raw data files and derive the values the engine uses. Throws on missing or bad data.
 * @param {Record<string, any>} data  parsed JSON files keyed like RULE_FILES
 * @returns {Rules}
 */
export function buildRules(data) {
  for (const name of Object.keys(RULE_FILES)) {
    if (!data || typeof data[name] !== "object" || data[name] === null) {
      throw new Error(`rules: data file "${name}" is missing`);
    }
  }
  const t = data.time;
  const speeds = t.gameSpeeds ?? {};
  const time = {
    economyTickMs: minutes(positive(t.economyTickMinutes, "time.economyTickMinutes")),
    combatRoundMs: minutes(positive(t.combatRoundMinutes, "time.combatRoundMinutes")),
    gameSpeeds: {
      multiplayer: positive(speeds.multiplayer, "time.gameSpeeds.multiplayer"),
      singleplayerDefault: positive(speeds.singleplayerDefault, "time.gameSpeeds.singleplayerDefault"),
      singleplayerFast: positive(speeds.singleplayerFast, "time.gameSpeeds.singleplayerFast"),
      debugMax: positive(speeds.debugMax, "time.gameSpeeds.debugMax"),
    },
  };
  return deepFreeze({ time, data: structuredClone(data) });
}
