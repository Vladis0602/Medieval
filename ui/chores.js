// Spreads the refreshing of the windows over frames while the game runs (M5.5, D-113). Numbers that
// change a few times a second read as live; working them all out every frame would make the map
// stutter on a phone. At most one chore runs per frame, the most overdue first. Pure but for the
// injected clock and timer, so it is tested in Node.

/**
 * @param {{run: () => void, every: number}[]} chores  every: ms of real time between two runs
 * @param {{now?: () => number, later?: (fn: () => void, ms: number) => any, cancel?: (id: any) => void}} [env]
 */
export function createChores(chores, { now = () => performance.now(), later = setTimeout, cancel = clearTimeout } = {}) {
  const at = chores.map(() => -Infinity);
  const late = (i, t) => t - at[i] - chores[i].every;
  let timer = null;
  const longest = Math.max(...chores.map((c) => c.every));

  /** Everything now: after an order, a selection, or when the game stops. */
  function all() {
    cancel(timer);
    timer = null;
    const t = now();
    chores.forEach((c, i) => { at[i] = t; c.run(); });
  }
  return {
    all,
    /** The state changed in this frame. If it was the last change, the rest catches up on its own. */
    tick() {
      const t = now();
      let next = -1;
      for (let i = 0; i < chores.length; i++) if (late(i, t) >= 0 && (next < 0 || late(i, t) > late(next, t))) next = i;
      if (next >= 0) { at[next] = t; chores[next].run(); }
      cancel(timer);
      timer = later(all, longest);
    },
  };
}
