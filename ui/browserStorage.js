/** The browser's store for small preferences (localStorage), or null where it is not allowed. @returns {Storage|null} */
export function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
