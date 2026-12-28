// Drawings kept from one frame to the next (D-225). Everything that moves on the map is drawn once
// per thing and then only changed, so a frame costs little; what is gone is taken off the page.

const SVGNS = "http://www.w3.org/2000/svg";

/** @returns {SVGElement} */
export const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

/** A group with this markup, put into a layer. */
export function newGroup(cls, html, layer) {
  const g = svgEl("g", { class: cls });
  g.innerHTML = html;
  layer.append(g);
  return g;
}

/** Write an attribute only when it changes: the browser then has nothing to do. */
export const setAttr = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };

/** Put a drawing at a point of the map (map units), at its fixed size on the screen. */
export const placeAt = (el, x, y, ppu) => setAttr(el, "transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(1 / ppu).toFixed(5)})`);

/**
 * The drawings of one kind, by key. For every thing there is call `get`, then `sweep` once.
 * @param {(item: any) => any} make  draws a thing seen for the first time
 */
export function markerSet(make) {
  const els = new Map();
  const seen = new Set();
  const drop = (key) => { els.get(key)?.remove(); els.delete(key); };
  return {
    /** @param {string} key */
    get(key, item) {
      seen.add(key);
      if (!els.has(key)) els.set(key, make(item));
      return els.get(key);
    },
    /** The drawing there is, if any. @param {string} key */
    peek: (key) => els.get(key),
    drop,
    /** Remove what was not asked for since the last sweep. */
    sweep() {
      for (const key of [...els.keys()]) if (!seen.has(key)) drop(key);
      seen.clear();
    },
  };
}
