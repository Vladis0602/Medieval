// What makes a random map fair, in numbers. Everything is measured before a single match is played.

const ratio = (list) => Math.max(...list) / Math.min(...list);
const outside = (x, [low, high]) => Math.max(0, low - x, x - high);

/** Measures of the starting places, one entry per realm. */
export function placeMeasures(land, { owner, groups, capitals }) {
  return groups.map((group, r) => {
    const independents = new Set(), rivals = new Set();
    let border = 0, coastal = 0, spread = 0;
    for (const p of group) {
      if (land.coastal[p]) coastal += 1;
      spread += land.far[capitals[r]][p];
      for (const n of land.near[p]) {
        if (owner[n.to] === r) continue;
        border += n.border;
        if (owner[n.to] < 0) independents.add(n.to); else rivals.add(owner[n.to]);
      }
    }
    let toRival = Infinity;
    capitals.forEach((c, k) => { if (k !== r) toRival = Math.min(toRival, land.far[capitals[r]][c]); });
    return { independents: independents.size, rivals: rivals.size, border, coastal, toRival, spread };
  });
}

/** How many independent provinces lie together in the largest piece: else a few realms get a whole empty corner. */
export function emptyLand(land, owner) {
  const seen = new Set();
  let most = 0;
  for (let p = 0; p < owner.length; p++) {
    if (owner[p] >= 0 || seen.has(p)) continue;
    const piece = [p];
    seen.add(p);
    for (const x of piece) for (const n of land.near[x]) if (owner[n.to] < 0 && !seen.has(n.to)) { seen.add(n.to); piece.push(n.to); }
    most = Math.max(most, piece.length);
  }
  return most;
}

/** Independent provinces that only one realm can reach by itself: a free step for that realm alone. */
export const gifts = (land, owner) => owner.filter((o, p) => o < 0 && land.near[p].length > 0 && new Set(land.near[p].map((n) => owner[n.to])).size === 1 && owner[land.near[p][0].to] >= 0).length;

/** How far the starting places are from fair: below 1 every limit is kept, and less is better. */
export function unfairPlaces(measures, empty, fair) {
  const all = (key) => measures.map((m) => m[key]);
  const over = (x, limit) => (Number.isFinite(x) ? Math.max(0, x - limit) : 5);
  const broken = measures.reduce((n, m) => n + outside(m.independents, fair.independentsBeside) + outside(m.rivals, fair.rivalsBeside) + outside(m.coastal, fair.coastal), 0)
    + 4 * over(ratio(all("toRival")), fair.capitalDistanceRatio) + 3 * over(ratio(all("border")), fair.openBorderRatio) + 0.5 * Math.max(0, empty - fair.emptyLand);
  const loose = 0.12 * Math.min(5, ratio(all("toRival"))) + 0.05 * Math.min(5, ratio(all("border"))) + 0.03 * Math.min(5, ratio(all("spread"))) + all("spread").reduce((a, b) => a + b, 0) / measures.length / 9000;
  return (broken > 1e-9 ? 1 + broken : 0) + loose;
}

/**
 * The report of a whole map: every measure, its limit and whether it is kept.
 * @returns {{id: string, value: string, limit: string, ok: boolean}[]}
 */
export function fairReport(places, empty, given, deal, fair) {
  const all = (key) => places.map((m) => m[key]), range = (key) => `${Math.min(...all(key))}–${Math.max(...all(key))}`;
  const inside = (key, limits) => places.every((m) => outside(m[key], limits) === 0);
  const two = (x) => x.toFixed(2);
  return [
    { id: "value", value: two(deal.valueRatio), limit: `≤ ${fair.valueRatio}`, ok: deal.valueRatio <= fair.valueRatio + 1e-9 },
    { id: "resources", value: `${deal.exact} of ${places.length}`, limit: "all", ok: deal.exact === places.length && deal.errors === 0 },
    { id: "suppliers", value: `${deal.supplied} of ${places.length}`, limit: "all", ok: deal.supplied === places.length },
    { id: "independents", value: range("independents"), limit: fair.independentsBeside.join("–"), ok: inside("independents", fair.independentsBeside) },
    { id: "rivals", value: range("rivals"), limit: fair.rivalsBeside.join("–"), ok: inside("rivals", fair.rivalsBeside) },
    { id: "distance", value: two(ratio(all("toRival"))), limit: `≤ ${fair.capitalDistanceRatio}`, ok: ratio(all("toRival")) <= fair.capitalDistanceRatio + 1e-9 },
    { id: "border", value: two(ratio(all("border"))), limit: `≤ ${fair.openBorderRatio}`, ok: ratio(all("border")) <= fair.openBorderRatio + 1e-9 },
    { id: "coast", value: range("coastal"), limit: fair.coastal.join("–"), ok: inside("coastal", fair.coastal) },
    { id: "emptyLand", value: String(empty), limit: `≤ ${fair.emptyLand}`, ok: empty <= fair.emptyLand },
    { id: "gifts", value: String(given), limit: `≤ ${fair.gifts}`, ok: given <= fair.gifts },
  ];
}
