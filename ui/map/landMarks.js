// Mountains, hills, woods, marshes and steppe as small ink drawings on the land (D-245). Their places are
// worked out once per map, always the same, clear of the towns and names. They are fixed to the land;
// inView.js puts them on the map, one group per province. Pure: no DOM.

import { insideTest, labelPoint } from "./geometry.js";

/** Drawings by terrain, around (0, 0) in map units: what is filled light, green or dark, and the ink lines.
 *  gap: room for each, sparse so the map stays calm and quick; reach: half their size. An unknown terrain has none. */
const GLYPHS = {
  mountains: { gap: 17, reach: 4.4, light: "M-4.3 2C-2.5 0-1.500-2.200-.3-3.800C.8-2.200 2.200-.2 4.300 2Z", shade: "M-.3-3.800C.8-2.200 2.200-.2 4.300 2H1.500C1.300.2.5-1.500-.3-3.800Z", ink: "M-4.300 2C-2.500 0-1.500-2.200-.3-3.800C.8-2.200 2.200-.2 4.300 2M1-1.200l.7 1.700M1.800-.2l.9 1.700M-1.700.3l-.9 1.400" },
  hills: { gap: 19, reach: 3.5, light: "", shade: "", ink: "M-3.300 1.300C-2.300-1.300.2-1.500 1.300 1.300M.5-.3C1.500-1.500 3-.8 3.500 1.300M-2 1.200l.5-.9M-.9 1.200l.4-1" },
  forest: { gap: 12, reach: 2.4, leaf: "M0-2.300C1.500-2 2-.5 1.500.5C.8 1.500-1 1.500-1.500.5C-2-.8-1.300-2 0-2.300Z", ink: "M0 2.300V1.200M0-2.300C1.500-2 2-.5 1.500.5C.8 1.500-1 1.500-1.500.5C-2-.8-1.300-2 0-2.300M.4-1.600C1.300-1.100 1.300-.1.9.5" },
  /** Sheaves on the fields, only in autumn (seasonLook.js, D-256). */
  plains: { gap: 27, reach: 3, sheaf: "M-2.600 1.600C-1.700.5-1.700-.4-2.900-1.900H-.3C-1.500-.4-1.500.5-.6 1.600ZM1 2.300C1.900 1.200 1.900.3.7-1.200H3.300C2.100.3 2.100 1.200 3 2.300Z", cord: "M-2.100.1H-1.100M1.500.8H2.500" },
  marsh: { gap: 16, reach: 2.6, ink: "M-2.500 1h5M-1.300 1.900h3.200M0 .8V-1.800M0 .8C-.2-.4-.8-1-1.400-1.400M0 .8C.2-.4.8-1 1.400-1.400" },
  steppe: { gap: 20, reach: 2, ink: "M0 1V-1.200M0 1C-.2 0-.7-.5-1.300-.8M0 1C.2 0 .7-.5 1.300-.8" },
};
/** How each layer is painted, from the bottom up. */
const PAINT = {
  light: 'fill="#f7ebcb" fill-opacity="0.82"',
  leaf: 'fill="#6f7c49" fill-opacity="0.85"',
  sheaf: 'fill="#e2a72e" stroke="#6b4512" stroke-width="0.3"',
  cord: 'fill="none" stroke="#6b4512" stroke-width="0.4"',
  shade: 'fill="#5b3f22" fill-opacity="0.5"',
  ink: 'fill="none" stroke="currentColor" stroke-opacity="0.8" stroke-width="0.3"',
};
export const LAYERS = Object.keys(PAINT);
/** Kept free around a town and around a province's name (map units). */
const TOWN = { x: 7, y: 6 }, NAME = { x: 9, y: 4.5 };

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

/** Places for a province's drawings, from north to south: one try in every square of a grid, a little off
 *  its middle, so they stand loosely and are quick to work out. @returns {[number, number][]} */
export function glyphPlaces(province, proj, { gap, reach }, name = labelPoint(province), wet = () => false) {
  const rings = province.polygon.map((r) => r.map(([lon, lat]) => proj.toXY(lon, lat))), inside = insideTest(rings);
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  const [x1, y1] = [Math.max(...xs), Math.max(...ys)], high = gap / 1.35; // rows closer than columns: drawings are wider than high
  const [tx, ty] = proj.toXY(province.lon, province.lat), [nx, ny] = proj.toXY(name[0], name[1]);
  const next = numbers(province.id), out = [];
  const free = (x, y) => !wet(x, y) && (Math.abs(x - tx) > TOWN.x || Math.abs(y - ty) > TOWN.y)
    && (Math.abs(x - nx) > NAME.x || Math.abs(y - ny) > NAME.y)
    && [[0, 0], [-reach, reach * 0.5], [reach, reach * 0.5], [0, -reach]].every(([dx, dy]) => inside(x + dx, y + dy));
  let odd = false;
  for (let y0 = Math.min(...ys); y0 < y1; y0 += high) {
    odd = !odd;
    for (let x0 = Math.min(...xs) - (odd ? gap / 2 : 0); x0 < x1; x0 += gap) {
      const x = x0 + (0.2 + next() * 0.6) * gap, y = y0 + (0.2 + next() * 0.6) * high;
      if (free(x, y)) out.push([x, y]);
    }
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
  const lakes = (model.mapData.waters?.lakes ?? []).map((l) => l.ring.map(([lon, lat]) => model.proj.toXY(lon, lat)));
  const banks = (model.mapData.waters?.rivers ?? []).flatMap((r) => r.lines.flatMap((line) => line.map(([lon, lat]) => model.proj.toXY(lon, lat))));
  const inLake = insideTest(lakes);
  /** On or at the edge of a lake, or by a river (D-254). */
  const wet = (x, y) => [[0, 0], [-5, 0], [5, 0], [0, -4], [0, 3]].some(([dx, dy]) => inLake(x + dx, y + dy)) || banks.some(([u, v]) => Math.abs(u - x) < 4 && Math.abs(v - y) < 4);
  return (id) => {
    if (known.has(id)) return known.get(id);
    const p = provinces.get(id), glyph = p && GLYPHS[p.terrain];
    const places = glyph ? glyphPlaces(p, model.proj, glyph, model.labels[id].at, wet) : [];
    const marks = glyph ? Object.fromEntries(LAYERS.map((l) => [l, glyph[l] ? places.map(([x, y]) => moved(glyph[l], x, y)).join("") : ""])) : null;
    known.set(id, marks);
    return marks;
  };
}

/** Markup of a province's drawings. @param {Record<string, string>} d  path data by layer */
export const markPaths = (d) => LAYERS.filter((l) => d[l]).map((l) => `<path class="terrain-${l}" ${PAINT[l]} d="${d[l]}"/>`).join("");
