// The sea on the map (D-185): lanes, names and the ways of the player's own trade.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { blockadeMarkers, seaChart } from "../../ui/map/fleets.js";
import { portMarks, portMarksSvg } from "../../ui/map/ports.js";
import { seaMarks, seaNameMarks, shoreLine, tradeWayMarks, tradeWays } from "../../ui/map/seaLanes.js";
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
    assert.deepEqual(portMarks(chart, view, () => false).map((x) => x.id).sort(), pairs);
    assert.equal(count(seaMarks(m, 1).match(/class="shore-ways" d="([^"]*)"/)[1]), pairs.length);
    for (const key of pairs) {
      const [pid, zone] = key.split("|");
      const way = chart.way(pid, zone);
      assert.deepEqual(way[1], chart.shore(pid, zone), "ships and armies pass the icon");
      assert.deepEqual(chart.way(zone, pid), [...way].reverse());
      assert.equal(shoreLine(files.map, pid, zone).length, way.length);
    }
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
