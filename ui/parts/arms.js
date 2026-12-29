// The coats of arms of the realms (D-246), drawn in code: a field in heraldic colours with emblems made of a
// few thick strokes, so that they still read on a small shield. Which arms are of the time and which came
// later is told in docs/COATS_OF_ARMS.md. A realm without arms here keeps a plain shield in its colour.
//
// The windows know a realm by its colour, so knowArms() remembers whose colour is whose. Pure markup: no DOM.

const GOLD = "#e3b341", SILVER = "#f5edd8", RED = "#b3261e", BLUE = "#2a4d9c", BLACK = "#241c16", PURPLE = "#7a3f8c", GREEN = "#2f6f42", ORANGE = "#d1702f", TEAL = "#157a78", BROWN = "#75491f", ROSE = "#b23f78", SLATE = "#4f5b68";

/** The shield all arms are drawn on, 100 wide and 118 high. */
const SHIELD = "M0 0H100V53C100 100 70 112 50 118C30 112 0 100 0 53Z";

const stroke = (width, d) => `<path fill="none" stroke-width="${width}" d="${d}"/>`;
const solid = (d) => `<path stroke-width="2" d="${d}"/>`;

const HALF_EAGLE = stroke(9, "M52 44C62 42 74 36 82 14") + stroke(6.5, "M60 42L64 66M69 37L77 66M76 29L88 58M82 16L95 46") + stroke(6, "M54 62L65 74") + stroke(3, "M65 74L74 73M65 74L70 82M65 74L62 83") + stroke(6, "M51 66L60 92");
const mirrored = (d) => `<g transform="translate(100 0) scale(-1 1)">${d}</g>`;
const EAGLE_BODY = HALF_EAGLE + mirrored(HALF_EAGLE) + stroke(7, "M50 66V96") + solid("M50 34C62 40 62 60 50 70C38 60 38 40 50 34Z");
const HEAD = stroke(9, "M50 42C54 32 46 28 45 20") + solid("M50 15C44 10 38 14 37 18L27 22L37 25C42 28 50 26 50 15Z");
const HALF_LILY = stroke(8, "M57 56C58 34 82 26 86 42C88 52 78 56 75 48") + stroke(6, "M54 66C56 80 66 84 72 78");

/** Emblems in a box of about 100 by 100; they take the colour given where they are used. */
const EMBLEMS = {
  /** A lion standing up, facing left. */
  rampant: stroke(15, "M42 38C46 50 52 58 60 65") + stroke(18, "M41 36L45 46")
    + solid("M30 13L36 17 40 10 44 17 51 14 51 21 58 23 54 29 58 36 51 37 49 44 42 41 35 45 33 38 26 38 24 35 30 33 23 31 18 32 17 27 22 21 27 19Z")
    + stroke(7, "M43 43L27 47 16 40M46 52L32 61 19 58") + stroke(9, "M58 65L45 72") + stroke(6.5, "M45 72L32 69 24 77") + stroke(10, "M62 66L66 78") + stroke(6.5, "M66 78L56 86 59 96 47 97")
    + stroke(3, "M16 40L9 41M16 40L11 34M19 58L12 61M19 58L12 55M24 77L17 79M24 77L25 84M47 97L40 98")
    + stroke(4.5, "M66 63C84 72 90 58 80 50C70 42 72 30 84 27") + solid("M82 30C80 20 88 20 88 10C94 18 98 24 92 30C90 33 84 34 82 30Z"),
  /** A lion walking to the left, 100 by 66. */
  passant: stroke(15, "M32 30C45 34 58 30 72 32") + solid("M14 10L20 12 24 6 28 12 35 9 35 16 42 19 38 25 41 32 34 33 31 40 25 36 18 40 16 33 9 32 12 25 8 19 15 16Z")
    + stroke(7, "M32 34L18 44 8 40M38 36L38 50 34 58 28 59M75 34L80 45 78 57 72 59") + stroke(9, "M72 34L66 44") + stroke(6.5, "M66 44L60 50 60 58 53 59")
    + stroke(3, "M8 40L2 41M8 40L3 35M28 59L22 60M53 59L47 60M72 59L66 60") + stroke(4.5, "M76 30C92 28 92 14 78 16C66 17 58 14 60 6") + solid("M57 9C52 4 55-2 60-4C63 0 67 4 63 9Z"),
  wing: stroke(8, "M52 30C50 12 62 2 88-6") + stroke(6, "M58 28L92 6M62 32L94 18"),
  eagle: EAGLE_BODY + HEAD,
  twoHeads: EAGLE_BODY + HEAD + mirrored(HEAD),
  lily: solid("M50 5C62 22 62 40 54 58H46C38 40 38 22 50 5Z") + HALF_LILY + mirrored(HALF_LILY) + stroke(8, "M35 61H65") + stroke(7, "M50 62V92"),
  castle: `<path stroke-width="2" fill-rule="evenodd" d="M8 95V55H14V32H10V20H16V25H21V20H27V25H32V20H34V32H32V50H38V22H34V8H41V14H47V8H53V14H59V8H66V22H62V50H68V32H66V20H68V25H73V20H79V25H84V20H90V32H86V55H92V95H61V78C61 64 39 64 39 78V95Z"/>`,
  key: `<circle cx="50" cy="82" r="11" fill="none" stroke-width="7"/>` + stroke(7, "M50 70V10") + stroke(8, "M52 14H68M52 28H64"),
  /** The mark of the Rurikids on the coins of Volodymyr the Great. */
  trident: stroke(8, "M18 12V74H82V12M18 12C36 26 36 48 34 74M82 12C64 26 64 48 66 74M50 6V94") + stroke(7, "M50 10C40 34 42 48 50 58C58 48 60 34 50 10M36 74C38 86 44 90 50 96C56 90 62 86 64 74"),
  crown: solid("M10 78L4 30L28 52L50 18L72 52L96 30L90 78Z") + stroke(9, "M14 90H86"),
  heart: solid("M50 92C10 60 6 40 14 24C26 6 46 14 50 32C54 14 74 6 86 24C94 40 90 60 50 92Z"),
};
/** An emblem in a colour with its box at (x, y), `size` wide. */
const put = (name, color, x, y, size) => `<use href="#emblem-${name}" color="${color}" transform="translate(${x} ${y}) scale(${size / 100})"/>`;
const field = (color) => `<path fill="${color}" d="M0 0H100V118H0Z"/>`;
const area = (color, d) => `<path fill="${color}" d="${d}"/>`;
const cross = (color, w = 20) => area(color, `M${50 - w / 2} 0H${50 + w / 2}V${48 - w / 2}H100V${48 + w / 2}H${50 + w / 2}V118H${50 - w / 2}V${48 + w / 2}H0V${48 - w / 2}H${50 - w / 2}Z`);
const chequy = (color, n, rows, x = 0, y = 0, size = 100 / n) => area(color, Array.from({ length: n * rows }, (_, i) => [i % n, Math.floor(i / n)])
  .filter(([c, r]) => (c + r) % 2 === 0).map(([c, r]) => `M${x + c * size} ${y + r * size}h${size}v${size}h${-size}Z`).join(""));
const lions = (color, n, x = 12, size = 76) => Array.from({ length: n }, (_, i) => put("passant", color, x + i * 2, (n === 3 ? 4 : 12) + i * (n === 3 ? 32 : 42), size - i * (n === 3 ? 6 : 6))).join("");

/** The arms by realm id, painted from the bottom up. */
const ARMS = {
  france: field(BLUE) + [[2, 2], [37, 2], [72, 2], [19, 31], [54, 31], [2, 58], [37, 58], [72, 58], [19, 84], [54, 84]].map(([x, y]) => put("lily", GOLD, x, y, 27)).join(""),
  hre: field(GOLD) + put("eagle", BLACK, 3, 8, 94),
  // Otto IV's own: half the lions of England, half the eagle of the Empire.
  welf: field(RED) + lions(GOLD, 3, 3, 60) + area(GOLD, "M50 0H100V118H50Z") + `<svg x="50" y="0" width="50" height="118" viewBox="50 0 50 118">${put("eagle", BLACK, 3, 8, 94)}</svg>`,
  denmark: field(GOLD) + lions(BLUE, 3) + [[2, 30], [86, 32], [6, 62], [80, 66], [44, 100]].map(([x, y]) => put("heart", RED, x, y, 12)).join(""),
  poland: field(RED) + put("eagle", SILVER, 3, 12, 94) + put("crown", GOLD, 34, 0, 20),
  hungary: field(SILVER) + area(RED, [0, 1, 2, 3].map((i) => `M0 ${i * 29.5}H100V${i * 29.5 + 14.75}H0Z`).join("")),
  venice: field(RED) + put("wing", GOLD, 0, 24, 100) + put("passant", GOLD, 3, 36, 92),
  bulgaria: field(RED) + put("rampant", GOLD, 6, 14, 88) + put("crown", GOLD, 27, 1, 24),
  byzantium: field(RED) + cross(GOLD, 13) + [[12, 10, 1], [66, 10, 1], [12, 60, 1], [66, 60, 1]].map(([x, y]) =>
    `<path fill="none" stroke="${GOLD}" stroke-width="6" stroke-linejoin="round" d="M${x} ${y}V${y + 27}H${x + 13}C${x + 25} ${y + 27} ${x + 25} ${y + 13} ${x + 11} ${y + 13}H${x}M${x} ${y}H${x + 11}C${x + 21} ${y} ${x + 21} ${y + 13} ${x + 11} ${y + 13}"/>`).join(""),
  england: field(RED) + lions(GOLD, 3),
  castile: field(RED) + put("castle", GOLD, 10, 10, 80),
  leon: field(SILVER) + put("rampant", PURPLE, 4, 8, 94),
  aragon: field(GOLD) + area(RED, [0, 1, 2, 3].map((i) => `M${11.1 + i * 22.2} 0h11.1V118h-11.1Z`).join("")),
  portugal: field(SILVER) + [[50, 8], [50, 42], [50, 76], [17, 42], [83, 42]].map(([x, y]) => area(BLUE, `M${x - 11} ${y}h22v14c0 8-6 12-11 14c-5-2-11-6-11-14Z`)
    + [[-5, 6], [5, 6], [0, 12], [-4, 18], [4, 18]].map(([a, b]) => `<circle cx="${x + a}" cy="${y + b}" r="2.3" fill="${SILVER}"/>`).join("")).join(""),
  almohads: field(RED) + area(GOLD, "M20 20H80V80H20Z") + area(SILVER, "M25 25H75V75H25Z") + chequy(BLACK, 5, 5, 25, 25, 10),
  sicily: field(BLUE) + `<g transform="translate(50 52) rotate(45)">${area(SILVER, "M-90-18H90V18H-90Z")}${chequy(RED, 10, 2, -90, -18, 18)}</g>`,
  sweden: field(BLUE) + put("crown", GOLD, 9, 12, 36) + put("crown", GOLD, 55, 12, 36) + put("crown", GOLD, 32, 58, 36),
  // The steps of the town assembly with its staff, as on the later seals.
  novgorod: field(SILVER) + area(RED, "M14 92V80H30V66H46V52H70V66H78V80H88V92Z") + `<path fill="none" stroke="${BLACK}" stroke-width="7" stroke-linecap="round" d="M58 50V14M46 14H70"/>`,
  kiev: field(BLUE) + put("trident", GOLD, 14, 12, 72),
  vladimir: field(RED) + put("rampant", GOLD, 14, 18, 84) + put("crown", GOLD, 34, 5, 24) + `<path fill="none" stroke="${SILVER}" stroke-width="6" stroke-linecap="round" d="M18 82V16M8 30H28"/>`,
  scotland: field(GOLD) + `<path fill="none" stroke="${RED}" stroke-width="3.5" d="M9 9H91V54C91 90 68 102 50 108C32 102 9 90 9 54ZM16 16H84V54C84 84 66 95 50 100C34 95 16 84 16 54Z"/>` + put("rampant", RED, 18, 20, 66),
  norway: field(RED) + put("rampant", GOLD, 8, 12, 88) + `<path fill="none" stroke="${SILVER}" stroke-width="5" stroke-linecap="round" d="M18 78L16 24"/>` + area(SILVER, "M17 24L4 18C2 28 4 38 8 42L18 38Z"),
  // Two towns' crosses side by side: made up for the game, the league had no arms of its own.
  lombard_league: field(SILVER) + area(RED, "M50 0H100V118H50ZM0 38H50V58H0ZM40 0H50V118H40Z") + area(SILVER, "M50 0H60V118H50ZM60 38H100V58H60Z"),
  genoa: field(SILVER) + cross(RED, 22),
  papal_states: field(RED) + `<g transform="rotate(38 50 52)">${put("key", GOLD, 0, 0, 100)}</g><g transform="translate(100 0) scale(-1 1) rotate(38 50 52)">${put("key", SILVER, 0, 0, 100)}</g>`,
  galicia_volhynia: field(BLUE) + put("rampant", GOLD, 4, 8, 94),
  chernigov: field(SILVER) + put("eagle", BLACK, 5, 14, 90) + `<path fill="none" stroke="${GOLD}" stroke-width="5" stroke-linecap="round" d="M80 98V74M72 82H88"/>` + put("crown", GOLD, 33, 3, 22),
  serbia: field(RED) + put("twoHeads", SILVER, 3, 9, 94),
  croatia: field(SILVER) + chequy(RED, 5, 6),
  bohemia: field(RED) + put("rampant", SILVER, 3, 10, 92) + put("crown", GOLD, 26, 0, 22) + `<path fill="none" stroke="${SILVER}" stroke-width="4" stroke-linecap="round" d="M76 66C94 72 96 54 91 44"/>`,
  // The realms of random maps (D-281), a to j as in their colours: made up, plain fields with one emblem.
  random_a: field(BLUE) + area(SILVER, "M0 78L50 34L100 78V100L50 56L0 100Z") + put("crown", GOLD, 33, 4, 34),
  random_b: field(GOLD) + area(BLACK, "M0 0H50V59H0ZM50 59H100V118H50Z") + put("castle", GOLD, 5, 10, 38) + put("castle", GOLD, 52, 64, 34),
  random_c: field(SILVER) + area(RED, "M0 0H100V44H0Z") + put("eagle", SILVER, 28, 0, 44) + put("heart", RED, 32, 58, 36),
  random_d: field(GREEN) + area(SILVER, "M-6 14L14-6L106 96L86 116Z") + put("lily", GOLD, 58, 6, 36) + put("lily", GOLD, 8, 56, 36),
  random_e: field(PURPLE) + put("rampant", SILVER, 6, 12, 88),
  random_f: field(ORANGE) + area(BLACK, "M40 0H60V118H40Z") + put("key", BLACK, -8, 14, 60) + put("key", BLACK, 48, 14, 60),
  random_g: field(TEAL) + area(SILVER, "M0 64Q12 54 25 64T50 64T75 64T100 64V76Q88 86 75 76T50 76T25 76T0 76ZM0 90Q12 80 25 90T50 90T75 90T100 90V101Q88 111 75 101T50 101T25 101T0 101Z") + put("castle", GOLD, 27, 6, 46),
  random_h: field(SILVER) + area(BROWN, "M0 0H50V118H0Z") + put("eagle", GOLD, 0, 26, 50) + put("rampant", BROWN, 50, 28, 46),
  random_i: field(ROSE) + cross(SILVER, 16) + [[6, 6], [62, 6], [6, 62], [62, 62]].map(([x, y]) => put("crown", GOLD, x, y, 30)).join(""),
  random_j: field(SLATE) + area(GOLD, "M0 0H100V30H0Z") + put("passant", SILVER, 8, 46, 84) + [16, 42, 68].map((x) => put("lily", SLATE, x, 4, 20)).join(""),
};
/** Ids of the realms that have arms. */
export const ARMS_IDS = Object.keys(ARMS);
/** Has this realm arms of its own? @param {string|undefined|null} realmId */
export const hasArms = (realmId) => Object.hasOwn(ARMS, realmId ?? "");

/** The drawings for the page's icon sprite, once. arms-<realm> has its shield cut out; its rim is drawn by who uses it. */
export function armsSymbols() {
  return `<clipPath id="arms-shield"><path d="${SHIELD}"/></clipPath>`
    + Object.entries(EMBLEMS).map(([name, body]) => `<g id="emblem-${name}" fill="currentColor" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${body}</g>`).join("")
    + Object.entries(ARMS).map(([id, body]) => `<g id="arms-${id}" clip-path="url(#arms-shield)" stroke="none">${body}</g>`).join("");
}

const byColor = new Map();
/** Remember the realms of a scenario, before anything draws their shields. @param {{id: string, color?: string|null}[]} realms */
export function knowArms(realms) {
  for (const r of realms) if (r.color) byColor.set(r.color.toLowerCase(), hasArms(r.id) ? r.id : null);
}

/** A realm's shield for the windows: its arms with a rim in its colour, as on the map. "" when it has none. @param {string|null} [color] */
export function armsIcon(color) {
  const id = byColor.get(color?.toLowerCase());
  return id ? `<svg class="icon arms" viewBox="-9 -9 118 136" aria-hidden="true"><path d="${SHIELD}" class="arms-rim"/><use href="#arms-${id}"/></svg>` : "";
}

/** A realm's shield as a picture of its own, for a canvas: 354 x 408, its arms or a plain shield in its colour. @param {string} realmId @param {string|null} color */
export function armsPicture(realmId, color) {
  const rim = /^#[0-9a-fA-F]{6}$/.test(color ?? "") ? color : BLACK;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="354" height="408" viewBox="-9 -9 118 136"><defs>${armsSymbols()}</defs><path d="${SHIELD}" fill="${rim}" stroke="${rim}" stroke-width="14" stroke-linejoin="round"/>${hasArms(realmId) ? `<use href="#arms-${realmId}"/>` : ""}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
