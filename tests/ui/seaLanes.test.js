// The sea on the map (D-185): lanes, names and the ways of the player's own trade.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapModel } from "../../ui/map/mapSvg.js";
import { seaMarks, tradeWayMarks, tradeWays } from "../../ui/map/seaLanes.js";
import { loadMapFiles } from "../../host/loadGame.js";
import { FIXTURE_MAPS } from "../helpers.js";

const { map } = await loadMapFiles("europe", "1200");
const model = createMapModel(map);
const count = (d) => (d.match(/M/g) ?? []).length;

test("the map shows every sea by name, and draws nothing for a map without seas", async () => {
  const html = seaMarks(model, 1);
  for (const z of map.seas.zones) assert.ok(html.replace(/<\/tspan><tspan[^>]*>/g, " ").includes(`>${z.name}</tspan></text>`), z.name);
  const tiny = await loadMapFiles("tiny", "duel", FIXTURE_MAPS);
  assert.equal(seaMarks(createMapModel(tiny.map), 1), "");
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
