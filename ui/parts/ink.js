// What our drawings in ink and flat colour share (D-248, D-282): the troops and ships in portraits.js, the buildings
// in buildingPictures.js. Every drawing is 60 x 46. The colours are variables (--art-*, ui/manuscript.css), so the
// page can change them in one place.

export const c = (name) => `fill="var(--art-${name})"`;
export const LINE = `fill="none"`;

export const LAND = `<path ${c("sky")} stroke="none" d="M0 0h60v46H0z"/><path ${c("hill")} stroke="none" d="M0 39c20-6 40-6 60 0v7H0z"/>`;
export const SEA = `<path ${c("sky")} stroke="none" d="M0 0h60v46H0z"/>`;
export const WAVES = `<path ${c("sea")} d="M-2 37c4-3 7-3 10 0s7 3 10 0 7-3 10 0 7 3 10 0 7-3 10 0 7 3 14 0v12H-2z"/><path ${LINE} d="M6 42c3-2 5-2 8 0M26 42c3-2 5-2 8 0M46 42c3-2 5-2 8 0"/>`;

/** A horse's neck and head on the right, looking right; its rider stands behind it. */
export const horse = (coat, mane) => `<path ${c(mane)} d="M33 34c1-10 5-17 13-20l1 5-9 18z"/><path ${c(coat)} d="M28 48c3-8 7-10 9-17 2-8 5-13 9-15l1-4 3 4c3 2 5 7 7 11 1 2 0 4-2 4-3 1-4-1-7-2-2 4-2 11-1 19z"/><path ${LINE} d="M49.500 19.500v1M54.500 27.500l.5.500M44 24l8 6M46.500 17l5.500 13"/>`;

/** Faces. */
export const FACE = `<path ${c("skin")} d="M21 17h16v9c0 5-4 8-8 8s-8-3-8-8z"/>`;
export const COIF = `<path ${c("mail")} d="M19 17h20v9c0 6-4 10-10 10s-10-4-10-10z"/><path ${c("skin")} d="M23.500 18h11v7c0 4-2 6-5.500 6s-5.500-2-5.500-6z"/>`;
export const EYES = `<path ${LINE} d="M25.500 22.500v1M32.500 22.500v1"/>`;
/** Beards, in the colour of the hair (--hair): full, a moustache, short, none. */
export const BEARDS = [
  `<path fill="var(--hair)" d="M21 25c0 7 3 11 8 11s8-4 8-11c-2 2-4 2.500-8 2.500s-6-.5-8-2.500z"/><path ${LINE} d="M26.500 30.500h5"/>`,
  `<path fill="var(--hair)" d="M23.500 29.500c1.500-2.500 4-2.500 5.500-1 1.500-1.500 4-1.500 5.500 1-2 1-4 .8-5.500 0-1.500.8-3.500 1-5.500 0z"/>`,
  `<path fill="var(--hair)" d="M23.500 27c0 5 2 6.500 5.500 6.500s5.500-1.500 5.500-6.500c-1.500 1.500-3 2-5.500 2s-4-.5-5.500-2z"/><path ${LINE} d="M27 31h4"/>`,
  `<path ${LINE} d="M26.500 30h5"/>`,
];

const ID = "portrait-";

/** Drawings as symbols for the page's sprite. @param {Record<string, string>} drawings */
export const symbols = (drawings) => Object.entries(drawings).map(([id, drawing]) => `<symbol id="${ID}${id}" viewBox="0 0 60 46" preserveAspectRatio="xMidYMid slice"><g stroke="var(--art-ink)" stroke-width="1.300" stroke-linejoin="round" stroke-linecap="round">${drawing}</g></symbol>`).join("");

/** One of them on the page; nothing without an id. @param {string|undefined} id @param {string} [style]  its own colours */
export const pictureHtml = (id, style = "") => (id ? `<svg class="portrait"${style ? ` style="${style}"` : ""} viewBox="0 0 60 46" aria-hidden="true"><use href="#${ID}${id}"/></svg>` : "");
