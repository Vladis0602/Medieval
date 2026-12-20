// Headless run of an empty game, used by tools/headless.js (Node) and tools/headless.html
// (browser). It drives the real local host with a simulated real-time clock, the same way the
// game page does, then repeats the match in one advanceTo jump and compares fingerprints.

import { createEngine, hashString, MS_PER_DAY } from "../engine/index.js";
import { createLocalHost } from "./localHost.js";

/** Simulated frame length (real ms): a 60 fps display. */
const FRAME_MS = 1000 / 60;

/**
 * Fingerprint of a state: hash of its JSON text. Same fingerprint = same state.
 * @param {object} state
 * @returns {string}
 */
export function fingerprint(state) {
  return hashString(JSON.stringify(state));
}

/**
 * Run an empty game for `days` game days, twice: frame by frame through the local host, and in a
 * single advanceTo call. Both must end in the same state.
 * @param {import("../engine/rules.js").Rules} rules
 * @param {{days?: number, gameSeed?: number|string, speed?: number}} [opts]
 */
export function runEmptyGame(rules, { days = 28, gameSeed = 1, speed } = {}) {
  const engine = createEngine(rules);
  const setup = {
    gameSeed,
    mapId: "empty",
    scenarioId: "empty",
    realms: [{ id: "realm_a", name: "Realm A" }],
    players: [{ id: "player_1", realmId: "realm_a" }],
  };
  const end = Math.round(days * MS_PER_DAY);
  const gameSpeed = speed ?? rules.time.gameSpeeds.debugMax;

  const started = Date.now();
  let realMs = 0;
  const host = createLocalHost({ engine, state: engine.createState(setup), speed: gameSpeed, now: () => realMs });
  let frames = 0;
  while (host.gameTime() < end) {
    realMs += FRAME_MS;
    frames += 1;
    if (host.gameTime() >= end) break;
    host.update();
  }
  const stepped = engine.advanceTo(host.getState(), end);
  const jumped = engine.advanceTo(engine.createState(setup), end);
  const elapsedMs = Date.now() - started;

  const a = fingerprint(stepped);
  const b = fingerprint(jumped);
  return {
    days,
    gameSeed,
    speed: gameSpeed,
    frames,
    ticks: stepped.tick,
    expectedTicks: Math.floor(end / rules.time.economyTickMs),
    events: stepped.events.length,
    fingerprintStepped: a,
    fingerprintJumped: b,
    match: a === b && stepped.tick === Math.floor(end / rules.time.economyTickMs),
    elapsedMs,
  };
}
