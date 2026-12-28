// Portraits of the troops and ships (D-248): our own drawings in ink and flat colour, as in the manuscript style.
// Stand-ins until the painted pictures are made (docs/PICTURES.md). A unique unit wears the portrait of its base unit.
// The colours are variables (--art-*, ui/manuscript.css), so the page can change them in one place.

const c = (name) => `fill="var(--art-${name})"`;
const LINE = `fill="none"`;

const LAND = `<path ${c("sky")} stroke="none" d="M0 0h60v46H0z"/><path ${c("hill")} stroke="none" d="M0 39c20-6 40-6 60 0v7H0z"/>`;
const SEA = `<path ${c("sky")} stroke="none" d="M0 0h60v46H0z"/>`;
const WAVES = `<path ${c("sea")} d="M-2 37c4-3 7-3 10 0s7 3 10 0 7-3 10 0 7 3 10 0 7-3 10 0 7 3 14 0v12H-2z"/><path ${LINE} d="M6 42c3-2 5-2 8 0M26 42c3-2 5-2 8 0M46 42c3-2 5-2 8 0"/>`;

const body = (colour) => `<path ${c(colour)} d="M12 48c0-11 6-17 17-17s17 6 17 17z"/>`;
const FACE = `<path ${c("skin")} d="M21 17h16v9c0 5-4 8-8 8s-8-3-8-8z"/>`;
const COIF = `<path ${c("mail")} d="M19 17h20v9c0 6-4 10-10 10s-10-4-10-10z"/><path ${c("skin")} d="M23.500 18h11v7c0 4-2 6-5.500 6s-5.500-2-5.500-6z"/>`;
const EYES = `<path ${LINE} d="M25.500 22.500v1M32.500 22.500v1"/>`;
const CAP = `<path ${c("steel")} d="M19 19C19 10 23 5 29 5s10 5 10 14z"/>`;
const SHIELD = `<path ${c("red")} d="M3 32h22v10c0 4-1 7-3 9H6c-2-2-3-5-3-9z"/><path ${c("gold")} stroke="none" d="M12.500 33.200h3V38h8.300v3h-8.300v6h-3v-6H4.200v-3h8.300z"/>`;

/** A horse's neck and head on the right, looking right; its rider stands behind it. */
const horse = (coat, mane) => `<path ${c(mane)} d="M33 34c1-10 5-17 13-20l1 5-9 18z"/><path ${c(coat)} d="M28 48c3-8 7-10 9-17 2-8 5-13 9-15l1-4 3 4c3 2 5 7 7 11 1 2 0 4-2 4-3 1-4-1-7-2-2 4-2 11-1 19z"/><path ${LINE} d="M49.500 19.500v1M54.500 27.500l.5.500M44 24l8 6M46.500 17l5.500 13"/>`;

/** A lord's cloak and coat, in the colour of his realm (--realm), with the edge of the cloak in fur. */
const LORD = `<path fill="var(--realm, var(--art-blue))" d="M9 48c0-12 7-17 20-17s20 5 20 17z"/><path ${c("white")} d="M16 33c3 5 8 8 13 8s10-3 13-8l3 3c-3 6-9 9-16 9s-13-3-16-9z"/><path ${LINE} d="M21 39.500l-1 2.500M29 41v3M37 39.500l1 2.500"/><circle cx="29" cy="42.500" r="2" ${c("gold")}/>`;
const BEARD = `<path ${c("bark")} d="M21 25c0 7 3 11 8 11s8-4 8-11c-2 2-4 2.500-8 2.500s-6-.5-8-2.500z"/><path ${LINE} d="M26.500 30.500h5"/>`;
const BANNER = `<path ${c("wood")} d="M50 48V3h2.200v45z"/><path fill="var(--realm, var(--art-blue))" d="M50 5H37l3 5-3 5h13z"/>`;

const PORTRAITS = {
  commander: `${LAND}${BANNER}${LORD}${COIF}${EYES}<path ${c("steel")} d="M19 18C19 9 23 4 29 4s10 5 10 14z"/><path ${c("steel")} d="M27.500 17h3v8.500h-3z"/><path ${c("gold")} d="M18.500 15h21v3.200h-21zM27.700 4h2.600v11h-2.600z"/>`,
  ruler: `${LAND}${BANNER}${LORD}<path ${c("bark")} d="M18.500 16h21v12c0 3-1 5-3 6h-15c-2-1-3-3-3-6z"/>${FACE}${BEARD}${EYES}<path ${c("gold")} d="M18.500 17V6l5 4.500L29 4l5.500 6.500 5-4.500v11z"/><circle cx="29" cy="13" r="1.500" ${c("red")}/><circle cx="23.500" cy="13.800" r="1" ${c("blue")}/><circle cx="34.500" cy="13.800" r="1" ${c("blue")}/>`,
  levy_spearmen: `${LAND}<path ${c("wood")} d="M48 48V10h2.500v38z"/><path ${c("steel")} d="M49.200 1l4 10h-8z"/>${body("cloth")}<path ${LINE} d="M29 36v10M36 34l2 12"/>${FACE}${EYES}${CAP}${SHIELD}`,
  levy_bowmen: `${LAND}<path ${c("wood")} d="M9 34L6 14l3-1 5 20z"/><path ${c("light")} d="M4 14l1-8 3 3 3-4 1 8z"/>${body("green")}${FACE}${EYES}<path ${c("green")} d="M18 30c-2-14 2-25 12-26 9 1 12 11 10 26l-4 4c2-9 1-17-7-17s-9 8-7 17z"/><path ${LINE} d="M44 1v44"/><path ${LINE} style="stroke:var(--art-ink);stroke-width:4.200" d="M44 1c13 10 13 34 0 44"/><path ${LINE} style="stroke:var(--art-wood);stroke-width:1.800" d="M44 1c13 10 13 34 0 44"/><path ${LINE} d="M43 24h13"/><path ${c("steel")} d="M59 24l-5-2.500v5z"/><path ${c("skin")} d="M50 21.500h4.500v6H50z"/>`,
  men_at_arms: `${LAND}<path ${c("steel")} d="M48 30V7l2-5 2 5v23z"/><path ${c("gold")} d="M44 30h12v3H44zM48.500 33h3v7h-3z"/><path ${c("mail")} d="M44 36h11v6H44z"/>${body("red")}${COIF}${EYES}${CAP}<path ${c("steel")} d="M27.500 17h3v9h-3z"/>${SHIELD}`,
  crossbowmen: `${LAND}${body("blue")}<path ${LINE} d="M22 36l-1 10M29 37v9"/>${COIF}${EYES}<path ${c("steel")} d="M20 15c1-7 4-10 9-10s8 3 9 10z"/><path ${c("steel")} d="M13 18c3-3 6-4 16-4s13 1 16 4c-5 1.500-27 1.500-32 0z"/><path ${LINE} style="stroke:var(--art-ink);stroke-width:4.600" d="M33 21c4-8 22-8 25 0"/><path ${LINE} style="stroke:var(--art-steel);stroke-width:2" d="M33 21c4-8 22-8 25 0"/><path ${LINE} d="M33 21l12.500 9L58 21"/><path ${c("wood")} d="M43.500 11h4v37h-4z"/><path ${LINE} d="M43 11c0-6 5-6 5 0"/><path ${c("skin")} d="M41 35h9v5h-9z"/>`,
  light_cavalry: `${LAND}<path ${c("wood")} d="M4 40L30 1l1.500 1L6 41z"/><g transform="translate(-7 0)">${body("blue")}${FACE}${EYES}<path ${c("cloth")} d="M20 17c0-9 4-12 9-12s9 3 9 12l-2 2H22z"/><path ${LINE} d="M20 15.500h18"/></g>${horse("bay", "ink")}`,
  knights: `${LAND}<path ${c("wood")} d="M3 48V9h2.500v39z"/><path ${c("steel")} d="M4.200 0l3 9h-6z"/><path ${c("red")} d="M5.500 11l9 3-9 4z"/><g transform="translate(-6 0)">${body("blue")}<path ${c("steel")} d="M18.500 6h21l1 21c-3 5-7 7-11.500 7S20.500 32 17.500 27z"/><path ${c("gold")} d="M27.500 6h3v26h-3zM18 15.500h22v3H18z"/><path fill="var(--art-ink)" stroke="none" d="M20 16.300h6.500v1.500H20zM31.500 16.300H38v1.500h-6.500z"/><path ${LINE} d="M22 24v1M24 27v1M36 24v1M34 27v1"/></g>${horse("white", "red")}<path ${c("red")} d="M26 48c3-8 8-9 11-16 4 3 8 4 12 4-1 4-1 8 0 12z"/><path ${c("gold")} stroke="none" d="M33 42h3v-3h3v3h3v3h-3v3h-3v-3h-3z"/>`,
  battering_ram: `${LAND}<path ${c("wood")} d="M10 20h3v20h-3zM40 20h3v20h-3z"/><path ${LINE} d="M20 18v11M33 18v11"/><path ${c("bark")} d="M4 27h43v6H4z"/><path ${LINE} d="M9 30h9M23 30h11"/><path ${c("steel")} d="M45 25h7l5 5-5 5h-7z"/><path ${c("wood")} d="M6 37h41v4H6z"/><path ${c("hide")} d="M2 21L13 6h27l11 15z"/><path ${LINE} d="M13 6l3 15M22 6l1 15M31 6l-1 15M40 6l-3 15"/><circle cx="14" cy="41" r="4.500" ${c("wood")}/><circle cx="39" cy="41" r="4.500" ${c("wood")}/><path ${LINE} d="M14 38v6M11 41h6M39 38v6M36 41h6"/>`,
  trebuchet: `${LAND}<path ${LINE} d="M52 4c4 5 5 9 3 14"/><path ${c("steel")} d="M57 20a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"/><path ${c("wood")} d="M12 41l11-24h3L16 41zM40 41L28 17h-3l11 24z"/><path ${c("bark")} d="M10 26L53 2l1 3-42 25z"/><path ${LINE} d="M12 28v2"/><path ${c("red")} d="M4 29h16v11H4z"/><path ${LINE} d="M4 33h16M9 29v11M15 29v11"/><path ${c("wood")} d="M3 40h46v4H3z"/><circle cx="25.500" cy="19" r="2.200" ${c("gold")}/>`,
  raider: `${SEA}<path ${c("wood")} d="M28.500 3h2.500v30h-2.500z"/><path ${c("light")} d="M13 6h33c2 6 2 12 0 18H13c2-6 2-12 0-18z"/><path ${c("red")} d="M20 6h6.500c2 6 2 12 0 18H20c2-6 2-12 0-18zM33 6h6.500c2 6 2 12 0 18H33c2-6 2-12 0-18z"/><path ${c("bark")} d="M7 31c-3-4-4-9-2-15 1 5 3 8 7 11 10 4 26 4 36 0 3-3 4-6 3-10l-3-1 2-4c5 0 7 3 6 8-1 9-6 20-13 22H18C13 40 10 36 7 31z"/><path ${LINE} d="M10 33c12 3 28 3 40-1"/><g ${c("gold")}><circle cx="18" cy="31" r="3"/><circle cx="26" cy="32" r="3"/><circle cx="34" cy="32" r="3"/><circle cx="42" cy="31" r="3"/></g>${WAVES}`,
  war_galley: `${SEA}<path ${c("wood")} d="M27 5h2.500v26H27z"/><path ${c("light")} d="M8 25L41 1c5 9 5 17 1 25z"/><path ${c("red")} d="M24 13.300L32 7.500c4 6 5 12 3 18.200L26 25.500z"/><path ${c("wood")} d="M6 26L42 0l1 1.500L7.500 27.500z"/><path ${c("bark")} d="M3 25l6 4h38l11 3-1 2-10 1-4 6H12C7 38 4 32 3 25z"/><path ${LINE} d="M8 32h40"/><path ${LINE} style="stroke-width:1.800" d="M15 32l-5 11M22 32l-5 11M29 32l-5 11M36 32l-5 11M43 32l-5 11"/><path ${c("gold")} d="M3 25l-1-7 6 3 1 8z"/>${WAVES}`,
  cog: `${SEA}<path ${c("wood")} d="M29 2h2.500v28H29z"/><path ${c("red")} d="M31 1l9 2.500L31 6z"/><path ${c("light")} d="M16 8h29c2 5 2 11 0 17H16c2-6 2-12 0-17z"/><path ${LINE} d="M22 8.500c1.500 5 1.500 11 0 16M38.500 8.500c1.500 5 1.500 11 0 16"/><path ${c("bark")} d="M4 24h11v4h31v-3h11c0 7-3 14-8 18H12C7 39 4 32 4 24z"/><path ${LINE} d="M6 31h49M8 35.500h44"/><path ${c("wood")} d="M3 24v-6h3v2.500h2.500V18h3v2.500H14V18h3v6zM46 25v-6h2v2.500H50V19h3v2.500h2.500V19H58v6z"/>${WAVES}`,
};

const ID = "portrait-";

/** Every portrait as a symbol, for the page's sprite. */
export const portraitSymbols = () => Object.entries(PORTRAITS).map(([id, drawing]) => `<symbol id="${ID}${id}" viewBox="0 0 60 46" preserveAspectRatio="xMidYMid slice"><g stroke="var(--art-ink)" stroke-width="1.300" stroke-linejoin="round" stroke-linecap="round">${drawing}</g></symbol>`).join("");

/** The portrait of a unit or ship, or of its base unit; nothing if there is none. @param {string} id @param {string} [base] */
export function portraitHtml(id, base = "") {
  const own = [id, base].find((x) => Object.hasOwn(PORTRAITS, x));
  return own ? `<svg class="portrait" viewBox="0 0 60 46" aria-hidden="true"><use href="#${ID}${own}"/></svg>` : "";
}
