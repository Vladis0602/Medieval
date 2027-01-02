// What makes a random map fair, in numbers. Everything is measured before a single match is played.

const ratio = (list) => Math.max(...list) / Math.min(...list);
const outside = (x, [low, high]) => Math.max(0, low - x, x - high);

/**
 * Who gets to the independent provinces first, counted in provinces on the way through independent land.
 * easy: only this realm gets there first. alone: and no other is even one step behind. share: every independent
 * province split between those who get there first.
 */
export function firstComers(land, owner, realms) {
  const free = owner.map((o, p) => (o < 0 ? p : -1)).filter((p) => p >= 0), out = Array.from({ length: realms }, () => ({ easy: 0, alone: 0, share: 0 }));
  let reach = owner.map((o) => (o < 0 ? 0 : 1 << o)); // one bit for every realm that can be there by now
  const step = () => { const next = [...reach]; for (const p of free) for (const n of land.near[p]) next[p] |= reach[n.to]; reach = next; };
  const first = new Map(), late = new Map();
  for (let k = 0; k <= free.length && late.size < free.length; k++) {
    step();
    for (const p of free) if (first.has(p)) { if (!late.has(p)) late.set(p, reach[p]); } else if (reach[p]) first.set(p, reach[p]);
    if (!k && !first.size) break;
  }
  const bits = (mask) => out.map((_, r) => r).filter((r) => mask & (1 << r));
  for (const [p, mask] of first) {
    const who = bits(mask);
    for (const r of who) out[r].share += 1 / who.length;
    if (who.length === 1) { out[who[0]].easy += 1; if (late.get(p) === mask) out[who[0]].alone += 1; }
  }
  return out;
}

/** Measures of the starting places, one entry per realm. */
export function placeMeasures(land, { owner, groups, capitals }) {
  const room = firstComers(land, owner, groups.length);
  return groups.map((group, r) => {
    const independents = new Set(), rivals = new Set();
    let border = 0, front = 0, inner = 0, joints = 0, heart = 0, coastal = 0, spread = 0;
    for (const p of group) {
      if (land.coastal[p]) coastal += 1;
      spread += land.far[capitals[r]][p];
      for (const n of land.near[p]) {
        if (owner[n.to] === r) { if (n.kind === "land") { inner += n.border / 2; joints += 0.5; if (p === capitals[r]) heart += 1; } continue; }
        border += n.border;
        if (owner[n.to] < 0) independents.add(n.to); else { rivals.add(owner[n.to]); front += n.border; }
      }
    }
    let toRival = Infinity;
    capitals.forEach((c, k) => { if (k !== r) toRival = Math.min(toRival, land.far[capitals[r]][c]); });
    return { independents: independents.size, rivals: rivals.size, border, coastal, toRival, spread, joints, heart, pressed: front / inner, ...room[r] };
  });
}

/** The independent provinces in groups that hang together, each with the realms that touch it. */
function freeGroups(land, owner) {
  const seen = new Set(), out = [];
  for (let p = 0; p < owner.length; p++) {
    if (owner[p] >= 0 || seen.has(p)) continue;
    const group = [p], realms = new Set();
    seen.add(p);
    for (const x of group) for (const { to } of land.near[x]) if (owner[to] >= 0) realms.add(owner[to]); else if (!seen.has(to)) { seen.add(to); group.push(to); }
    out.push({ size: group.length, realms: realms.size });
  }
  return out;
}

/** How many independent provinces lie together in the largest group: else a few realms get a whole empty corner. */
export const emptyLand = (land, owner) => Math.max(0, ...freeGroups(land, owner).map((g) => g.size));

/** Independent provinces in groups that only one realm touches: nobody else can contest them. */
export const gifts = (land, owner) => freeGroups(land, owner).reduce((n, g) => n + (g.realms === 1 ? g.size : 0), 0);

/** How far the starting places are from fair: below 1 every limit is kept, and less is better. */
export function unfairPlaces(measures, empty, given, fair) {
  const all = (key) => measures.map((m) => m[key]);
  const over = (x, limit) => (Number.isFinite(x) ? Math.max(0, x - limit) : 5);
  const broken = measures.reduce((n, m) => n + outside(m.independents, fair.independentsBeside) + outside(m.rivals, fair.rivalsBeside) + outside(m.coastal, fair.coastal)
    + outside(m.easy, fair.easy) + Math.max(0, m.alone - fair.alone) + outside(m.share, fair.share) + Math.max(0, fair.joints - m.joints) + Math.max(0, fair.heart - m.heart) + 2 * Math.max(0, m.pressed - fair.pressed), 0)
    + 4 * over(ratio(all("toRival")), fair.capitalDistanceRatio) + 3 * over(ratio(all("border")), fair.openBorderRatio) + 0.5 * Math.max(0, empty - fair.emptyLand) + 0.5 * Math.max(0, given - fair.gifts);
  const loose = 0.12 * Math.min(5, ratio(all("toRival"))) + 0.05 * Math.min(5, ratio(all("border"))) + 0.03 * Math.min(5, ratio(all("spread"))) + all("spread").reduce((a, b) => a + b, 0) / measures.length / 9000 + 0.03 * Math.max(...all("pressed"));
  return (broken > 1e-9 ? 1 + broken : 0) + loose;
}

/**
 * The report on the resources: every measure, its limit and whether it is kept.
 * @returns {{id: string, value: string, limit: string, ok: boolean}[]}
 */
export function dealReport(deal, realms, fair) {
  return [
    { id: "value", value: deal.valueRatio.toFixed(2), limit: `≤ ${fair.valueRatio}`, ok: deal.valueRatio <= fair.valueRatio + 1e-9 },
    { id: "resources", value: `${deal.exact} of ${realms}`, limit: "all", ok: deal.exact === realms && deal.errors === 0 },
    { id: "suppliers", value: `${deal.supplied} of ${realms}`, limit: "all", ok: deal.supplied === realms },
  ];
}

/** The report on the starting places, in the same form. */
export function placeReport(places, empty, given, fair) {
  const all = (key) => places.map((m) => m[key]), range = (key) => `${Math.min(...all(key))}–${Math.max(...all(key))}`;
  const inside = (key, limits) => places.every((m) => outside(m[key], limits) === 0);
  const two = (x) => x.toFixed(2);
  return [
    { id: "independents", value: range("independents"), limit: fair.independentsBeside.join("–"), ok: inside("independents", fair.independentsBeside) },
    { id: "rivals", value: range("rivals"), limit: fair.rivalsBeside.join("–"), ok: inside("rivals", fair.rivalsBeside) },
    { id: "distance", value: two(ratio(all("toRival"))), limit: `≤ ${fair.capitalDistanceRatio}`, ok: ratio(all("toRival")) <= fair.capitalDistanceRatio + 1e-9 },
    { id: "border", value: two(ratio(all("border"))), limit: `≤ ${fair.openBorderRatio}`, ok: ratio(all("border")) <= fair.openBorderRatio + 1e-9 },
    { id: "coast", value: range("coastal"), limit: fair.coastal.join("–"), ok: inside("coastal", fair.coastal) },
    { id: "emptyLand", value: String(empty), limit: `≤ ${fair.emptyLand}`, ok: empty <= fair.emptyLand },
    { id: "gifts", value: String(given), limit: `≤ ${fair.gifts}`, ok: given <= fair.gifts },
    { id: "easy", value: range("easy"), limit: fair.easy.join("–"), ok: inside("easy", fair.easy) && places.every((m) => m.alone <= fair.alone) },
    { id: "share", value: `${Math.min(...all("share")).toFixed(1)}–${Math.max(...all("share")).toFixed(1)}`, limit: fair.share.join("–"), ok: inside("share", fair.share) },
    { id: "compact", value: String(Math.min(...all("joints"))), limit: `≥ ${fair.joints}`, ok: places.every((m) => m.joints >= fair.joints && m.heart >= fair.heart) },
    { id: "pressed", value: Math.max(...all("pressed")).toFixed(1), limit: `≤ ${fair.pressed}`, ok: places.every((m) => m.pressed <= fair.pressed) },
  ];
}
