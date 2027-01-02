// Saved games (M12, D-164). Every match has one autosave, written over and over, and as many saves
// by hand as the player likes. A save holds the real state, so only the game's side of the line
// (host/session.js) reads or writes a game; the screen lists and deletes them by their heads.

import { REBELS } from "../engine/index.js";
import { migrate } from "./migrations/index.js";
import { openStore } from "./store.js";

/** Autosaves are kept for this many matches, the last played. */
export const AUTOSAVES_KEPT = 5;

/**
 * @typedef {object} SaveHead  what the list of saves shows; nothing the player may not know
 * @property {string} id
 * @property {"auto"|"manual"} kind
 * @property {string} gameId      the match: all its saves share it
 * @property {number} savedAt     real time, ms since 1970
 * @property {string} mapId
 * @property {string} scenarioId
 * @property {string} realmId
 * @property {string} realmName
 * @property {string} color
 * @property {string} difficulty
 * @property {string} [pace]     since v20
 * @property {number} [years]    since v36
 * @property {number} time        game time
 * @property {boolean} over       the match has ended
 */
/** @typedef {{state: any, lastSeen: Record<string, any>, playerId: string, speed: number}} SavedGame */

/** @param {{store?: () => Promise<import("./store.js").Store>, now?: () => number}} [o]  for tests */
export function createSaves({ store = openStore, now = () => Date.now() } = {}) {
  let opened = null;
  const open = () => (opened ??= store().catch((err) => { opened = null; throw err; }));
  let last = 0;
  /** The autosave each match had when this page last wrote or looked at it: savedAt, by game id. */
  const known = new Map();
  /** Real time, never the same twice: ids are made of it. */
  const stamp = () => (last = Math.max(now(), last + 1));
  /** Newest first. @returns {Promise<SaveHead[]>} */
  const list = async () => /** @type {SaveHead[]} */ (await (await open()).heads()).sort((a, b) => b.savedAt - a.savedAt);
  const autosaveOf = async (gameId) => (await list()).find((h) => h.id === `auto_${gameId}`) ?? null;
  return {
    list,
    newGameId: () => stamp().toString(36),
    /** This page goes on with a match from here: its autosave as it is now may be written over. */
    async follow(gameId) {
      const head = await autosaveOf(gameId).catch(() => null); // where nothing can be kept, saving says so
      known.set(gameId, head?.savedAt ?? 0);
    },
    /** @param {Omit<SaveHead, "id"|"savedAt">} about @param {SavedGame} game @returns {Promise<SaveHead>} */
    async write(about, game) {
      const savedAt = stamp();
      const head = { ...about, savedAt, id: about.kind === "auto" ? `auto_${about.gameId}` : `save_${about.gameId}_${savedAt.toString(36)}` };
      const s = await open();
      if (about.kind === "auto") {
        const there = await autosaveOf(about.gameId);
        // Written by another tab since: it would take the player back in time (D-318).
        if (there && known.has(about.gameId) && there.savedAt !== known.get(about.gameId)) throw new Error("this match has gone on in another tab. Close one of them, or press Save game to keep this one too");
      }
      await s.put(head, game);
      if (about.kind === "auto") known.set(about.gameId, savedAt);
      if (about.kind === "auto") for (const old of (await list()).filter((h) => h.kind === "auto").slice(AUTOSAVES_KEPT)) await s.remove(old.id);
      return head;
    },
    /** A save just as it is kept, for a file. */
    async raw(id) {
      const found = await (await open()).get(id);
      if (!found) throw new Error("this save no longer exists");
      return found;
    },
    /** Keep a save that came from a file, as a match of its own: it never writes over one that is here. @returns {Promise<SaveHead>} */
    async adopt({ head, game }) {
      const savedAt = stamp(), gameId = savedAt.toString(36);
      const own = { ...head, kind: "manual", gameId, savedAt, id: `save_${gameId}_${gameId}` };
      await (await open()).put(own, game);
      return own;
    },
    /** A save, its state brought up to this version of the game. @returns {Promise<{head: SaveHead, game: SavedGame}>} */
    async read(id) {
      const found = await (await open()).get(id);
      if (!found) throw new Error("this save no longer exists");
      return { head: /** @type {SaveHead} */ (found.head), game: { ...found.game, state: migrate(found.game.state) } };
    },
    async remove(id) { await (await open()).remove(id); },
  };
}

/** A save can only go on where the map still has the same provinces and realms; the rebels join a match with its first revolt. Throws if not. */
export function checkFits(state, world) {
  if (!["realms", "provinces", "players", "armies"].every((k) => state[k] && typeof state[k] === "object") || !Array.isArray(state.events)) throw new Error("this save is damaged");
  const same = (have, ids) => Object.keys(have).length === ids.length && ids.every((id) => Object.hasOwn(have, id));
  if (state.mapId !== world.mapId || state.scenarioId !== world.scenarioId) throw new Error("this save belongs to another map");
  const { [REBELS]: _rebels, ...realms } = state.realms;
  if (!same(state.provinces, world.provinceIds) || !same(realms, world.realmIds)) throw new Error("the map has changed since this game was saved");
}
