// The land of a province as icons (D-227): terrain, features, main resource, climate and culture, always in this
// order. Each has its name for screen readers and a tooltip that says what it does (tips.js, "land:…").

import { esc, label } from "../html.js";
import { icon, resourceIconName } from "./icons.js";

/** Drawing for each climate; terrains and features have one of their own name. */
const CLIMATE = { northern: "snow", continental: "seasons", mediterranean: "sun" };

/** @param {{capital: boolean, stronghold: boolean, terrain: string, features: string[], resource: string, climate: string, culture: string}} p */
export const landFacts = (p) => [
  p.capital && { key: "capital", glyph: "crown", name: "Capital" },
  p.stronghold && { key: "stronghold", glyph: "shield", name: "Stronghold" },
  { key: `terrain:${p.terrain}`, glyph: p.terrain, name: label(p.terrain) },
  ...p.features.map((f) => ({ key: `feature:${f}`, glyph: f, name: label(f) })),
  { key: `resource:${p.resource}`, glyph: resourceIconName(p.resource), name: `Main resource: ${label(p.resource).toLowerCase()}` },
  { key: `climate:${p.climate}`, glyph: CLIMATE[p.climate] ?? "seasons", name: `${label(p.climate)} climate` },
  { key: `culture:${p.culture}`, glyph: "people", name: `${label(p.culture)} culture` },
].filter(Boolean);

/** The row of icons in a province's window. */
export const landIconsHtml = (p) => `<ul class="plain land-icons" aria-label="The land">${landFacts(p).map((f) =>
  `<li data-tip="land:${esc(f.key)}">${icon(f.glyph)}<span class="sr-only">${esc(f.name)}</span></li>`).join("")}</ul>`;
