// A click on a road means that point, one beside it or at a town the province (D-249).
import { test } from "node:test";
import assert from "node:assert/strict";
import { roadAt } from "../../ui/map/roads.js";

const LINE = [[0, 0], [100, 0]];
const ways = { line: () => LINE, share: (_a, _b, f) => f };
const links = [{ a: "prov_a", b: "prov_b", link: "land" }];
const PLAIN = { minLine: 56, offTown: 24 };
const at = (x, y, zoom = 1, plain = PLAIN) => roadAt(links, ways, (px, py) => [px * zoom, py * zoom], x, y, 9, plain);

test("a point anywhere along the road can be picked", () => {
  for (const x of [30, 42, 55, 70]) assert.equal(at(x, 4).f, x / 100);
});

test("beside the road, or at a town, the click is for the province", () => {
  assert.equal(at(50, 12), null);
  assert.equal(at(20, 0), null);
  assert.equal(at(80, 0), null);
});

test("zoomed far out roads are too short to be meant, but with Shift they can still be picked", () => {
  assert.equal(at(25, 0, 0.5), null);
  assert.equal(at(25, 0, 0.5, {}).f, 0.5);
});
