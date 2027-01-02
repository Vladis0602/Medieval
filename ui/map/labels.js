// Which province names to show at a zoom level, and how big. Names keep a readable size on screen
// whatever the zoom, and a name appears only once it fits inside its province on screen, so small
// provinces get their names as you zoom in and labels never pile up. Pure: no DOM.

/** On-screen font size range (CSS px). */
export const LABEL_PX = Object.freeze({ min: 12, max: 19 });
/** Average glyph width as a share of the font size (Almendra, mixed case). */
const GLYPH_WIDTH = 0.44;
/** Rough width of a name (px) at a font size (px). */
export const textWidth = (name, font) => name.length * GLYPH_WIDTH * font;
/** A name may use this share of its province's width. */
const FIT_SHARE = 0.95;

/**
 * @param {Record<string, {name: string, width: number}>} labels  width = rough province width in map units
 * @param {number} ppu  screen px per map unit (camera.pxPerUnit)
 * @returns {Record<string, {visible: boolean, fontUnits: number}>}  font size in map units (what SVG needs)
 */
export function layoutLabels(labels, ppu) {
  const out = {};
  for (const [id, { name, width }] of Object.entries(labels)) {
    const widthPx = width * ppu;
    const fontPx = Math.min(LABEL_PX.max, Math.max(LABEL_PX.min, widthPx / 7.5));
    const textPx = textWidth(name, fontPx);
    out[id] = { visible: textPx <= widthPx * FIT_SHARE, fontUnits: fontPx / ppu };
  }
  return out;
}
