// Pictures from real manuscripts in the windows (D-247): the land of a province, battles, the end of a match.
// They only decorate: whatever they show also stands beside them, so screen readers skip them.
// Sources and how they were cut: docs/PICTURES.md.

const LANDS = new Set(["plains", "forest", "hills", "mountains", "marsh", "steppe"]);
const SCENES = { battle: [467, 520], storm: [356, 520], sea: [800, 378], victory: [543, 520], defeat: [800, 438] };
const src = (name) => `ui/assets/pictures/${name}.webp`;
/** Where a scene lies, for a canvas. @param {"victory"|"defeat"} name */
export const pictureOf = (name) => src(name);

/** The land of a province as a strip; a capital shows its town. Nothing for a terrain without a picture. @param {{terrain: string, capital?: boolean}} p */
export function landPictureHtml({ terrain, capital = false }) {
  const name = capital ? "capital" : LANDS.has(terrain) ? terrain : "";
  return name && `<img class="land-picture" src="${src(`land-${name}`)}" width="800" height="235" alt="" decoding="async">`;
}

/** A whole scene. @param {"battle"|"storm"|"sea"|"victory"|"defeat"} name */
export function sceneHtml(name) {
  const [w, h] = SCENES[name];
  return `<img class="scene" src="${src(name)}" width="${w}" height="${h}" alt="" decoding="async">`;
}
