// The outlines of the province under the mouse and of the selected one, and what else is under the mouse.

/**
 * @param {SVGSVGElement} overlay
 * @param {{onHover: (id: string|null, army: string|null, sea: string|null, battle: string|null) => void, onSelect: (id: string|null) => void}} on
 */
export function createMapMarks(overlay, { onHover, onSelect }) {
  const hoverMark = overlay.querySelector(".hover-mark"), selectMark = overlay.querySelector(".select-mark");
  /** The province, army, fleet or sea name, and battlefield under the mouse. @type {(string|null)[]} */
  let under = [null, null, null, null];
  let selected = null;
  function outline(el, id) {
    if (id) { el.setAttribute("href", `#shape-${id}`); el.setAttribute("visibility", "visible"); }
    else el.setAttribute("visibility", "hidden");
  }
  return {
    /** @param {string|null} id @param {string|null} [army] @param {string|null} [sea] @param {string|null} [battle] */
    hover(id, army = null, sea = null, battle = null) {
      const next = [id, army, sea, battle];
      if (next.every((v, i) => v === under[i])) return;
      if (id !== under[0]) outline(hoverMark, id);
      under = next;
      onHover(id, army, sea, battle);
    },
    /** @param {string|null} id */
    select(id) {
      selected = id;
      outline(selectMark, id);
      onSelect(id);
    },
    hovered: () => under[0],
    selected: () => selected,
  };
}
