// Where saved games are kept in this browser (M12, D-164): IndexedDB, or localStorage where that is
// not allowed. A save is a head (what the list shows) and a game (everything needed to go on);
// they are kept apart, so listing the saves never reads a game.

/** @typedef {{id: string, [key: string]: any}} Head */
/**
 * @typedef {object} Store
 * @property {() => Promise<Head[]>} heads
 * @property {(id: string) => Promise<{head: Head, game: any}|null>} get
 * @property {(head: Head, game: any) => Promise<void>} put  both or neither
 * @property {(id: string) => Promise<void>} remove
 */

const DB = "medieval";
const PREFIX = "medieval.save.";

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const finished = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("the browser stopped the save"));
});

/** @param {IDBFactory} factory @returns {Promise<Store>} */
async function indexedDbStore(factory) {
  const opening = factory.open(DB, 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore("heads", { keyPath: "id" });
    opening.result.createObjectStore("games");
  };
  const db = await done(opening);
  const both = (mode) => { const tx = db.transaction(["heads", "games"], mode); return { tx, heads: tx.objectStore("heads"), games: tx.objectStore("games") }; };
  return {
    heads: () => done(db.transaction("heads").objectStore("heads").getAll()),
    async get(id) {
      const { heads, games } = both("readonly");
      const [head, game] = await Promise.all([done(heads.get(id)), done(games.get(id))]);
      return head && game ? { head, game } : null;
    },
    put(head, game) {
      const { tx, heads, games } = both("readwrite");
      heads.put(head);
      games.put(game, head.id);
      return finished(tx);
    },
    remove(id) {
      const { tx, heads, games } = both("readwrite");
      heads.delete(id);
      games.delete(id);
      return finished(tx);
    },
  };
}

/** @param {Pick<Storage, "getItem"|"setItem"|"removeItem">} storage @returns {Store} */
export function localStore(storage) {
  const read = (key) => JSON.parse(storage.getItem(PREFIX + key) ?? "null");
  const heads = () => read("heads") ?? [];
  const setHeads = (list) => storage.setItem(`${PREFIX}heads`, JSON.stringify(list));
  return {
    heads: async () => heads(),
    async get(id) {
      const head = heads().find((h) => h.id === id);
      const game = read(id);
      return head && game ? { head, game } : null;
    },
    async put(head, game) {
      storage.setItem(PREFIX + head.id, JSON.stringify(game)); // when it is full this throws, and the older save stays
      const before = heads();
      try { setHeads([...before.filter((h) => h.id !== head.id), head]); } catch (err) {
        if (!before.some((h) => h.id === head.id)) storage.removeItem(PREFIX + head.id); // or it would fill the storage unseen
        throw err;
      }
    },
    async remove(id) {
      setHeads(heads().filter((h) => h.id !== id));
      storage.removeItem(PREFIX + id);
    },
  };
}

/** The best store this browser allows. Throws, in words for the player, where it allows none. @returns {Promise<Store>} */
export async function openStore() {
  try { if (globalThis.indexedDB) return await indexedDbStore(globalThis.indexedDB); } catch { /* not allowed here: try the other */ }
  try { if (globalThis.localStorage) return localStore(globalThis.localStorage); } catch { /* nor that */ }
  throw new Error("this browser doesn't let the game keep anything");
}
