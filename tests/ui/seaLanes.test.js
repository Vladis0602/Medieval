// The sea on the map (D-185): lanes, names and the ways of the player's own trade.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { coastLinks, roadAt } from "../../ui/map/roads.js";
import { blockadeMarkers, seaChart, voyageLine, voyageRest } from "../../ui/map/fleets.js";
import { portMarks, portMarksSvg } from "../../ui/map/ports.js";
import { clearSpot, seaMarks, seaNameMarks, shoreLine, tradeWayMarks, tradeWays } from "../../ui/map/seaLanes.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { FIXTURE_MAPS } from "../helpers.js";

const { map } = await loadMapFiles("europe", "1200");
const model = createMapModel(map);
const count = (d) => (d.match(/M/g) ?? []).length;

test("the map shows every sea by name, and draws nothing for a map without seas", async () => {
  const html = seaNameMarks(model, 1);
  for (const z of map.seas.zones) assert.ok(html.replace(/<\/tspan><tspan[^>]*>/g, " ").includes(`>${z.name}</tspan></text>`), z.name);
  const tiny = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
  for (const f of [seaMarks, seaNameMarks]) assert.equal(f(createMapModel(tiny.map), 1), "");
});

test("own contracts are drawn from seat to seat and along the lanes, each stretch once", () => {
  const route = { path: ["prov_padua", "prov_venice", "prov_zara"], sea: [["prov_venice", "prov_zara"]], lanes: [["sea_upper_adriatic", "sea_lower_adriatic"]] };
  const trade = (x = {}) => ({ from: "venice", to: "hungary", suspended: null, route, ...x });
  const seats = map.provinces.map((p) => p.id);
  route.path[0] = seats.find((id) => map.provinces.find((p) => p.id === "prov_venice").neighbors.some((n) => n.id === id));
  const d = tradeWays(model, { trades: { a: trade() } }, "venice");
  assert.equal(count(d), 4, "one road, into the sea, the lane, out of the sea");
  assert.equal(tradeWays(model, { trades: { a: trade(), b: trade({ from: "hungary", to: "venice" }) } }, "venice"), d);
  for (const none of [trade({ suspended: 5, route: null }), trade({ from: "france" }), trade({ route: { ...route, lanes: null } })]) assert.equal(tradeWays(model, { trades: { a: none } }, "venice"), "");
  assert.equal(tradeWayMarks(""), "");
  assert.ok(tradeWayMarks(d).includes(d));
});

test("a contract can go along every road of every map, in both directions", async () => {
  for (const id of ["europe", "europe_full"]) {
    const files = await loadMapFiles(id, "1200");
    const m = createMapModel(files.map);
    for (const p of files.map.provinces) for (const n of p.neighbors) {
      const route = { path: [p.id, n.id], sea: [], lanes: [] };
      assert.equal(count(tradeWays(m, { trades: { a: { from: "x", to: "y", suspended: null, route } } }, "x")), 1, `${p.id} → ${n.id}`);
    }
  }
});

test("the lane that leaves the map is drawn in its pieces", () => {
  const route = { path: ["prov_flanders", "prov_venice"], sea: [["prov_flanders", "prov_venice"]], lanes: [["sea_channel", "sea_ionian_sea", "sea_lower_adriatic", "sea_upper_adriatic"]] };
  assert.equal(count(tradeWays(model, { trades: { a: { from: "france", to: "venice", suspended: null, route } } }, "france")), 6);
});

test("every coast of every map has a port icon on its shore, and a line from there to its sea (D-220)", async () => {
  for (const id of ["europe", "europe_full"]) {
    const files = await loadMapFiles(id, "1200");
    const m = createMapModel(files.map), chart = seaChart(m), { seas, provinces } = files.map;
    const pairs = seas.zones.flatMap((z) => z.coasts.map((pid) => `${pid}|${z.id}`));
    assert.deepEqual(Object.keys(seas.shores).sort(), pairs.sort());
    const view = { provinces: Object.fromEntries(provinces.map((p) => [p.id, { buildings: {} }])) };
    const marks = portMarks(chart, view, () => false), spots = new Set(pairs.map((k) => `${k.split("|")[0]} ${seas.shores[k].at}`));
    assert.equal(marks.length, spots.size, "one icon for a port, however many seas it serves (D-253)");
    assert.deepEqual(coastLinks(files.map).map((l) => `${l.a}|${l.b}`).sort(), marks.map((x) => x.id).sort());
    if (id === "europe_full") assert.equal(marks.filter((x) => x.province === "prov_finland").length, 1);
    assert.equal(count(seaMarks(m, 1).match(/class="shore-ways" d="([^"]*)"/)[1]), pairs.length);
    for (const key of pairs) {
      const [pid, zone] = key.split("|");
      const way = chart.way(pid, zone);
      const icon = chart.shore(pid, zone), land = chart.land(pid, zone), sail = chart.sail(pid, zone);
      assert.deepEqual([land[0], land.at(-1), sail[0], sail.at(-1)], [chart.at(pid), icon, icon, chart.zones[zone]], "a road to the icon, then the sea (D-221)");
      assert.deepEqual(way, [...land, ...sail.slice(1)]);
      const half = m.ways.at(pid, zone, 0.5), before = m.ways.at(pid, zone, 0.4);
      assert.ok(Math.hypot(half[0] - icon[0], half[1] - icon[1]) < 1e-6, "the first half of the coast road is land");
      assert.ok(Math.hypot(before[0] - icon[0], before[1] - icon[1]) > 0.3);
      assert.deepEqual(chart.way(zone, pid), [...way].reverse());
      assert.equal(shoreLine(files.map, pid, zone).length, way.length);
    }
  }
});

test("an army walks to its ships while it boards, sails from the shore, and walks up to the town when it has landed (D-221)", () => {
  const chart = seaChart(model), pid = "prov_venice", zone = chart.zoneOf.prov_venice[0], H = 3_600_000;
  const icon = chart.shore(pid, zone), near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;
  const out = { at: pid, path: [], dest: null, leg: { from: pid, to: zone, startedAt: 0, arriveAt: 10 * H } };
  assert.ok(near(voyageRest(chart, out, 0)[0], icon));
  const home = { at: zone, path: [], dest: pid, leg: { from: zone, to: pid, startedAt: 0, arriveAt: 10 * H } };
  assert.ok(near(voyageRest(chart, home, 0, 4 * H)[0], chart.zones[zone]));
  assert.ok(near(voyageRest(chart, home, 6 * H, 4 * H)[0], icon), "ashore when the landing begins");
  assert.ok(near(voyageRest(chart, home, 10 * H, 4 * H)[0], chart.at(pid)));
  assert.ok(near(voyageRest(chart, home, 10 * H, 0)[0], icon), "somebody holds the shore: no further");
  const line = voyageLine(chart, home, 6 * H, { line: [pid], back: true }, 4 * H);
  assert.ok(near(line[0], icon) && near(line.at(-1), chart.at(pid)));
  // Shift and a click near a coast road aims at it, but never beyond the shore.
  const [x, y] = model.ways.at(pid, zone, 0.3), links = coastLinks(map), px = (u, v) => [u * 50, v * 50];
  const hit = roadAt(links, model.ways, px, x * 50, y * 50, 4);
  assert.deepEqual([hit.a, hit.b], [pid, zone]);
  assert.ok(Math.abs(hit.f - 0.3) < 0.01);
  const [sx, sy] = model.ways.at(pid, zone, 0.8);
  assert.equal(roadAt(links, model.ways, px, sx * 50, sy * 50, 4), null);
});

test("every coast road can be aimed at, short ones too: half way and at a fort's place (D-241)", () => {
  const links = coastLinks(map), px = (u, v) => [u * 50, v * 50];
  for (const l of links) for (const f of [0.25, 0.4]) {
    const [x, y] = model.ways.at(l.a, l.b, f);
    assert.ok(roadAt([l], model.ways, px, x * 50, y * 50, 4), `${l.a} ${l.b} ${f}`);
  }
});

test("an icon is dark with a Port, also one only known from the sea, and only those in view are drawn", () => {
  const chart = seaChart(model);
  const view = { portsSeen: ["prov_zara"], provinces: Object.fromEntries(map.provinces.map((p) => [p.id, { buildings: p.id === "prov_venice" ? { port: 1 } : null }])) };
  const marks = portMarks(chart, view, (p) => p.buildings.port > 0);
  assert.deepEqual([...new Set(marks.filter((m) => m.port).map((m) => m.province))].sort(), ["prov_venice", "prov_zara"]);
  const all = [0, 0, model.proj.width, model.proj.height];
  const venice = marks.find((m) => m.province === "prov_venice");
  assert.equal((portMarksSvg(marks, 1, all).match(/is-port/g) ?? []).length, marks.filter((m) => m.port).length);
  assert.equal((portMarksSvg(marks, 2, [venice.x - 1, venice.y - 1, 2, 2]).match(/port-mark/g) ?? []).length, marks.filter((m) => Math.abs(m.x - venice.x) < 5 && Math.abs(m.y - venice.y) < 5).length);
  assert.deepEqual(portMarks(null, view, () => false), []);
});

test("a blockade is marked on the port icon", () => {
  const chart = seaChart(model), zone = chart.zoneOf.prov_venice[0];
  const [m] = blockadeMarkers(chart, { blockades: { prov_venice: { zones: [zone] } } });
  assert.deepEqual([m.x, m.y, m.dx, m.dy], [...chart.shore("prov_venice", zone), 0, 0]);
});

test("the name of a sea goes to its first place without a port icon on it (D-226)", () => {
  const boxAt = (top) => [0, top * 10, 50, top * 10 + 10];
  const icon = (y) => ({ x: 25, y });
  assert.equal(clearSpot([0, 2, 4], boxAt, [], 3), 0);
  assert.equal(clearSpot([0, 2, 4], boxAt, [icon(5)], 3), 2);
  assert.equal(clearSpot([0, 2, 4], boxAt, [icon(5), icon(25), icon(26), icon(45)], 3), 0, "nowhere free: where the fewest are, the best place first");
  assert.equal(clearSpot([0, 2], boxAt, [{ x: 54, y: 5 }], 3), 0, "an icon beside the name is no trouble");
});
