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

const ID = "portrait-";

/** Drawings as symbols for the page's sprite. @param {Record<string, string>} drawings */
export const symbols = (drawings) => Object.entries(drawings).map(([id, drawing]) => `<symbol id="${ID}${id}" viewBox="0 0 60 46" preserveAspectRatio="xMidYMid slice"><g stroke="var(--art-ink)" stroke-width="1.300" stroke-linejoin="round" stroke-linecap="round">${drawing}</g></symbol>`).join("");

/** One of them on the page; nothing without an id. @param {string|undefined} id */
export const pictureHtml = (id) => (id ? `<svg class="portrait" viewBox="0 0 60 46" aria-hidden="true"><use href="#${ID}${id}"/></svg>` : "");
