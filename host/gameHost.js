// The screen's side of the line (M11, D-157): what the UI talks to. It looks like the player host
// (host/playerHost.js), but the game runs elsewhere (host/session.js, in a Web Worker), so
//   - getState() is the last view received; update() returns it and asks for the next one,
//     at most one at a time: a slow think makes the game wait, never the screen;
//   - submit() answers with a promise. When it resolves, getState() already shows the outcome.
// Pause and speed are known here at once: nobody but this screen changes them.

import { applyDelta } from "./delta.js";
import { lastOrderNumber } from "./orderIds.js";
import { wakefulClock } from "./wakefulClock.js";

/** A line to a session: send a message, get answers through `onAnswer`, hear about a crash through `onBreak`. */
/** @typedef {{send: (message: any) => void, onAnswer: (answer: any) => void, onBreak: (error: Error) => void, close: () => void, where: string}} Line */

/** The game in a Web Worker. Throws, or breaks, where the browser doesn't allow it. @returns {Line} */
function workerLine() {
  const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  const line = { where: "worker", send: (m) => worker.postMessage(m), onAnswer() {}, onBreak() {}, close: () => worker.terminate() };
  worker.addEventListener("message", (e) => line.onAnswer(e.data));
  worker.addEventListener("error", (e) => line.onBreak(new Error(e.message || "the game's worker could not run")));
  worker.addEventListener("messageerror", () => line.onBreak(new Error("an answer of the game's worker could not be read")));
  return line;
}

/** The same game in the page itself: the fallback, and the tests. @returns {Line} */
export function pageLine(session) {
  const line = { where: "page", send: (m) => { session(m).then((a) => line.onAnswer(a)).catch((e) => line.onBreak(e)); }, onAnswer() {}, onBreak() {}, close() {} };
  return line;
}

const fallbackLine = async () => pageLine((await import("./session.js")).createSession());

/** Asks over a line, and pairs the answers with their questions. */
function createAsker(line, onAnswer, onBreak) {
  const waiting = new Map();
  let count = 0;
  let broken = null; // nobody is there to answer any more
  line.onAnswer = (a) => {
    const w = waiting.get(a.id);
    waiting.delete(a.id);
    if (a.error !== undefined) { w?.reject(new Error(a.error)); return; }
    onAnswer(a);
    w?.resolve(a.value);
  };
  line.onBreak = (err) => {
    broken = err;
    for (const w of waiting.values()) w.reject(err);
    waiting.clear();
    onBreak(err);
  };
  return (call, args, want) => new Promise((resolve, reject) => {
    if (broken) { reject(broken); return; }
    count += 1;
    waiting.set(count, { resolve, reject });
    line.send({ id: count, call, args, want });
  });
}

/**
 * Start loading a game; `start` begins it once the player's realm is chosen.
 * @param {{mapId: string, scenarioId: string, lines?: (() => Line | Promise<Line>)[]}} o  lines: tried in turn until one starts the game
 */
export function openGame({ mapId, scenarioId, lines = [workerLine, fallbackLine] }) {
  const tryLine = async (make) => {
    const line = await make();
    const asked = { answer: (_a) => {}, broken: (_e) => {} };
    const ask = createAsker(line, (a) => asked.answer(a), (e) => asked.broken(e));
    const loaded = ask("load", { mapId, scenarioId });
    loaded.catch(() => {}); // told by start()
    return { line, ask, asked, loaded };
  };
  const first = tryLine(lines[0]);
  first.catch(() => {});
  return {
    /** @param {{saveId: string, playerId: string, debug?: boolean} | {gameSeed: number|string, realmId: string, playerId: string, debug?: boolean, difficulty?: string, speed?: number}} o  difficulty: a level of difficulty.json; speed: game time per real time. With saveId a saved game goes on instead, paused */
    async start(o) {
      let failure = null;
      for (const [i, make] of lines.entries()) {
        let t = null;
        try {
          t = await (i ? tryLine(make) : first);
          await t.loaded;
          return await createClient(t, o);
        } catch (err) {
          t?.line.close();
          failure = err;
          if (i < lines.length - 1) console.warn(`The game can't run in a worker (${err.message}): it runs in the page instead.`);
        }
      }
      throw failure;
    },
  };
}

async function createClient({ line, ask, asked }, { playerId, debug = false, ...what }) {
  let state = null;
  let failure = null;
  let asking = false;
  const clock = wakefulClock(); // the time a computer sleeps is no silence
  let askedAt = 0;
  let fullMap = false;
  let friendly = false;
  // The debug overview's extra wishes, sent with the next question.
  let full = null;
  let minds = {};
  let want = null;
  asked.answer = (a) => {
    if (a.view) state = applyDelta(state, a.view);
    if (a.full) full = applyDelta(full, a.full);
    if (a.mind) minds = { [a.mind.realmId]: a.mind.mind };
    if ((a.full || a.mind) && !Object.keys(a.view.parts).length) state = { ...state }; // the screen looks again
  };
  asked.broken = (err) => { failure = err; };
  const tell = (call, args) => ask(call, args).catch((err) => { failure = err; });

  let { speed, paused, seed, gameId } = await ask("start", { ...what, playerId, debug }, debug ? { full: true } : undefined);
  let orderCount = lastOrderNumber(state, playerId);
  const isPaused = () => paused || Boolean(state.result);

  return {
    mode: "singleplayer",
    /** "worker", or "page" where the browser allows no worker. */
    where: line.where,
    getState: () => state,
    /** The newest view, and a question for the next. Call it every frame. */
    update() {
      if (failure) throw failure; // like an error of the engine in the page: the game stops, and says so
      if (!asking && (!isPaused() || want)) {
        asking = true;
        askedAt = clock();
        const w = want;
        want = null;
        ask("frame", undefined, w ?? undefined).then(() => { asking = false; }, (err) => { failure = err; });
      }
      return state;
    },
    /** For how long, in ms, the game has owed an answer. */
    silentFor: () => { const t = clock(); return asking ? t - askedAt : 0; },
    makeOrder(from, type, payload = {}) {
      orderCount += 1;
      return { orderId: `local_${orderCount}`, playerId: from, issuedAt: state.time, type, payload };
    },
    /** @returns {Promise<{ok: boolean, ref?: string, code?: string, reason?: string, state: any}>} */
    submit: async (order) => ({ ...(await ask("submit", order)), state }),
    /** What a bot would do in the player's place, for the advisor. @returns {Promise<import("../bots/index.js").Thought[]>} */
    advise: () => ask("advise"),
    getSpeed: () => speed,
    setSpeed(s) { speed = s; return tell("setSpeed", s); },
    isPaused,
    /** Write the game down. Resolves to the save's head; rejects, in plain words, where it can't. @param {"auto"|"manual"} kind @returns {Promise<import("../storage/saves.js").SaveHead>} */
    save: (kind) => ask("save", { kind }),
    /** The game as it is now, to be kept as a file. @returns {Promise<{head: any, game: import("../storage/saves.js").SavedGame}>} */
    record: () => ask("record"),
    /** The match's seed, with the debug tools only. */
    seed: seed ?? null,
    /** Which match this is: all its saves carry it. */
    gameId,
    pause() { paused = true; return tell("pause"); },
    resume() { paused = false; return tell("resume"); },
    ...(debug && {
      /** The real state as last received; asking brings a newer one with the next frame. */
      fullState() { want = { ...want, full: true }; return full; },
      /** The bot that runs a realm, once received: null until then. */
      botMind(id) { want = { ...want, mind: id }; return minds[id] ?? null; },
      /** Resolves when getState() shows the change. */
      setFullMap(on) { fullMap = on; return tell("setFullMap", on); },
      isFullMap: () => fullMap,
      setFriendlyBots(on) { friendly = on; return tell("setFriendlyBots", on); },
      isFriendlyBots: () => friendly,
    }),
  };
}
