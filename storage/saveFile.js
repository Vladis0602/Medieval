// A saved game as a file (D-348): to keep a copy outside the browser, or to go on with a match on another device.
// The file is JSON, {format, formatVersion, gameVersion, head, game}, packed with gzip where the browser can. `game` is
// what a save in the browser holds too, so old files are brought up to date by the same migrations.
//
// A file can come from anyone. Nothing in it is trusted: its size is limited, also unpacked; text that could be read as
// HTML is refused; the head shown in the list is made anew from the state.

import { migrate } from "./migrations/index.js";

const FORMAT = "restless-crowns-save";
const FORMAT_VERSION = 1;
/** Bytes a file may have, and its text once unpacked; the save of a whole match has about 5 MB of text. */
export const MAX_FILE = 30e6, MAX_TEXT = 120e6;

const DAMAGED = "this file is damaged";
const FOREIGN = "this isn't a saved game of Restless Crowns";

/** "restless-crowns-hungary-day-12.crowns" @param {{realmId: string, time: number}} head */
export const fileName = (head) => `restless-crowns-${head.realmId.replace(/[^a-z0-9]+/gi, "-")}-day-${Math.floor(head.time / 86_400_000) + 1}.crowns`;

/** @param {{head: any, game: import("./saves.js").SavedGame}} save @param {string} gameVersion @returns {Promise<Blob>} */
export async function packSave({ head, game }, gameVersion) {
  const plain = new Blob([JSON.stringify({ format: FORMAT, formatVersion: FORMAT_VERSION, gameVersion, head, game })]);
  if (!globalThis.CompressionStream) return plain;
  return new Response(plain.stream().pipeThrough(new CompressionStream("gzip"))).blob();
}

/** The text of a file, never more than `max` bytes of it. */
async function textOf(blob, max) {
  const [a, b] = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const packed = a === 0x1f && b === 0x8b;
  if (packed && !globalThis.DecompressionStream) throw new Error("this browser is too old to read it");
  const reader = (packed ? blob.stream().pipeThrough(new DecompressionStream("gzip")) : blob.stream()).getReader();
  const decoder = new TextDecoder();
  let text = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch(() => { throw new Error(DAMAGED); });
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > max) { reader.cancel().catch(() => {}); throw new Error("this file is too large for a saved game"); }
    text += decoder.decode(value, { stream: true });
  }
}

/** Could this text be taken for HTML, or this name change how objects work? No save of the game has such text. */
const harmful = (text) => /[<>"`]/.test(text);
function check(key, value) {
  if (harmful(key) || key === "__proto__" || (typeof value === "string" && harmful(value))) throw new Error(DAMAGED);
  return value;
}

const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isTime = (x) => Number.isInteger(x) && x >= 0;

/**
 * Read a file. Throws, in words for the player, unless it is a save this version can load.
 * @param {Blob} blob @param {{maxFile?: number, maxText?: number}} [limits]  for tests
 * @returns {Promise<{head: any, game: import("./saves.js").SavedGame}>}  the head without id, match and day of saving: saves.adopt() gives it those
 */
export async function unpackSave(blob, { maxFile = MAX_FILE, maxText = MAX_TEXT } = {}) {
  if (blob.size > maxFile) throw new Error("this file is too large for a saved game");
  const text = await textOf(blob, maxText);
  let file;
  try { file = JSON.parse(text); } catch { throw new Error(text.includes(FORMAT) ? DAMAGED : FOREIGN); }
  if (!isObject(file) || file.format !== FORMAT) throw new Error(FOREIGN);
  if (!Number.isInteger(file.formatVersion)) throw new Error(DAMAGED);
  if (file.formatVersion > FORMAT_VERSION) throw new Error("this file is newer than this game: reload the page to get the newest version");
  JSON.parse(text, check);
  const { head, game } = file;
  if (!isObject(head) || !isObject(game) || !isObject(game.state) || !isObject(game.lastSeen) || typeof game.playerId !== "string") throw new Error(DAMAGED);
  if (!Number.isFinite(game.speed) || game.speed <= 0) throw new Error(DAMAGED);
  const { playerId, speed, lastSeen } = game;
  return { head: headOf(head, game), game: { state: game.state, playerId, speed, lastSeen } };
}

/** What the list shows of a save, from its state; only the realm's name and colour are taken from the file. */
function headOf(told, { state, playerId }) {
  const now = upToDate(state);
  const player = isObject(now.players) && Object.hasOwn(now.players, playerId) ? now.players[playerId] : null;
  const { mapId, scenarioId, pace, years, time } = now;
  const words = [player?.realmId, player?.difficulty, mapId, scenarioId, pace, told.realmName, told.color];
  if (words.some((w) => typeof w !== "string" || w.length > 100) || !isTime(time) || !Number.isFinite(years)) throw new Error(DAMAGED);
  return { kind: "manual", mapId, scenarioId, realmId: player.realmId, realmName: told.realmName, color: told.color, difficulty: player.difficulty, pace, years, time, over: Boolean(now.result) };
}

function upToDate(state) {
  try { return /** @type {any} */ (migrate(state)); } catch (err) { throw new Error(/^this save is newer/.test(err.message) ? err.message : DAMAGED); }
}
