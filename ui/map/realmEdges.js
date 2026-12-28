// The strong colour a realm has along its borders, like a wash of paint that dries at the edge (D-245): a band
// on the inner side of every realm border and coast, fixed to the land. Pure: no DOM.

import { hexColor } from "../html.js";
import { insideTest, ringArea } from "./geometry.js";

/** Widths of the bands in map units, one over the other. */
export const BANDS = [5, 2.2];

/** For every edge of a province's shape: which way is in. Key "x,y|x,y" in the direction of the ring. */
function inwardEdges(polygon) {
  const sides = new Map();
  for (const ring of polygon) {
    // A ring within the others is the shore of a lagoon: the land lies outside it (D-264).
    const hole = polygon.length > 1 && insideTest(polygon.filter((r) => r !== ring))((ring[0][0] + ring[1][0]) / 2, (ring[0][1] + ring[1][1]) / 2);
    const turn = ringArea(ring) > 0 !== hole ? 1 : -1; // the land lies left of a ring that turns that way
    ring.forEach((q, i) => {
      const r = ring[(i + 1) % ring.length];
      sides.set(`${q}|${r}`, turn);
      sides.set(`${r}|${q}`, -turn);
    });
  }
  return sides;
}

/** The band along a line on one side of it, as path data. side 1: left of its direction as seen on a map with north up.
 *  Where the land is narrow the band is too, so that its colour stays off the sea. @param {(x: number, y: number) => boolean} inside */
function band(points, side, width, inside) {
  const n = points.length, closed = points[0][0] === points[n - 1][0] && points[0][1] === points[n - 1][1];
  const normal = (i) => {
    const [ax, ay] = points[i], [bx, by] = points[i + 1], l = Math.hypot(bx - ax, by - ay) || 1;
    return [((by - ay) / l) * side, (-(bx - ax) / l) * side]; // y grows downwards
  };
  const inner = points.map((p, i) => {
    const a = i > 0 ? normal(i - 1) : closed ? normal(n - 2) : normal(0);
    const b = i < n - 1 ? normal(i) : closed ? normal(0) : a;
    const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y);
    const stretch = Math.min(1.4, 2 / l); // wider round a corner, so the band keeps its width
    const [dx, dy] = l < 0.5 ? b : [(x / l) * stretch, (y / l) * stretch];
    const w = [1, 0.5, 0.25].map((k) => k * width).find((k) => inside(p[0] + dx * k * 1.3, p[1] + dy * k * 1.3)) ?? 0;
    return [p[0] + dx * w, p[1] + dy * w];
  });
  return `M${[...points, ...inner.reverse()].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
}

/**
 * The bands of a map. of(ownerOf, seen) gives them for the owners of now.
 * @param {ReturnType<typeof import("./mapSvg.js").createMapModel>} model
 */
export function createRealmEdges(model) {
  const strips = [];
  const shapes = new Map(model.provinces.map((p) => [p.id, p.polygon])), tests = new Map(), sides = new Map();
  const insideOf = (id) => tests.get(id) ?? tests.set(id, insideTest(shapes.get(id).map((r) => r.map(([lon, lat]) => model.proj.toXY(lon, lat))))).get(id);
  const sidesOf = (id) => sides.get(id) ?? sides.set(id, inwardEdges(shapes.get(id))).get(id);
  for (const { a, b, lines } of model.borders) {
    for (const id of b === null || b.startsWith("offmap:") ? [a] : [a, b]) {
      const draw = () => BANDS.map((width) => lines.map((line) => {
        const side = sidesOf(id).get(`${line[0]}|${line[1]}`);
        return side ? band(line.map(([lon, lat]) => model.proj.toXY(lon, lat)), side, width, insideOf(id)) : "";
      }).join(""));
      strips.push({ id, other: id === a ? b : a, draw, d: /** @type {string[]|null} */ (null) }); // drawn when first in view
    }
  }
  return {
    /** Works out the bands of a province before they are needed. @param {string} id */
    prepare(id) { for (const strip of strips) if (strip.id === id) strip.d ??= strip.draw(); },
    /**
     * Path data by realm, for the provinces in `seen`; lands of the independents have no band.
     * @param {(id: string) => string|undefined} ownerOf
     * @param {(id: string) => boolean} seen
     * @returns {Map<string, string[]>}
     */
    of(ownerOf, seen) {
      const out = new Map();
      for (const strip of strips) {
        const { id, other } = strip;
        const owner = ownerOf(id);
        if (!owner || !seen(id) || (other !== null && ownerOf(other) === owner)) continue;
        const all = out.get(owner) ?? out.set(owner, BANDS.map(() => "")).get(owner);
        strip.d ??= strip.draw();
        strip.d.forEach((x, i) => { all[i] += x; });
      }
      return out;
    },
  };
}

/** Markup of the bands. */
export function edgeMarks(bands, world) {
  return [...bands].filter(([realm]) => world.realms[realm]?.color && !world.realms[realm].minor)
    .map(([realm, ds]) => ds.map((d) => `<path d="${d}" fill="${hexColor(world.realms[realm].color, "#000000")}" fill-opacity="0.5"/>`).join("")).join("");
}
