// Armies of one realm on the same spot are drawn as one, with "+1" for the others (D-286). The pile
// opens, side by side, while one of its armies is selected, so a click on it is enough to reach them all.

/** Armies stand on the same spot when their places are nearer than this share of a mark's height: one would mostly cover the other. */
const SAME_SPOT = 0.7;
/** Armies seen from too far away to count them, by their size: only to find the largest. */
const ROUGH = { small: 1, medium: 6, large: 12 };

/** May this army share a mark? Those only remembered, on board or on their way to a ship stand alone. */
const canShare = (m) => m.age === null && !m.ship && !m.sea && !m.boarding;
/** How far apart two marks would be drawn, in px, before any stand aside: armies in a town stand higher than those on a road. */
const apart = (a, b, ppu) => Math.hypot((a.x - b.x) * ppu, (a.y - b.y) * ppu + a.dy - b.dy);
/** One mark must not hide that some fight or flee and others don't. */
const alike = (a, b) => a.owner === b.owner && a.fighting === b.fighting && a.retreating === b.retreating;

/**
 * Put armies on the same spot together and give every mark its shift on screen. Changes the markers:
 * `dx`, `dy`; `hidden` (another one stands for it); `others` (ids of those it stands for).
 * @param {any[]} markers  armyMarkers() and the armies at sea
 * @param {{ppu: number, height: number, spacing: number, isOpen: (id: string) => boolean}} o
 *   ppu: px per map unit; height: of a mark, in px; spacing: px between marks side by side; isOpen: is this army selected?
 */
export function pileUp(markers, { ppu, height, spacing, isOpen }) {
  /** @type {any[][]} */
  const piles = [];
  for (const m of markers) {
    m.hidden = false;
    m.others = [];
    const near = canShare(m) && piles.find(([p]) => canShare(p) && alike(p, m) && apart(p, m, ppu) < height * SAME_SPOT);
    if (near) near.push(m); else piles.push([m]);
  }
  // Realms that share a town or a road point stand side by side: a closed pile takes one place there.
  const rows = new Map();
  for (const pile of piles) {
    const anchor = pile.find((m) => m.spot) ?? pile[0];
    const key = anchor.spot ?? anchor.id;
    if (!rows.has(key)) rows.set(key, { anchor, places: [] });
    const { places } = rows.get(key);
    if (pile.length === 1 || pile.some((m) => isOpen(m.id))) places.push(...pile.map((m) => [m]));
    else places.push([front(pile), ...pile.filter((m) => m !== front(pile))]);
  }
  for (const { anchor, places } of rows.values()) {
    const dy = anchor.dy;
    places.forEach(([shown, ...rest], i) => {
      for (const m of [shown, ...rest]) {
        m.dx = (i - (places.length - 1) / 2) * spacing + (anchor.x - m.x) * ppu;
        m.dy = dy + (anchor.y - m.y) * ppu;
        m.hidden = m !== shown;
      }
      shown.others = rest.map((m) => m.id);
    });
  }
}

/** The army that stands for a pile: the largest, so that none behind it is larger. */
const front = (pile) => pile.reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a));
const sizeOf = (m) => m.count ?? ROUGH[m.size] ?? 0;
