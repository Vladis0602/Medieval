/** Viewport width (CSS px) at or above which the PC layout is used. */
export const PC_MIN_WIDTH = 900;
/** Up to this height (CSS px) a phone held sideways opens its windows at the side. */
export const SIDE_MAX_HEIGHT = 500;

/**
 * Pick the UI layout from viewport width and input type (never the user agent).
 * Width decides the layout, so a phone in "desktop mode" gets the PC layout.
 * The input type is reported separately: it decides hover vs tap, not layout.
 * @param {{width: number, height?: number, finePointer: boolean}} env
 * A phone held sideways has no height for bottom sheets: its windows open at the side.
 * @returns {{layout: "pc" | "mobile", input: "mouse" | "touch", sheets: "side" | "bottom"}}
 */
export function pickLayout({ width, height = Infinity, finePointer }) {
  return {
    layout: width >= PC_MIN_WIDTH ? "pc" : "mobile",
    input: finePointer ? "mouse" : "touch",
    sheets: width < PC_MIN_WIDTH && height <= SIDE_MAX_HEIGHT && width > height ? "side" : "bottom",
  };
}
