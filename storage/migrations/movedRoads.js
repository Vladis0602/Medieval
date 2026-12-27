// What a save needs when a map loses roads or a province gets another sea (v27 → v28, v28 → v29): an army
// on a road that is gone stands in the town it last was in, without a march; a battle there is called off; a
// coastal fort, begun or built, faces the new sea. The input is not changed.

/**
 * @param {any} state
 * @param {string[]} roads  roads that are gone, "a|b" with a < b; a coast road is "province|sea zone"
 * @param {Record<string, [string, string]>} shores  province → [the sea it had, the sea it has now]
 */
export function movedRoads(state, roads, shores) {
  const GONE = new Set(roads);
  const gone = (a, b) => GONE.has(a < b ? `${a}|${b}` : `${b}|${a}`);
  const onGone = (r) => Boolean(r) && gone(r.a, r.b);
  const pathGone = (path) => path.some((p, i) => i > 0 && gone(path[i - 1], p));
  const mapOf = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([id, x]) => [id, fn(x, id)]));

  // Does what an army does now, or waits to do, lead over a road that is gone?
  function lost(army) {
    const { move, wait } = army;
    if (onGone(army.road)) return true;
    if (move) {
      const { leg, path, point } = move;
      const next = leg ? [leg.toFrac === 0 ? leg.a : leg.b] : []; // the town this stretch leads to: an army may be turning back
      if (onGone(leg) || onGone(point) || pathGone([...next, ...path])) return true;
    }
    return Boolean(wait) && (pathGone(wait.route) || (wait.target.toward !== undefined && gone(wait.target.province, wait.target.toward)));
  }

  function facing(forts, pid) {
    const [from, to] = shores[pid] ?? [];
    if (!forts[from]) return forts;
    const { [from]: fort, ...rest } = forts;
    return { ...rest, [to]: fort };
  }

  const ended = new Set(Object.values(state.battles).filter((b) => onGone(b.road)).map((b) => b.id));
  const stopped = new Set(Object.values(state.armies).filter(lost).map((a) => a.id));
  const dead = new Set(Object.values(state.armies).filter((a) => stopped.has(a.id)).flatMap((a) => [a.move?.scheduleId, a.wait?.scheduleId]).filter(Boolean));
  return {
    ...state,
    armies: mapOf(state.armies, (a) => (stopped.has(a.id) ? { ...a, move: null, wait: null, road: null, forced: false } : a)),
    battles: Object.fromEntries(Object.entries(state.battles).filter(([id]) => !ended.has(id))),
    provinces: mapOf(state.provinces, (p, id) => ({
      ...p, borderForts: facing(p.borderForts, id), construction: p.construction.map((j) => (j.toward && shores[id]?.[0] === j.toward ? { ...j, toward: shores[id][1] } : j)),
    })),
    scheduled: state.scheduled.filter((s) => !dead.has(s.id) && !ended.has(s.payload?.battleId)),
  };
}
