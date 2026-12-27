// Realm names over their lands when the map is zoomed out (M5.5, U8, D-110). Pure: no DOM.
import { MARKER } from "./armies.js";

/** On-screen size range (px) of a realm's name. */
export const REALM_NAME_PX = Object.freeze({ min: 12, max: 30 });
/** Average glyph width as a share of the font size (Georgia bold). */
const GLYPH_WIDTH = 0.6;
/** The piece of land with the capital counts this many times its size. */
const CAPITAL_WEIGHT = 2;
/** A name may use this share of the width of its land. */
const FIT_SHARE = 0.9;

/**
 * The name to write on the map: "Kingdom of France" → "France", "Welf Germany (Otto IV)" → "Welf Germany",
 * "Grand Principality of Vladimir" → "Vladimir".
 * @param {string} name
 */
export function shortRealmName(name) {
  const plain = name.replace(/\s*\([^)]*\)/g, "").trim();
  return /^[\p{L}-]+(?: [\p{L}-]+)? of (?:the )?(.+)$/u.exec(plain)?.[1] ?? plain;
}

/**
 * Where each major realm's name goes: the middle of its largest piece of land, and how wide that is. Straits part
 * the pieces, or a name would lie in the sea between them; the capital's piece wins unless it is far smaller (D-224).
 * @param {{labels: Record<string, {at: number[], width: number}>, proj: {toXY: (lon: number, lat: number) => [number, number]}, mapData: any}} model
 * @param {any} world
 * @param {(pid: string) => string|undefined} ownerOf
 * @param {(realm: string) => string|null|undefined} [capitalOf]  its army marker stands there: the name keeps clear of it
 * @returns {{realm: string, name: string, x: number, y: number, width: number, capital: [number, number]|null}[]}
 */
export function realmNameSpots(model, world, ownerOf, capitalOf = () => null) {
  const spot = Object.fromEntries(Object.entries(model.labels).map(([id, l]) => [id, { at: model.proj.toXY(l.at[0], l.at[1]), w: l.width }]));
  const seen = new Set();
  const best = new Map();
  const strait = (n) => n.link === "strait";
  for (const id of Object.keys(spot)) {
    const owner = ownerOf(id);
    if (seen.has(id) || !owner || !world.realms[owner] || world.realms[owner].minor) continue;
    const piece = [];
    const queue = [id];
    seen.add(id);
    while (queue.length) {
      const p = queue.pop();
      piece.push(p);
      for (const n of world.provinces[p].neighbors) if (!strait(n) && !seen.has(n.id) && spot[n.id] && ownerOf(n.id) === owner) { seen.add(n.id); queue.push(n.id); }
    }
    const area = piece.reduce((s, p) => s + spot[p].w ** 2, 0);
    const weight = area * (piece.includes(capitalOf(owner)) ? CAPITAL_WEIGHT : 1);
    if (weight > (best.get(owner)?.weight ?? 0)) best.set(owner, { area, weight, piece });
  }
  return [...best].map(([realm, { area, piece }]) => {
    const mid = (i) => piece.reduce((s, p) => s + spot[p].at[i] * spot[p].w ** 2, 0) / area;
    const x0 = Math.min(...piece.map((p) => spot[p].at[0] - spot[p].w / 2)), x1 = Math.max(...piece.map((p) => spot[p].at[0] + spot[p].w / 2));
    return { realm, name: shortRealmName(world.realms[realm].name), x: mid(0), y: mid(1), width: x1 - x0, capital: spot[capitalOf(realm)] ? model.proj.toXY(world.provinces[capitalOf(realm)].lon, world.provinces[capitalOf(realm)].lat) : null };
  });
}

/**
 * Lines and size of a name at a zoom: one line, or two when that is clearly bigger.
 * @param {string} name
 * @param {number} width  map units
 * @param {number} ppu    screen px per map unit
 * @returns {{lines: string[], px: number, visible: boolean}}
 */
export function layoutRealmName(name, width, ppu) {
  const room = width * ppu * FIT_SHARE;
  const size = (lines) => Math.min(REALM_NAME_PX.max, room / (Math.max(...lines.map((l) => l.length)) * GLYPH_WIDTH));
  const words = name.split(" ");
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const two = splits.sort((a, b) => size(b) - size(a))[0];
  const lines = two && size(two) > size([name]) * 1.25 && size([name]) < REALM_NAME_PX.max * 0.6 ? two : [name];
  return { lines, px: Math.max(REALM_NAME_PX.min, size(lines)), visible: size(lines) >= REALM_NAME_PX.min * 0.8 };
}

/** Room a capital takes on screen: half the width of the shield on it, its top above the city, the star below (px). */
const MARKER_ROOM = { side: MARKER.width / 2 + 2, above: MARKER.height + MARKER.capitalLift + 2, below: 8 };

/**
 * The y of a name (map units), moved under the capital's city when the marker there would cover it.
 * @param {{x: number, y: number, capital?: [number, number]|null}} spot
 * @param {string[]} lines
 * @param {number} px   font size on screen
 * @param {number} ppu  screen px per map unit
 */
export function clearOfCapital({ x, y, capital }, lines, px, ppu) {
  if (!capital) return y;
  const halfWidth = Math.max(...lines.map((l) => l.length)) * GLYPH_WIDTH * px / 2, halfHeight = lines.length * px * 0.55;
  const dx = Math.abs(capital[0] - x) * ppu, dy = (y - capital[1]) * ppu; // dy > 0: the name is below the city
  if (dx > halfWidth + MARKER_ROOM.side || dy > halfHeight + MARKER_ROOM.below || dy < -halfHeight - MARKER_ROOM.above) return y;
  return capital[1] + (halfHeight + MARKER_ROOM.below) / ppu;
}

/** Do two boxes on the map touch? Each is [x0, y0, x1, y1]. */
export const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** How far a name may move: half the width of its land and this much (map units). Farther off it would seem to belong to another realm. */
const LEEWAY = 38;
/** Steps a name may move from its land's middle, in its own width and height, each at three sizes: near first, and rather smaller than far. */
const STEPS = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].flatMap((dx) => [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2].flatMap((dy) => [0, 1, 2].map((size) => ({ dx, dy, size, cost: Math.hypot(dx * 2, dy) + size * 0.4 }))))
  .sort((a, b) => a.cost - b.cost);
/** Half the room of a capital's star (px). */
const STAR_ROOM = 9;
/** What it costs a name to be wholly hidden by shields and stars, in steps: a small corner is better than a long way off. */
const HIDDEN_COST = 15;
/** A name hidden more than this is left out: the shield over it tells whose land it is. */
const MOST_HIDDEN = 0.15;

/**
 * Lay out all names at a zoom so that none lies on another (D-224): the largest lands first; a name in the way moves
 * a little or gets smaller. Shields lie over the names: a name takes the place that hides least
 * of it, and is left out when it would be mostly hidden (D-246). A name too wide for its land is still shown, small, if there is room next to it.
 * @param {ReturnType<typeof realmNameSpots>} spots
 * @param {number} ppu  screen px per map unit
 * @param {{width: number, height: number}} [frame]  the map: names stay inside
 * @param {{shields?: [number, number][], first?: string|null}} [o]  shields: the tips of the shields in sight; first: the player's realm, placed before the others
 * @returns {{realm: string, lines: string[], px: number, x: number, y: number, box: number[]}[]}  x, y and box in map units
 */
export function placeRealmNames(spots, ppu, frame, { shields = [], first = null } = {}) {
  const marks = [
    ...shields.map(([x, y]) => [x - MARKER_ROOM.side / ppu, y - (MARKER.height + 2) / ppu, x + MARKER_ROOM.side / ppu, y]),
    ...spots.filter((s) => s.capital).map(({ capital: [x, y] }) => [x - STAR_ROOM / ppu, y - STAR_ROOM / ppu, x + STAR_ROOM / ppu, y + STAR_ROOM / ppu]),
  ];
  const placed = [];
  for (const s of [...spots].sort((a, b) => Number(b.realm === first) - Number(a.realm === first) || b.width - a.width || (a.realm < b.realm ? -1 : 1))) {
    const own = layoutRealmName(s.name, s.width, ppu);
    const sizes = own.visible ? [own.px, Math.max(REALM_NAME_PX.min, own.px * 0.75), REALM_NAME_PX.min] : [REALM_NAME_PX.min];
    const found = bestPlace(s, own.lines, sizes, ppu, frame, placed.map((p) => p.box), marks);
    if (found) placed.push({ realm: s.realm, lines: own.lines, ...found });
  }
  return placed;
}

/** The area two boxes share. */
const shared = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/** The best size and place: on no other name, near, large and little hidden by shields and stars. Null when there is no room. */
function bestPlace(spot, lines, sizes, ppu, frame, taken, marks) {
  let best = null, least = Infinity;
  for (const { dx, dy, size, cost } of STEPS) {
    if (cost >= least) break; // the steps only get dearer
    const px = sizes[size];
    if (!px) continue;
    const w = Math.max(...lines.map((l) => l.length)) * GLYPH_WIDTH * px / ppu, h = lines.length * px * 1.05 / ppu;
    const x = spot.x + dx * w, y = clearOfCapital(spot, lines, px, ppu) + dy * h;
    if (Math.hypot(x - spot.x, y - spot.y) > spot.width / 2 + LEEWAY) continue;
    const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
    if (frame && (box[0] < 0 || box[1] < 0 || box[2] > frame.width || box[3] > frame.height)) continue;
    if (taken.some((b) => overlap(b, box))) continue;
    const hidden = marks.reduce((s, b) => s + shared(b, box), 0) / (w * h), total = cost + HIDDEN_COST * hidden;
    if (hidden <= MOST_HIDDEN && total < least) { least = total; best = { px, x, y, box }; }
  }
  return best;
}
