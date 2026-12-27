// Mountains, hills, woods, marshes and steppe as small ink drawings on the land (D-245). Their places are
// worked out once per map, always the same, clear of the towns and names. They are fixed to the land and
// put together into four paths for what is in view (inView.js). Pure: no DOM.

import { labelPoint, pointInRings } from "./geometry.js";

/** Drawings by terrain, around (0, 0) in map units: what is filled light, green or dark, and the ink lines.
 *  gap: room between two of them; reach: half their size. An unknown terrain has none. */
const GLYPHS = {
  mountains: { gap: 9.5, reach: 4.4, light: "M-4.3 2C-2.5 0-1.500-2.200-.3-3.800C.8-2.200 2.200-.2 4.300 2Z", shade: "M-.3-3.800C.8-2.200 2.200-.2 4.300 2H1.500C1.300.2.5-1.500-.3-3.800Z", ink: "M-4.300 2C-2.500 0-1.500-2.200-.3-3.800C.8-2.200 2.200-.2 4.300 2M1-1.200l.7 1.700M1.800-.2l.9 1.700M-1.700.3l-.9 1.400" },
  hills: { gap: 10, reach: 3.5, light: "", shade: "", ink: "M-3.300 1.300C-2.300-1.300.2-1.500 1.300 1.300M.5-.3C1.500-1.500 3-.8 3.500 1.300M-2 1.200l.5-.9M-.9 1.200l.4-1" },
  forest: { gap: 6.2, reach: 2.4, leaf: "M0-2.300C1.500-2 2-.5 1.500.5C.8 1.500-1 1.500-1.500.5C-2-.8-1.300-2 0-2.300Z", ink: "M0 2.300V1.200M0-2.300C1.500-2 2-.5 1.500.5C.8 1.500-1 1.500-1.500.5C-2-.8-1.300-2 0-2.300M.4-1.600C1.300-1.100 1.300-.1.9.5" },
  marsh: { gap: 8, reach: 2.6, ink: "M-2.500 1h5M-1.300 1.900h3.200M0 .8V-1.800M0 .8C-.2-.4-.8-1-1.400-1.400M0 .8C.2-.4.8-1 1.400-1.400" },
  steppe: { gap: 9, reach: 2, ink: "M0 1V-1.200M0 1C-.2 0-.7-.5-1.300-.8M0 1C.2 0 .7-.5 1.300-.8" },
};
export const LAYERS = ["light", "leaf", "shade", "ink"];
/** Kept free around a town and around a province's name (map units). */
const TOWN = { x: 7, y: 6 }, NAME = { x: 9, y: 4.5 };
/** At most this many tries per place. */
const TRIES = 9;

/** Even numbers from 0 to 1, the same for the same province. */
function numbers(text) {
  let a = 2166136261;
  for (const c of text) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Places for a province's drawings, from north to south. @returns {[number, number][]} */
export function glyphPlaces(province, proj, { gap, reach }, name = labelPoint(province)) {
  const rings = province.polygon.map((r) => r.map(([lon, lat]) => proj.toXY(lon, lat)));
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const [tx, ty] = proj.toXY(province.lon, province.lat), [nx, ny] = proj.toXY(name[0], name[1]);
  const next = numbers(province.id), out = [];
  const free = (x, y) => (Math.abs(x - tx) > TOWN.x || Math.abs(y - ty) > TOWN.y)
    && (Math.abs(x - nx) > NAME.x || Math.abs(y - ny) > NAME.y)
    && out.every(([a, b]) => (a - x) ** 2 + ((b - y) * 1.35) ** 2 > gap * gap)
    && [[0, 0], [-reach, reach * 0.5], [reach, reach * 0.5], [0, -reach]].every(([dx, dy]) => pointInRings(rings, x + dx, y + dy));
  for (let i = Math.ceil((w * h) / (gap * gap)) * TRIES; i > 0; i--) {
    const x = x0 + next() * w, y = y0 + next() * h;
    if (free(x, y)) out.push([x, y]);
  }
  return out.sort((a, b) => a[1] - b[1]);
}

/** A drawing's path moved to a place: only its absolute points move. */
const moved = (d, x, y) => d.replace(/([MCHVL])([^A-Za-z]*)/g, (_, c, nums) => {
  let i = 0;
  return c + nums.replace(/-?(?:\d+\.?\d*|\.\d+)/g, (n) => {
    const vertical = c === "V" || (c !== "H" && i % 2 === 1);
    i += 1;
    return ` ${(Number(n) + (vertical ? y : x)).toFixed(1)}`;
  });
});

/**
 * The drawings of a province, as path data by layer; null for a terrain without any. Worked out when a
 * province first comes into view: all at once would hold up the start on a phone.
 * @param {ReturnType<typeof import("./mapSvg.js").createMapModel>} model
 * @returns {(provinceId: string) => Record<string, string>|null}
 */
export function landMarks(model) {
  const provinces = new Map(model.provinces.map((p) => [p.id, p])), known = new Map();
  return (id) => {
    if (known.has(id)) return known.get(id);
    const p = provinces.get(id), glyph = p && GLYPHS[p.terrain];
    const places = glyph ? glyphPlaces(p, model.proj, glyph, model.labels[id].at) : [];
    const marks = glyph ? Object.fromEntries(LAYERS.map((l) => [l, glyph[l] ? places.map(([x, y]) => moved(glyph[l], x, y)).join("") : ""])) : null;
    known.set(id, marks);
    return marks;
  };
}
