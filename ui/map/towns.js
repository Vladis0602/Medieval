// The towns as small drawings that grow with what is built there, and get walls with their fort (D-256). They
// lie on the base map and change only when something is finished, seen or lost (D-083). From afar the plain dots
// of mapSvg.js stay. Pure (no DOM); worksLayer.js draws them.

/** Towns are drawn from this zoom on (px on screen per map unit), as the mountains and trees are. */
export const TOWNS_PPU = 1.1;
/** Armies in a town stand this much higher (px), so that it shows under them. */
export const TOWN_LIFT = 15;
/** Where a capital's star goes beside the drawing (px). */
export const TOWN_STAR = [15, -7];

/** Room for a town of any size with its walls, around its point (px at size 1): so names keep clear as it grows. */
export const TOWN_BOX = [-14.5, -12, 14.5, 9];
/** How large towns are drawn at a zoom (`ppu`: px per map unit). */
export const townScale = (ppu) => Math.min(1.35, 0.85 + ppu * 0.08);

const INK = "#3b2f1e", WALL = "#f4ecd8", ROOF = "#a5422c", STONE = "#cfc3a6";
/** Buildings that are no houses of the town. */
const OUTSIDE = new Set(["road"]);
/** From how many points a town is a village, a town, a large town, a city: levels built, a fort's level counts twice. */
const GROWS_AT = [0, 3, 7, 11];

/**
 * How large a town is, by what the player knows of it: forts are public, buildings out of sight are null.
 * @param {any} prov  a province of the player's view
 * @returns {{size: number, walls: number, church: boolean}}  size 0 to 3; walls: the fort's level
 */
export function townOf(prov) {
  const built = Object.entries(prov?.buildings ?? {}).reduce((s, [id, n]) => s + (OUTSIDE.has(id) ? 0 : n), 0);
  const walls = prov?.fortLevel ?? 0, points = built + 2 * walls;
  return { size: GROWS_AT.findLastIndex((n) => points >= n), walls, church: (prov?.buildings?.church ?? 0) > 0 };
}

/** Houses as [x, foot, width], the back row first; a larger town has all of the smaller one's. */
const HOUSES = [
  [[-4, 3, 6], [3.5, 3.5, 6]],
  [[-0.5, -0.5, 5.5], [-4, 3, 6], [3.5, 3.5, 6]],
  [[-5.5, -0.5, 5.5], [5.5, -0.5, 5.5], [-0.5, -1, 5.5], [-7, 3.5, 6], [0, 3.5, 6], [7, 3.5, 6]],
  [[-3, -4.500, 5], [4, -4.500, 5], [-8, -0.5, 5.5], [8, -0.5, 5.5], [-1, -1, 6], [-9.5, 3.5, 6], [-3, 3.5, 6], [3.5, 3.5, 6], [9.5, 3.5, 6]],
];
const n = (v) => Number(v.toFixed(1));
const house = ([x, y, w]) => ({ wall: `M${n(x - w / 2)} ${n(y)}v-3h${w}v3Z`, roof: `M${n(x - w / 2 - 0.7)} ${n(y - 2.8)}L${n(x)} ${n(y - 6.2)}L${n(x + w / 2 + 0.7)} ${n(y - 2.8)}Z` });
/** Half the width of a town with its walls. */
const HALF = [8.5, 9, 11.5, 14];

/** What stands before the houses: a fence of stakes, a wall, a wall with towers, with a keep above. */
function wallsSvg(level, half) {
  if (!level) return "";
  if (level === 1) return `<path d="M${-half} 7V3.500M${-half} 5.300H${half}${Array.from({ length: Math.floor(half / 1.5) }, (_, i) => `M${n(-half + (i + 1) * 3)} 7V3.500`).join("")}" fill="none" stroke="${INK}" stroke-width="1"/>`;
  const teeth = Array.from({ length: Math.floor(half / 2) }, () => "v-1.500h2v1.500h2").join(""), long = Math.floor(half / 2) * 2;
  const tower = (x) => `<path d="M${n(x - 2)} 8V1h-.6v-2.500h1.300v1.200h2.600v-1.200h1.300V1H${n(x + 2)}V8Z" fill="${STONE}" stroke="${INK}" stroke-width=".8"/>`;
  return `<path d="M${-long} 8V4${teeth}V8Z" fill="${STONE}" stroke="${INK}" stroke-width=".8"/><path d="M-1.300 8V6.500a1.300 1.300 0 0 1 2.600 0V8Z" fill="${INK}"/>${level > 2 ? tower(-long) + tower(long) : ""}`;
}

const DRAWN = new Map();
/** The drawing of a town around (0, 0), in px. */
export function townSvg({ size, walls, church }) {
  const key = `${size}${walls}${church}`;
  if (DRAWN.has(key)) return DRAWN.get(key);
  const houses = HOUSES[size].map(house), half = HALF[size];
  const back = size === 3 ? -5 : size === 2 ? -2 : -1;
  const spire = church ? `<path d="M${n(half / 3 - 1.5)} ${back + 2}V${back - 6}l1.500-5.500 1.500 5.500V${back + 2}Z" fill="${WALL}" stroke="${INK}" stroke-width=".8"/>` : "";
  const keep = walls > 3 ? `<path d="M${n(-half / 2 - 3)} ${back + 2}V${back - 8}h1.500v1.500h1v-1.500h1.500v1.500h1v-1.500h1.500V${back + 2}Z" fill="${STONE}" stroke="${INK}" stroke-width=".8"/>` : "";
  const svg = `${keep}${spire}${houses.map((h) => `<path d="${h.wall}" fill="${WALL}" stroke="${INK}" stroke-width=".7"/><path d="${h.roof}" fill="${ROOF}" stroke="${INK}" stroke-width=".7"/>`).join("")}${wallsSvg(walls, half)}`;
  DRAWN.set(key, svg);
  return svg;
}

/**
 * The towns inside an area ([x, y, width, height] in map units), at a fixed size on screen.
 * @param {{x: number, y: number, town: ReturnType<typeof townOf>}[]} towns  @param {number} ppu  px per map unit
 */
export function townMarksSvg(towns, ppu, [ax, ay, aw, ah]) {
  const near = 20 / ppu, scale = (townScale(ppu) / ppu).toFixed(5);
  return towns.filter((t) => t.x > ax - near && t.x < ax + aw + near && t.y > ay - near && t.y < ay + ah + near)
    .map((t) => `<g transform="translate(${t.x.toFixed(2)} ${t.y.toFixed(2)}) scale(${scale})">${townSvg(t.town)}</g>`).join("");
}
