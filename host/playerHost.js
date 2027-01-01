// What the game screen talks to (M9, GDD §5a, D-136): the local host seen through one player's eyes.
// Every state it hands out is visibleState, so the screen never holds what the player can't know;
// the real state stays inside. Bots get the same: each decides from its own view.

import { heldBySteward, updateLastSeen } from "../engine/index.js";
import { alliesOf, warsOf } from "../engine/diplomacy.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { createLocalHost } from "./localHost.js";
import { callForecasts } from "../bots/calls.js";
import { createBots } from "../bots/index.js";
import { personalityOf } from "../bots/personality.js";
import { selfProfile } from "../bots/self.js";
import { friendlyOrders, isAnswer } from "./friendlyBots.js";

/**
 * Its views also carry `lastSeen`, the armies the player lost sight of (engine/sightings.js, D-137), and `callForecasts`:
 * which allies would come if he called them (bots/calls.js, D-337).
 * @param {object} o
 * @param {ReturnType<typeof import("../engine/engine.js").createEngine>} o.engine
 * @param {any} o.state       the starting state
 * @param {string} o.playerId
 * @param {boolean} [o.debug] adds fullState, setFullMap, setFriendlyBots and botMind (?debug=1); without it there is no way to the real state
 * @param {Record<string, any>} [o.lastSeen]  what a loaded game remembers of armies out of sight
 * @param {number} [o.speed]
 * @param {boolean} [o.paused]
 * @param {() => number} [o.now]
 */
export function createPlayerHost({ engine, state, playerId, debug = false, lastSeen = {}, ...options }) {
  let friendly = false;
  const bots = createBots(engine);
  const think = (s, id) => (friendly && s.players[id].kind === "bot" ? [...bots.think(s, id).filter((t) => !isAnswer(t.type)), ...friendlyOrders(s, id)] : bots.think(s, id));
  const host = createLocalHost({ engine, state, bots: { ids: bots.ids, think }, ...options });
  let fullMap = false;
  let seen = null;
  let view = null;
  /** The last view under fog, kept while the full map is shown. */
  let foggy = null;
  /** Worked out anew every game hour, and when the player's wars or allies change. */
  let forecasts = { key: "", of: {} };
  const callsOf = (next) => {
    const { realmId } = next.players[playerId];
    const key = [Math.floor(next.time / MS_PER_HOUR), ...warsOf(next, realmId), "|", ...alliesOf(next, realmId)].join();
    if (key !== forecasts.key) forecasts = { key, of: callForecasts({ rules: engine.rules, world: engine.world, state: next, realmId }) };
    return forecasts.of;
  };
  const look = (s) => {
    const next = engine.visibleState(s, playerId);
    foggy = { ...next, lastSeen: updateLastSeen(engine.rules, engine.world, foggy?.lastSeen ?? lastSeen, foggy, next), callForecasts: callsOf(next) };
    return foggy;
  };
  /** The player's view of a state; the same object while the game hasn't moved on. */
  const see = (s) => {
    if (s !== seen) { seen = s; view = fullMap ? s : look(s); }
    return view;
  };
  return {
    mode: host.mode,
    getState: () => see(host.getState()),
    update: () => see(host.update()),
    /** Orders are checked against the real state; the answer shows only the player's view. */
    submit: (order) => {
      const held = heldBySteward(host.update(), order);
      const r = held ? { ...held, ok: false, state: host.getState() } : host.submit(order);
      return { ...r, state: see(r.state) };
    },
    /** What a bot would order now in the player's place, and why: the advisor's words (D-258). Like every bot it knows only his view. */
    advise: () => { const s = host.getState(); return s.result || s.players[playerId].steward ? [] : bots.think(s, playerId); },
    makeOrder: host.makeOrder,
    gameTime: host.gameTime,
    getSpeed: host.getSpeed,
    setSpeed: host.setSpeed,
    isPaused: host.isPaused,
    pause: host.pause,
    resume: host.resume,
    /** Everything a save needs, the real state too: for host/session.js alone, which never sends it to the screen. */
    toSave: () => { const state = host.getState(); if (state !== seen || fullMap) look(state); return { state, lastSeen: foggy.lastSeen, playerId, speed: host.getSpeed() }; },
    ...(debug && {
      fullState: host.getState,
      setFullMap(on) { fullMap = on; seen = null; },
      isFullMap: () => fullMap,
      setFriendlyBots(on) { friendly = on; },
      isFriendlyBots: () => friendly,
      /** The bot that runs a realm: its personality, what it knows of its realm and what it did lately, or null. */
      botMind(realmId) {
        const bot = Object.values(host.getState().players).find((p) => p.realmId === realmId && (p.kind === "bot" || p.steward));
        return bot ? { ...personalityOf(engine.rules, engine.world, realmId, bot), self: selfProfile(engine.rules, engine.world, host.getState(), realmId), thoughts: host.thoughts(bot.id) } : null;
      },
    }),
  };
}
