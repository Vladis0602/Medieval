// The forks of tools/untangle.py (D-237): two roads of one town that cross come to share a stretch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const PY = process.platform === "win32" ? "py" : "python3";
const CODE = `
import sys, json
sys.path.insert(0, "tools")
from untangle import crossings, follow
m = {"provinces": [{"id": "a", "lon": 0, "lat": 0}, {"id": "b", "lon": 4, "lat": 1}, {"id": "c", "lon": 4, "lat": -1}],
     "ways": {"a|b": {"via": [[1, -1]]}, "a|c": {"via": [[1, 1]]}}}
m["ways"]["a|b"]["via"] = [[1, -1], [2, 1]]
m["ways"]["a|c"]["via"] = [[1, 1], [2, -1]]
before = crossings(m); done = follow(m, "a|b", "a|c")
print(json.dumps([before, done, crossings(m), m["ways"]]))
`;

test("two roads that cross share the way to that place and fork there", () => {
  const r = spawnSync(PY, ["-c", CODE], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const [before, done, after, ways] = JSON.parse(r.stdout);
  assert.deepEqual(before, [["a|b", "a|c"]]);
  assert.equal(done, true);
  assert.deepEqual(after, []);
  assert.deepEqual(ways["a|b"].via.slice(0, 2), ways["a|c"].via.slice(0, 2), "the same way at first");
  assert.notDeepEqual(ways["a|b"].via.at(-1), ways["a|c"].via.at(-1), "then apart");
});
