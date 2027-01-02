// The real clock a single-player match runs on (D-318). When the computer sleeps, or the browser holds the
// page up, the real clock may jump by hours; the match must not play them all at once. Time away counts
// as one short step.

/** The longest step between two looks at the clock, in real ms. The screen looks many times a second. */
export const LONGEST_STEP_MS = 5000;

/** @param {() => number} [now]  the real clock in ms @returns {() => number} */
export function wakefulClock(now = () => globalThis.performance.now()) {
  let last = now();
  let time = 0;
  return () => {
    const t = now();
    time += Math.min(LONGEST_STEP_MS, Math.max(0, t - last));
    last = t;
    return time;
  };
}
