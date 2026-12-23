// What changed between two plain objects, part by part (M11, D-157): the game sends the screen only that.

/**
 * Sends plain objects part by part: only the top-level parts that differ from what was sent before.
 * @returns {(next: any) => {parts: Record<string, any>, gone: string[]}}
 */
export function createDelta() {
  /** Part → [the object sent, its text]. */
  let sent = new Map();
  return (next) => {
    const parts = {};
    const now = new Map();
    for (const [k, v] of Object.entries(next)) {
      const old = sent.get(k);
      if (old && old[0] === v) { now.set(k, old); continue; }
      const text = JSON.stringify(v);
      if (!old || old[1] !== text) parts[k] = v;
      now.set(k, [v, text]);
    }
    const gone = [...sent.keys()].filter((k) => !now.has(k));
    sent = now;
    return { parts, gone };
  };
}

/** Puts a delta into what was received before: a new object if anything changed; unchanged parts stay the same objects. */
export function applyDelta(before, { parts, gone }) {
  if (before && !gone.length && !Object.keys(parts).length) return before;
  const next = { ...before, ...parts };
  for (const k of gone) delete next[k];
  return next;
}
