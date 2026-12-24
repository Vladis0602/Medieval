// Number groups (M12.5, D-184): Ctrl + 1–9 keeps the selected armies under a number, the number
// selects them again. An aid of the interface, not game state: kept in the browser, for the last
// game played. Pure but for the injected storage.

const KEY = "medieval.armyGroups";

/**
 * The number of a digit key, or null. By the key's place, not its character: on some keyboards the
 * digits of the top row need Shift.
 * @param {{code: string, key?: string, altKey?: boolean, shiftKey?: boolean}} e
 */
export function groupKey(e) {
  const m = /^(Digit|Numpad)([1-9])$/.exec(e.code ?? "");
  if (m?.[1] === "Numpad" && e.key !== m[2]) return null; // without Num Lock these are arrows and Home
  return m && !e.altKey && !e.shiftKey ? Number(m[2]) : null;
}

/**
 * @param {string} gameId
 * @param {Storage|null} [storage]
 */
export function createArmyGroups(gameId, storage = safeStorage()) {
  /** @type {Record<string, string[]>} */
  let groups = {};
  try {
    const kept = JSON.parse(storage?.getItem(KEY) ?? "null");
    if (kept?.gameId === gameId && kept.groups && typeof kept.groups === "object") groups = kept.groups;
  } catch { /* unreadable: start afresh */ }
  return {
    /** Keep these armies under a number, in place of what was there. */
    set(n, ids) {
      groups = { ...groups, [n]: [...ids] };
      try { storage?.setItem(KEY, JSON.stringify({ gameId, groups })); } catch { /* not kept: fine */ }
    },
    /** Those of a group that are still there. @param {(id: string) => boolean} isOwn @returns {string[]} */
    get: (n, isOwn) => (groups[n] ?? []).filter(isOwn),
    /** The numbers an army has. @param {string} id @returns {string[]} */
    of: (id) => Object.keys(groups).filter((n) => groups[n].includes(id)),
  };
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
