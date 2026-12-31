// What a new game starts from (M12, D-163): scenario, realm, difficulty, length and speed. They come from
// the new-game screen, or from the address: with ?realm=<id> the game starts at once. The last
// choice is remembered in the browser (a convenience, not game state).

/** @typedef {{mapId: string, scenarioId: string, realmId: string, difficulty: string, pace: string, length: string|null, speed: string}} Setup  length: one of time.json lengths, null for the scenario's own; speed: a name in time.json gameSpeeds */

/** The speeds a new game can start at (X3, the Evening format). */
export const START_SPEEDS = Object.freeze([{ id: "singleplayerDefault", name: "Normal" }, { id: "singleplayerFast", name: "Fast" }, { id: "singleplayerFastest", name: "Fastest" }]);

const KEYS = { mapId: "map", scenarioId: "scenario", realmId: "realm", difficulty: "difficulty", pace: "pace", length: "length", speed: "speed" };
const STORE = "medieval.newGame";

/** Everything the address says about the game, whether it makes sense or not. @param {URLSearchParams} params */
export const askedFor = (params) => Object.fromEntries(Object.entries(KEYS).map(([k, name]) => [k, params.get(name)]));

/**
 * The first of the wishes that exists, else the first scenario there is.
 * @param {{id: string, scenarios: {id: string}[]}[]} maps  loadMapList()
 * @param {({mapId?: string|null, scenarioId?: string|null}|null)[]} wishes
 */
export function pickScenario(maps, wishes) {
  for (const w of wishes) {
    if (!w?.mapId && !w?.scenarioId) continue;
    for (const m of maps) {
      if (w.mapId && m.id !== w.mapId) continue;
      const s = w.scenarioId ? m.scenarios.find((x) => x.id === w.scenarioId) : m.scenarios[0];
      if (s) return { mapId: m.id, scenarioId: s.id };
    }
  }
  const m = maps.find((x) => x.scenarios.length);
  if (!m) throw new Error("there is no map to play on");
  return { mapId: m.id, scenarioId: m.scenarios[0].id };
}

export const playableRealms = (world) => world.realmIds.filter((id) => world.realms[id].playable);

/**
 * A complete setup for a loaded scenario: for each part the first wish that is possible, else the usual.
 * @param {any} rules
 * @param {any} world
 * @param {(Partial<Record<keyof Setup, string|null>>|null)[]} wishes
 * @returns {Setup}
 */
export function completeSetup(rules, world, wishes) {
  const { levels, default: usual } = rules.data.difficulty;
  const first = (key, ok, fallback) => wishes.map((w) => w?.[key]).find((v) => typeof v === "string" && ok(v)) ?? fallback;
  const realms = playableRealms(world), { lengths } = rules.data.time;
  return {
    mapId: world.mapId, scenarioId: world.scenarioId,
    realmId: first("realmId", (v) => realms.includes(v), (world.scenario.firstGame ?? []).find((v) => realms.includes(v)) ?? realms[0]),
    difficulty: first("difficulty", (v) => Object.hasOwn(levels, v), usual),
    pace: first("pace", (v) => Object.hasOwn(rules.data.time.paces, v), rules.data.time.newGamePace),
    length: first("length", (v) => Object.hasOwn(lengths, v), Object.keys(lengths).find((id) => lengths[id].years === world.scenario.victory.matchYears) ?? null),
    speed: first("speed", (v) => START_SPEEDS.some((s) => s.id === v), START_SPEEDS[0].id),
  };
}

/** The address of the page that starts this game at once; everything else in it stays. */
export function gameUrl(params, setup) {
  const next = new URLSearchParams(params);
  for (const [k, name] of Object.entries(KEYS)) if (setup[k]) next.set(name, setup[k]);
  return next;
}

/** The address that goes on with a save at once. */
export function savedGameUrl(params, saveId) {
  const next = newGameUrl(params);
  next.set("load", saveId);
  return next;
}

/** The address of the new-game screen: no realm chosen, and a new seed. */
export function newGameUrl(params) {
  const next = new URLSearchParams(params);
  for (const name of [...Object.values(KEYS), "seed", "load"]) next.delete(name);
  return next;
}

function storage() {
  try { return globalThis.localStorage ?? null; } catch { return null; } // not allowed here
}

/** @param {Pick<Storage, "getItem">|null} [store] @returns {Partial<Setup>|null} */
export function lastSetup(store = storage()) {
  try { return JSON.parse(store?.getItem(STORE) ?? "null"); } catch { return null; }
}

/** @param {Setup} setup @param {Pick<Storage, "setItem">|null} [store] */
export function rememberSetup(setup, store = storage()) {
  try { store?.setItem(STORE, JSON.stringify(setup)); } catch { /* full or not allowed: nothing is lost but the convenience */ }
}
