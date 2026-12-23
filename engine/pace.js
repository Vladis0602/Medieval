// The pace of a match (D-173): how fast armies march and how long building takes, compared with the
// numbers in units.json and buildings.json. Chosen when the game starts, the same for every realm
// and kept in the state. Numbers: time.json `paces`.

/** @param {import("./rules.js").Rules} rules @param {{pace?: string}} state @returns {{name: string, text: string, marchSpeed: number, buildTime: number}} */
export function paceOf(rules, state) {
  const { paces, defaultPace } = rules.data.time;
  return paces[state.pace ?? defaultPace];
}
