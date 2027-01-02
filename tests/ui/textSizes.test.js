// Text in the windows comes in the sizes of ui/theme.css only (second code review, 2026-12-31).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** Drawings with a scale of their own: the ranking's chart and the "i" in its circle. */
const DRAWN = /\.chart-grid text|\.info-mark/;

test("no style sheet has a text size of its own", () => {
  for (const file of ["styles.css", "manuscript.css", "theme.css"]) {
    const css = readFileSync(new URL(`../../ui/${file}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const own = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, rule, body]) => !DRAWN.test(rule) && /(?:^|[\s;])font(?:-size)?:[^;]*?\d(?:rem|px)/.test(body));
    assert.deepEqual(own.map(([, rule]) => rule.trim()), [], `${file}: use --size-2xs to --size-2xl`);
  }
});
