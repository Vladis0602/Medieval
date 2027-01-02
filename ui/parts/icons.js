// The game's own icon set (M5.5, D-105): line drawings on a 24 × 24 grid, in the text colour, so
// they look the same on every device (emoji don't). iconSprite() goes on the page once; icon()
// returns markup that points to it. Decorative by default: the text beside it carries the meaning.
// Pass a label when an icon stands alone.

import { workSymbols } from "./workPictures.js";
import { armsIcon, armsSymbols } from "./arms.js";
import { buildingPictureHtml, buildingSymbols } from "./buildingPictures.js";
import { figureSymbols } from "./figures.js";
import { peopleSymbols } from "./people.js";
import { portraitHtml, portraitSymbols } from "./portraits.js";
import { seasonSymbols } from "./seasonPictures.js";

const F = `fill="currentColor" stroke="none"`;

/** Drawings by icon name. */
export const ICONS = Object.freeze({
  // Resources
  terrain: `<path d="M2 20L9 6l4 8 3-5 6 11z"/><path d="M7 10l2 2 2-2"/>`,
  layers: `<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12l9 5 9-5M3 16l9 5 9-5"/>`,
  gold: `<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7M3 11v4c0 1.7 2.7 3 6 3"/><ellipse cx="16" cy="16" rx="5" ry="2.6"/><path d="M11 16v2.5c0 1.4 2.2 2.6 5 2.6s5-1.2 5-2.6V16"/>`,
  grain: `<path d="M12 22V9"/><g ${F}><path d="M12 2c2 2 2 4.500 0 6.500c-2-2-2-4.500 0-6.500zM11 13c-3.500 0-5-1.800-5-5c3.500 0 5 1.800 5 5zM13 13c3.500 0 5-1.800 5-5c-3.500 0-5 1.800-5 5zM11 19c-3.500 0-5-1.800-5-5c3.500 0 5 1.800 5 5zM13 19c3.500 0 5-1.800 5-5c-3.500 0-5 1.800-5 5z"/></g>`,
  timber: `<path d="M5 9l12-5a3.200 3.200 0 0 1 2.500 6L8 15"/><circle cx="6.200" cy="12" r="3.200"/><path d="M7 15.500l11-4.500a3.200 3.200 0 0 1 2.500 6l-11 4.500"/><circle cx="8.500" cy="18.500" r="3"/>`,
  iron: `<path d="M8 6h13v3c-3.500 0-5 1.500-5 4h-5C7 13 4 11 3 8h5z" ${F}/><path d="M13.500 13v3M8 20c0-2.500 2-4 5.500-4s5.500 1.500 5.500 4z"/>`,
  horses: `<path d="M6 21c0-5 3-6 3-9l-4 1.500L3 11l5-5.500L9 3l2.500 2C17 6 20 11 19 21z"/><path d="M12 5.500c3 2 4.500 5 4.500 9"/><circle cx="9.500" cy="8" r=".9" ${F}/>`,
  manpower: `<circle cx="12" cy="7" r="3.500"/><path d="M5 21c0-5 2.500-8 7-8s7 3 7 8z"/>`,
  // The land (D-227)
  plains: `<path d="M2 20h20M2 15.500c5-3 8-3 11-1.500s6 1.500 9 0"/><path d="M6 11V6M4 7l2 2 2-2M4 4.500l2 2 2-2M17 10V5M15 6l2 2 2-2M15 3.500l2 2 2-2"/>`,
  forest: `<path d="M8 2L3 10h2.500L2 16h12l-3.500-6H13z" ${F}/><path d="M8 16v5"/><path d="M17 8l-2.500 4M17 8l4 6h-1.500l2.500 4h-7M18 18v3"/>`,
  hills: `<path d="M1.500 19C3 12 6 9 9 9s6 3 7.500 10zM13 12c1-1.500 2.300-2 3.500-2 3 0 5 3.500 6 9h-6"/>`,
  mountains: `<path d="M1.500 20L9 5l4.500 9L16 10l6.500 10z"/><path d="M6.500 10L9 5l2.500 5L10 9l-1.200 2z" ${F}/>`,
  marsh: `<path d="M2 17c2-1.500 3-1.500 5 0s3 1.500 5 0 3-1.500 5 0 3 1.500 5 0M5 21.500h14"/><path d="M8 14V6M12.500 14V3M17 14V8"/><path d="M8 4v4M12.500 1.500v4M17 6v4" stroke-width="3"/>`,
  steppe: `<path d="M2 20.500h20"/><path d="M5 20c0-4-1-7-3-9M6 20c0-6 .5-9 2.500-12M12 20c0-5-1-8-3-11M13 20c0-6 1-10 3-13M19 20c0-4-.5-6-2-8M20 20c0-4 .5-6 2-8"/>`,
  river: `<path d="M9 2c5 3-4 6 0 10s4 6-2 10M15 2c5 3-4 6 0 10s4 6-2 10"/>`,
  coastal: `<path d="M2 8c2.500-2 4-2 6.500 0s4 2 6.500 0 4-2 7 0M2 13.500c2.500-2 4-2 6.500 0s4 2 6.500 0 4-2 7 0M2 19c2.500-2 4-2 6.500 0s4 2 6.500 0 4-2 7 0"/>`,
  rich: `<path d="M7 4h10l4.500 6L12 21 2.500 10zM2.500 10h19M9 10l3 11 3-11-3-6z"/>`,
  snow: `<path d="M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17M9.500 3.500L12 6l2.500-2.500M9.500 20.500L12 18l2.500 2.500"/>`,
  sun: `<circle cx="12" cy="12" r="4.500"/><path d="M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300L19 19M5 19l1.700-1.700M17.300 6.700L19 5"/>`,
  seasons: `<path d="M5 21C5 11 9 4 20 3c1 10-4 15-12 15"/><path d="M5 21C7 15 10 11 15 8"/>`,
  people: `<circle cx="8.500" cy="8" r="3.200"/><path d="M2.500 20c0-4.500 2-7 6-7s6 2.500 6 7z"/><path d="M14.500 5.200a3 3 0 1 1 1.500 5.600M16.500 13.300c3.300.2 5 2.700 5 6.700h-3.500"/>`,
  // What a province is worth and how it is held (D-227)
  heart: `<path d="M12 21C5 15.500 2.500 12 2.500 8.500 2.500 5.500 4.500 3.500 7 3.500c2.200 0 4 1.200 5 3.500 1-2.300 2.800-3.500 5-3.500 2.500 0 4.500 2 4.500 5 0 3.500-2.500 7-9.500 12.500z"/>`,
  star: `<path d="M12 2.500l2.900 6.300 6.900.8-5.100 4.700 1.400 6.800L12 17.700l-6.100 3.400 1.400-6.800L2.200 9.600l6.900-.8z"/>`,
  sack: `<path d="M9 7C5 10 3.500 13.500 3.500 16.500c0 3 2 4.500 5 4.500h7c3 0 5-1.500 5-4.500 0-3-1.500-6.500-5.500-9.500zM8 3h8l-1.500 4h-5z"/><path d="M12 11.500v6M9.800 13l2.200 1.500 2.200-1.500"/>`,
  wall: `<path d="M2.500 21V6h4v3h3.500V6h4v3h3.500V6h4v15zM2.500 13h19M2.500 17h19M8 13v4M15 13v4M12 17v4M12 9v4"/>`,
  talk: `<path d="M3 4h18v12H11l-5 5v-5H3zM8 8.500h8M8 12h5"/>`,
  // Units
  spear: `<path d="M5 21L17 7"/><path d="M21 3l-1.500 6.500L15 5z" ${F}/><circle cx="8" cy="10" r="5.500"/><circle cx="8" cy="10" r="1" ${F}/>`,
  bow: `<path d="M8 2c7 3 9 6.500 9 10s-2 7-9 10M8 2v20"/><path d="M2 12h17"/><path d="M23 12l-5-2.500v5z" ${F}/><path d="M2 12l2-2M2 12l2 2"/>`,
  sword: `<path d="M20 3l-1 5-9 9-3-3 9-9zM5 12l7 7M8 16l-4 4"/><circle cx="3.800" cy="20.200" r="1.300" ${F}/>`,
  crossbow: `<path d="M4 20L18 6M7 4c5-1 9 0 11 2s3 6 2 11M7 4l13 13"/><path d="M4 16l4 4"/>`,
  rider: `<path d="M3 21l3-6 1-4 7 1 4-4 3 3-2 1-2 4 1 5M9 21l2-5 4 0"/><circle cx="10" cy="4.500" r="2"/><path d="M10 7v5M10 9l5-1M17 2v7"/>`,
  helm: `<path d="M5 10c0-5 3-7 7-7s7 2 7 7v8l-7 3-7-3z"/><path d="M12 3v18M5 10.500h14"/><path d="M7 10.500h3.500M13.500 10.500H17" stroke-width="3"/>`,
  ram: `<path d="M2 11L12 4l10 7M5 9.500V17M19 9.500V17"/><path d="M4 13.500h14"  stroke-width="3"/><circle cx="7" cy="19" r="2"/><circle cx="17" cy="19" r="2"/>`,
  trebuchet: `<path d="M5 21l7-12 7 12zM4 13L21 4"/><path d="M8.500 15h7"/><rect x="1.500" y="12" width="5" height="4.500" rx="1" ${F}/><path d="M21 4v5"/><circle cx="21" cy="10" r="1.300" ${F}/>`,
  // Buildings
  farm: `<path d="M3 11l5-5 5 5v9H3zM6 20v-5h4v5M15 20v-6M18 20v-8M21 20v-6"/><path d="M15 14l-1-2M15 14l1-2M18 12l-1-2M18 12l1-2M21 14l-1-2"/>`,
  axe: `<path d="M5 21L15 7"/><path d="M11 5c2-2 5-3 7-2l3 3c0 3-1 6-3 8-1-3-4-6-7-9z" ${F}/>`,
  pick: `<path d="M5 21L15 9"/><path d="M6 5c6-2 12 2 14 10-4-5-8-8-14-10z" ${F}/>`,
  horseshoe: `<path d="M7 20H4.500C2 11 4 3 12 3s10 8 7.500 17H17c1.500-6 1-12-5-12s-6.500 6-5 12z"/><path d="M6 10h.01M6 14h.01M18 10h.01M18 14h.01M12 5.500h.01"/>`,
  market: `<path d="M4 4h16l2 5H2zM4 9v11h16V9"/><path d="M8.500 4L8 9M15.500 4l.5 5M8 20v-6h8v6"/>`,
  scales: `<path d="M12 3v18M7 21h10M4 6h16M4 6l-2.500 7h5zM20 6l-2.500 7h5z"/><path d="M1.500 13a2.500 2.500 0 0 0 5 0M17.500 13a2.500 2.500 0 0 0 5 0"/>`,
  ship: `<path d="M3 15.500h18c-.8 3.500-3.500 5.500-9 5.500s-8.200-2-9-5.500z"/><path d="M12 15.500V2M12 4c4 1 6 4.500 6 8.500h-6M12 5.500C9 7 7 9.500 6.500 12.500H12"/>`,
  shipyard: `<path d="M2 14h16c-.7 3-3 4.500-8 4.500S2.700 17 2 14zM10 14V6M10 7c2.500.7 4 2.500 4 5h-4M1 21.500h22M5 18v3.500M15 18v3.500"/><path d="M17 3l4 4M19.500 5.500L15.500 9.500" stroke-width="2.600"/>`,
  anchor: `<circle cx="12" cy="5" r="2.200"/><path d="M12 7v14M8 10.500h8M4 14c0 4.500 3.500 7 8 7s8-2.500 8-7M2.500 16L4 13.500 6.500 15M21.500 16L20 13.500 17.500 15"/>`,
  church: `<path d="M12 2v6M9.800 4h4.400M12 8l4 4v9H8v-9zM8 15l-5 2v4h5M16 15l5 2v4h-5M12 21v-4"/>`,
  granary: `<path d="M3 11l9-7 9 7M5 10v11h14V10M9 21v-7h6v7M9 14l6 7M15 14l-6 7"/>`,
  road: `<path d="M9 3L4 21M15 3l5 18M12 4v2.500M12 10v3M12 17v3.500"/>`,
  swords: `<path d="M4 3l12.500 12.500M20 3L7.500 15.500M13.500 18.500l5-5M10.500 18.500l-5-5M16.500 16.500L20 20M7.500 16.500L4 20"/>`,
  target: `<circle cx="11" cy="13" r="8.500"/><circle cx="11" cy="13" r="4.500"/><circle cx="11" cy="13" r="1" ${F}/><path d="M11 13L21 3M18 3v3h3"/>`,
  stable: `<path d="M2 10l10-7 10 7M4 9v12h16V9"/><path d="M9 21c0-3 1.500-4 1.500-6L8 16l-1-1.500 3-3.500 1-1.500 1.500 1c3 1 4 4 3.500 10.500"/>`,
  gear: `<circle cx="12" cy="12" r="3"/><path d="M12 2.500v3.500M12 18v3.500M2.500 12H6M18 12h3.500M5.300 5.300l2.400 2.400M16.300 16.300l2.400 2.400M5.300 18.700l2.400-2.400M16.300 7.700l2.400-2.400"/><circle cx="12" cy="12" r="6.500"/>`,
  tower: `<path d="M7 21V10H5V4h3v2h2.500V4h3v2H16V4h3v6h-2v11zM7 10h10M10.500 21v-4a1.500 1.500 0 0 1 3 0v4"/>`,
  castle: `<path d="M4 21V9H3V4h3v2h3V4h2v2h2V4h2v2h3V4h3v5h-1v12zM4 9h16M10 21v-5a2 2 0 0 1 4 0v5"/>`,
  // Orders and states
  build: `<path d="M4 20l9-9" stroke-width="3"/><path d="M9 6l4-3 8 8-3 4-3-3-3-1z" ${F}/>`,
  move: `<path d="M3 20c0-8 5-12 15-12M13 3l6 5-6 5"/>`,
  halt: `<path d="M8 2.500h8l5.500 5.500v8L16 21.500H8L2.500 16V8z"/><path d="M8 12h8" stroke-width="3"/>`,
  split: `<path d="M12 21v-7L5 6M12 14l7-8M4 11V5h6M20 11V5h-6"/>`,
  merge: `<path d="M5 3l7 8 7-8M12 11v10M7.500 16.500L12 21l4.500-4.500"/>`,
  home: `<path d="M3 12l9-8 9 8M6 10v10h12V10M10 20v-6h4v6"/>`,
  flame: `<path d="M12 22c-4.500 0-7-3-7-6.500C5 11 9 9 9.500 2c4 2 5 5 5 7.500 1-.5 1.500-1.500 1.500-2.500 2 2 3 5 3 8.500 0 3.500-2.500 6.500-7 6.500z"/><path d="M12 22c-2 0-3-1.300-3-3 0-2 2-3 3-5 1 2 3 3 3 5 0 1.700-1 3-3 3z" ${F}/>`,
  retreat: `<path d="M21 20c0-8-5-12-15-12M11 3L5 8l6 5"/>`,
  flag: `<path d="M5 22V3M5 4h14l-4 4.500L19 13H5"/>`,
  shield: `<path d="M4 4c5 0 6-1 8-2 2 1 3 2 8 2 0 9-2 14-8 18C6 18 4 13 4 4z"/>`,
  crown: `<path d="M3 7l4.500 5L12 4l4.500 8L21 7l-2 12H5zM5 16h14"/>`,
  skull: `<path d="M8 17c-3-1-4.500-3.500-4.500-7C3.500 5.500 7 2.500 12 2.500s8.500 3 8.500 7.500c0 3.500-1.500 6-4.500 7v4H8zM12 21v-2.500"/><circle cx="8.700" cy="11" r="1.800" ${F}/><circle cx="15.300" cy="11" r="1.800" ${F}/>`,
  hand: `<path d="M7 13V6.500a1.500 1.500 0 0 1 3 0V11M10 11V4.500a1.500 1.500 0 0 1 3 0V11M13 11V5.500a1.500 1.500 0 0 1 3 0V12M16 12V8.500a1.500 1.500 0 0 1 3 0V15c0 4-2.500 7-6.500 7-3 0-4.500-1.500-6-4l-3-4.500c1.500-1.500 3-.5 3.500 1"/>`,
  // Interface
  pause: `<path d="M6 4h4v16H6zM14 4h4v16h-4z" ${F}/>`,
  play: `<path d="M6 3.500l14 8.500-14 8.500z" ${F}/>`,
  fast: `<path d="M3 4.500l9 7.500-9 7.500zM12 4.500l9 7.500-9 7.500z" ${F}/>`,
  fastest: `<path d="M1.500 5l7 7-7 7zM8.500 5l7 7-7 7zM15.500 5l7 7-7 7z" ${F}/>`,
  book: `<path d="M12 6c-2-1.500-5-2-8-2v14c3 0 6 .5 8 2 2-1.500 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>`,
  news: `<path d="M6 3h12v18l-2-1.500L14 21l-2-1.500L10 21l-2-1.500L6 21zM9 8h6M9 12h6M9 16h3"/>`,
  eye: `<path d="M2.500 12C5 7.500 8.300 5.500 12 5.500S19 7.500 21.500 12C19 16.500 15.700 18.500 12 18.500S5 16.500 2.500 12z"/><circle cx="12" cy="12" r="3"/>`,
  menu: `<path d="M4 6h16M4 12h16M4 18h16"/>`,
  close: `<path d="M5 5l14 14M19 5L5 19"/>`,
  chevron: `<path d="M8 4l8 8-8 8"/>`,
  up: `<path d="M12 21V4M5 11l7-7 7 7"/>`,
  plus: `<path d="M12 4v16M4 12h16"/>`,
  cross: `<path d="M9.500 4h5v5.500H20v5h-5.500V20h-5v-5.500H4v-5h5.500z" fill="currentColor"/>`,
  minus: `<path d="M4 12h16"/>`,
  lasso: `<path d="M12 4c5.500 0 9.500 2.500 9.500 6s-4 6-9.500 6-9.500-2.500-9.500-6 4-6 9.500-6z" stroke-dasharray="3.500 2.500"/><path d="M7 15.500c-2 1-2 4 .5 4s2 2 .5 3"/>`,
  fit: `<path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"/>`,
  warning: `<path d="M12 3l10 18H2zM12 10v5"/><circle cx="12" cy="18" r="1.200" ${F}/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 6.500V12l4 2.500"/>`,
  advisor: `<path d="M8.500 9a3.500 3.500 0 1 1 5.200 3.100c-1.200.7-1.700 1.400-1.700 2.900M12 18.500v.5"/>`,
  bell: `<path d="M5 17c2-2 1.500-5 2-8 .5-3 2.500-5 5-5s4.500 2 5 5c.5 3 0 6 2 8zM10 20.500c1 1 3 1 4 0"/>`,
});

const ID = "icon-";

/** The sprite with every drawing; put it on the page once, before anything uses icon(). */
export function iconSprite() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${
    Object.entries(ICONS).map(([name, body]) => `<symbol id="${ID}${name}" viewBox="0 0 24 24">${body}</symbol>`).join("")}${armsSymbols()}${portraitSymbols()}${buildingSymbols()}${figureSymbols()}${peopleSymbols()}${seasonSymbols()}${workSymbols()}</defs></svg>`;
}

const attr = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/**
 * An icon's markup. Unknown names show nothing, so new data never breaks the page.
 * @param {string} name
 * @param {{label?: string, cls?: string}} [opts]  label: for icons without text beside them
 */
export function icon(name, { label = "", cls = "" } = {}) {
  if (!Object.hasOwn(ICONS, name)) return "";
  const a11y = label ? `role="img" aria-label="${attr(label)}"` : `aria-hidden="true"`;
  return `<svg class="icon${cls ? ` ${attr(cls)}` : ""}" ${a11y}><use href="#${ID}${name}"/></svg>`;
}

/** Drawing for each resource, building and unit id; ids missing here fall back below. */
const BUILDING_ICONS = {
  farmland: "farm", lumber_camp: "axe", mine: "pick", horse_pastures: "horseshoe", market_town: "market",
  trading_post: "scales", port: "anchor", shipyard: "shipyard", church: "church", granary: "granary", road: "road",
  training_grounds: "swords", archery_range: "target", stables: "stable", siege_workshop: "gear", fortifications: "castle", borderFort: "tower",
};
const UNIT_ICONS = {
  levy_spearmen: "spear", levy_bowmen: "bow", men_at_arms: "sword", crossbowmen: "crossbow",
  light_cavalry: "rider", knights: "helm", battering_ram: "ram", trebuchet: "trebuchet",
};

export const resourceIcon = (id, opts) => icon(id, opts);
/** The drawing of a resource's icon; unknown resources get a plain one. */
export const resourceIconName = (id) => (Object.hasOwn(ICONS, id) ? id : "layers");
/** The drawing of a building's icon; unknown buildings get the hammer. */
export const buildingIconName = (id) => (Object.hasOwn(BUILDING_ICONS, id) ? BUILDING_ICONS[id] : "build");
export const buildingIcon = (id, opts) => icon(buildingIconName(id), opts);
/**
 * A unit's icon. Unique units take the drawing of the unit they are based on; anything else goes
 * by its tags, so a new unit needs no code.
 * @param {any} rules  engine rules
 * @param {string} id
 */
export function unitIcon(rules, id, opts) {
  const u = rules.units[id];
  const own = UNIT_ICONS[id] ?? UNIT_ICONS[u?.baseUnit];
  const tags = u?.tags ?? [];
  const byTag = tags.includes("Siege") ? "trebuchet" : tags.includes("Cav") ? "rider" : tags.includes("Ranged") ? "bow" : tags.includes("Spear") ? "spear" : "sword";
  return icon(own ?? byTag, opts);
}

/** A unit's portrait for cards and tiles (D-248), or its icon if it has none. */
export const unitPicture = (rules, id) => portraitHtml(id, rules.units[id]?.baseUnit) || unitIcon(rules, id, { cls: "icon-lg" });
/** The same for a ship. */
export const shipPicture = (rules, id) => portraitHtml(id, rules.sea.units[id]?.baseUnit) || icon("ship", { cls: "icon-lg" });

/** A building's picture for tiles and lists (D-282), a fort as it looks at that level, or its icon if it has none. */
export const buildingPicture = (id, level) => buildingPictureHtml(id, level) || buildingIcon(id, { cls: "icon-lg" });

/** A realm's coat of arms with a rim in its colour (D-246), or a plain shield in the colour set around it. @param {string|null} [color] */
export const shieldIcon = (color) => armsIcon(color) || icon("shield");
/** A realm's shield, before its name (D-231). @param {string|null} [color]  "#rrggbb"; anything else: nobody's */
export const realmShield = (color) => `<span class="realm-shield"${/^#[0-9a-fA-F]{6}$/.test(color ?? "") ? ` style="--realm:${color}"` : ""}>${shieldIcon(color)}</span>`;
