// Save migrations (CLAUDE.md rule 11). Every change to the state shape bumps SCHEMA_VERSION in
// engine/state.js and adds one step here: MIGRATIONS[n] turns a version-n state into version n+1.
// Loading a save runs migrate() before the engine sees the state.

import { SCHEMA_VERSION } from "../../engine/index.js";
import { v1ToV2 } from "./v1_to_v2.js";
import { v2ToV3 } from "./v2_to_v3.js";
import { v3ToV4 } from "./v3_to_v4.js";
import { v4ToV5 } from "./v4_to_v5.js";
import { v5ToV6 } from "./v5_to_v6.js";
import { v6ToV7 } from "./v6_to_v7.js";
import { v7ToV8 } from "./v7_to_v8.js";
import { v8ToV9 } from "./v8_to_v9.js";
import { v9ToV10 } from "./v9_to_v10.js";
import { v10ToV11 } from "./v10_to_v11.js";
import { v11ToV12 } from "./v11_to_v12.js";
import { v12ToV13 } from "./v12_to_v13.js";
import { v13ToV14 } from "./v13_to_v14.js";
import { v14ToV15 } from "./v14_to_v15.js";
import { v15ToV16 } from "./v15_to_v16.js";
import { v16ToV17 } from "./v16_to_v17.js";
import { v17ToV18 } from "./v17_to_v18.js";
import { v18ToV19 } from "./v18_to_v19.js";
import { v19ToV20 } from "./v19_to_v20.js";
import { v20ToV21 } from "./v20_to_v21.js";
import { v21ToV22 } from "./v21_to_v22.js";
import { v22ToV23 } from "./v22_to_v23.js";
import { v23ToV24 } from "./v23_to_v24.js";
import { v24ToV25 } from "./v24_to_v25.js";
import { v25ToV26 } from "./v25_to_v26.js";
import { v26ToV27 } from "./v26_to_v27.js";
import { v27ToV28 } from "./v27_to_v28.js";
import { v28ToV29 } from "./v28_to_v29.js";
import { v29ToV30 } from "./v29_to_v30.js";
import { v30ToV31 } from "./v30_to_v31.js";
import { v31ToV32 } from "./v31_to_v32.js";
import { v32ToV33 } from "./v32_to_v33.js";
import { v33ToV34 } from "./v33_to_v34.js";
import { v34ToV35 } from "./v34_to_v35.js";
import { v35ToV36 } from "./v35_to_v36.js";
import { v36ToV37 } from "./v36_to_v37.js";

/** @type {Record<number, (state: any) => any>} */
export const MIGRATIONS = {
  1: v1ToV2,
  2: v2ToV3,
  3: v3ToV4,
  4: v4ToV5,
  5: v5ToV6,
  6: v6ToV7,
  7: v7ToV8,
  8: v8ToV9,
  9: v9ToV10,
  10: v10ToV11,
  11: v11ToV12,
  12: v12ToV13,
  13: v13ToV14,
  14: v14ToV15,
  15: v15ToV16,
  16: v16ToV17,
  17: v17ToV18,
  18: v18ToV19,
  19: v19ToV20,
  20: v20ToV21,
  21: v21ToV22,
  22: v22ToV23,
  23: v23ToV24,
  24: v24ToV25,
  25: v25ToV26,
  26: v26ToV27,
  27: v27ToV28,
  28: v28ToV29,
  29: v29ToV30,
  30: v30ToV31,
  31: v31ToV32,
  32: v32ToV33,
  33: v33ToV34,
  34: v34ToV35,
  35: v35ToV36,
  36: v36ToV37,
};

/**
 * Bring a saved state up to the current SCHEMA_VERSION. The input is not changed.
 * @param {any} state
 * @returns {import("../../engine/state.js").GameState}
 */
export function migrate(state) {
  const from = state?.schemaVersion;
  if (!Number.isInteger(from) || from < 1) throw new Error(`migrate: state has no valid schemaVersion (${from})`);
  if (from > SCHEMA_VERSION) throw new Error(`migrate: save version ${from} is newer than this game (${SCHEMA_VERSION})`);
  let s = structuredClone(state);
  while (s.schemaVersion < SCHEMA_VERSION) {
    const step = MIGRATIONS[s.schemaVersion];
    if (!step) throw new Error(`migrate: no migration from version ${s.schemaVersion}`);
    s = step(s);
  }
  return s;
}
