// Schema v27 → v28 (D-237): on the 1200 map (europe) two crossings are gone, and Croatia's and Zara's
// shores each lie on the other part of the Adriatic. An army on such a road stands in the town it last
// was in, without a march; a battle there is called off. A coastal fort faces the new sea. The state's shape is as before.

const GONE = new Set(["prov_jutland|prov_zealand", "prov_rugen|prov_zealand", "prov_croatia|sea_upper_adriatic", "prov_zara|sea_lower_adriatic"]);
const SHORE = { prov_croatia: ["sea_upper_adriatic", "sea_lower_adriatic"], prov_zara: ["sea_lower_adriatic", "sea_upper_adriatic"] };

const gone = (a, b) => GONE.has(a < b ? `${a}|${b}` : `${b}|${a}`);
const onGone = (r) => Boolean(r) && gone(r.a, r.b);
const pathGone = (path) => path.some((p, i) => i > 0 && gone(path[i - 1], p));
const mapOf = (obj, fn) => Object.fromEntries(Object.entries(obj).map(([id, x]) => [id, fn(x, id)]));

/** Does what an army does now, or waits to do, lead over a road that is gone? */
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
  const [from, to] = SHORE[pid] ?? [];
  if (!forts[from]) return forts;
  const { [from]: fort, ...rest } = forts;
  return { ...rest, [to]: fort };
}

/**
 * @param {any} state  a v27 state (not changed)
 * @returns {any} the v28 state
 */
export function v27ToV28(state) {
  if (state.mapId !== "europe") return { ...state, schemaVersion: 28 };
  const ended = new Set(Object.values(state.battles).filter((b) => onGone(b.road)).map((b) => b.id));
  const stopped = new Set(Object.values(state.armies).filter(lost).map((a) => a.id));
  const dead = new Set(Object.values(state.armies).filter((a) => stopped.has(a.id)).flatMap((a) => [a.move?.scheduleId, a.wait?.scheduleId]).filter(Boolean));
  return {
    ...state,
    schemaVersion: 28,
    armies: mapOf(state.armies, (a) => (stopped.has(a.id) ? { ...a, move: null, wait: null, road: null, forced: false } : a)),
    battles: Object.fromEntries(Object.entries(state.battles).filter(([id]) => !ended.has(id))),
    provinces: mapOf(state.provinces, (p, id) => ({
      ...p, borderForts: facing(p.borderForts, id), construction: p.construction.map((j) => (j.toward && SHORE[id]?.[0] === j.toward ? { ...j, toward: SHORE[id][1] } : j)),
    })),
    scheduled: state.scheduled.filter((s) => !dead.has(s.id) && !ended.has(s.payload?.battleId)),
  };
}
