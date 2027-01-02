// The manuscript look of the land (D-245): mountains and trees, and the colour along the borders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { buildWorld } from "../../engine/index.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { insideTest, pointInRings } from "../../ui/map/geometry.js";
import { glyphPlaces, landMarks } from "../../ui/map/landMarks.js";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { createRealmEdges, edgeMarks } from "../../ui/map/realmEdges.js";
import { rules, FIXTURE_MAPS } from "../helpers.js";

const tiny = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
const world = buildWorld(rules, tiny.map, tiny.scenario);
const model = createMapModel(tiny.map);
const eu = createMapModel((await loadMapFiles("europe_full", "1200")).map);
const points = (d) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
const inside = (m, id, [x, y]) => pointInRings(m.provinces.find((p) => p.id === id).polygon, ...m.proj.toLonLat(x, y));

test("each terrain has its drawings, always in the same places; plains only their sheaves, shown in autumn", () => {
  const marks = landMarks(eu);
  const again = landMarks(eu);
  for (const p of eu.provinces) {
    const kinds = Object.entries(marks(p.id) ?? {}).filter(([, d]) => d).map(([k]) => k);
    assert.ok(marks(p.id), p.id);
    if (kinds.length) assert.equal(kinds.every((k) => k === "sheaf" || k === "cord"), p.terrain === "plains", p.id); // the smallest have no room for any
    assert.deepEqual(again(p.id), marks(p.id));
  }
  assert.match(marks("prov_serbia").shade, /^M/);
  assert.equal(marks("prov_serbia").leaf, "");
  for (const d of marks("prov_serbia").ink.match(/[^-\d.\sMCHVLZl]/g) ?? []) assert.fail(`odd path: ${d}`);
});

test("drawings stand inside their province and leave the town free", () => {
  for (const p of eu.provinces.filter((x) => x.terrain === "mountains")) {
    const [tx, ty] = eu.proj.toXY(p.lon, p.lat);
    for (const at of glyphPlaces(p, eu.proj, { gap: 17, reach: 4.4 })) {
      assert.ok(inside(eu, p.id, at), p.id);
      assert.ok(Math.abs(at[0] - tx) > 7 || Math.abs(at[1] - ty) > 6, `${p.id}: on the town`);
    }
  }
});

test("the colour along the borders lies inside its own realm, on realm borders and coasts only", () => {
  const owners = Object.fromEntries(Object.entries(tiny.scenario.provinces).map(([id, p]) => [id, p.owner]));
  const edges = createRealmEdges(model);
  const all = edges.of((id) => owners[id], () => true);
  assert.ok(all.has("west") && all.has("east"));
  for (const realm of ["west", "east"]) {
    const own = Object.keys(owners).filter((id) => owners[id] === realm);
    const ends = all.get(realm).flatMap(points);
    const strangers = ends.filter((q) => Object.keys(owners).some((id) => owners[id] !== realm && inside(model, id, q)) && !own.some((id) => inside(model, id, q)));
    assert.ok(strangers.length < ends.length * 0.35, `${realm}: ${strangers.length} of ${ends.length} points`); // points on the border itself count for either side
  }
  const one = edges.of(() => "west", () => true).get("west");
  assert.ok(one[0].length < all.get("west")[0].length + all.get("east")[0].length, "no band between two provinces of one realm");
  assert.equal(edges.of((id) => owners[id], () => false).size, 0, "nothing out of view");
  assert.doesNotMatch(edgeMarks(all, world), /minor|undefined|NaN/);
});

test("the quick inside test agrees with the plain one", () => {
  for (const p of eu.provinces.slice(0, 40)) {
    const inside = insideTest(p.polygon), xs = p.polygon.flat().map((q) => q[0]), ys = p.polygon.flat().map((q) => q[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let i = -1; i <= 12; i++) for (let j = -1; j <= 12; j++) {
      const x = x0 + (x1 - x0) * i / 11.3, y = y0 + (y1 - y0) * j / 11.7;
      assert.equal(inside(x, y), pointInRings(p.polygon, x, y), `${p.id} ${x} ${y}`);
    }
  }
});

test("both maps have their land picture", () => {
  for (const id of ["europe", "europe_full"]) assert.ok(existsSync(`ui/assets/maps/${id}/land.webp`), id);
});

test("the colour along a lagoon lies on the land around it, not on its water (D-264)", () => {
  const square = (x, y, r, turn) => { const q = [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]]; return turn ? q.reverse() : q; };
  for (const [outer, inner] of [[false, false], [false, true], [true, false], [true, true]]) {
    const land = square(10, 50, 2, outer), lagoon = square(10, 50, 0.8, inner);
    const m = createMapModel({ id: "x", provinces: [{ id: "p", name: "P", lat: 51.5, lon: 10, terrain: "plains", features: [], neighbors: [], polygon: [land, lagoon] }] });
    const water = lagoon.map(([lon, lat]) => m.proj.toXY(lon, lat)), xs = water.map((q) => q[0]), ys = water.map((q) => q[1]);
    const deep = ([x, y]) => x > Math.min(...xs) + 0.2 && x < Math.max(...xs) - 0.2 && y > Math.min(...ys) + 0.2 && y < Math.max(...ys) - 0.2;
    const band = createRealmEdges(m).of(() => "r", () => true).get("r").flatMap(points);
    assert.ok(band.length > 16 && !band.some(deep), `${outer} ${inner}`);
  }
});
