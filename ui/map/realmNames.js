// Realm names over their lands when the map is zoomed out (M5.5, U8, D-110). Pure: no DOM.

/** On-screen size range (px) of a realm's name. */
export const REALM_NAME_PX = Object.freeze({ min: 12, max: 30 });
/** Average glyph width as a share of the font size (Georgia bold). */
const GLYPH_WIDTH = 0.6;
/** A name may use this share of the width of its land. */
const FIT_SHARE = 0.9;

/**
 * The name to write on the map: "Kingdom of France" → "France", "Welf Germany (Otto IV)" → "Welf Germany".
 * @param {string} name
 */
export function shortRealmName(name) {
  const plain = name.replace(/\s*\([^)]*\)/g, "").trim();
  return /^[\p{L}-]+ of (?:the )?(.+)$/u.exec(plain)?.[1] ?? plain;
}

/**
 * Where each major realm's name goes: the middle of its largest piece of land, and how wide that is.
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
  for (const id of Object.keys(spot)) {
    const owner = ownerOf(id);
    if (seen.has(id) || !owner || !world.realms[owner] || world.realms[owner].minor) continue;
    const piece = [];
    const queue = [id];
    seen.add(id);
    while (queue.length) {
      const p = queue.pop();
      piece.push(p);
      for (const n of world.provinces[p].neighbors) if (!seen.has(n.id) && spot[n.id] && ownerOf(n.id) === owner) { seen.add(n.id); queue.push(n.id); }
    }
    const area = piece.reduce((s, p) => s + spot[p].w ** 2, 0);
    if (area > (best.get(owner)?.area ?? 0)) best.set(owner, { area, piece });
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

/** Room an army marker takes on screen around a city: half its width, above and below it (px). */
const MARKER_ROOM = { side: 15, above: 32, below: 8 };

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
