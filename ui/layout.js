/** Viewport width (CSS px) at or above which the PC layout is used. */
export const PC_MIN_WIDTH = 900;

/**
 * Pick the UI layout from viewport width and input type (never the user agent).
 * Width decides the layout, so a phone in "desktop mode" gets the PC layout.
 * The input type is reported separately: it decides hover vs tap, not layout.
 * @param {{width: number, finePointer: boolean}} env
 * @returns {{layout: "pc" | "mobile", input: "mouse" | "touch"}}
 */
export function pickLayout({ width, finePointer }) {
  return {
    layout: width >= PC_MIN_WIDTH ? "pc" : "mobile",
    input: finePointer ? "mouse" : "touch",
  };
}
