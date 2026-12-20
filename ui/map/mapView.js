// Puts the map on the page and turns pointer input into province ids. Hit-testing uses the
// polygons (createHitTester), not the browser's element under the pointer, so it works the same
// for mouse and touch and keeps working once the map can pan and zoom (the screen → map
// transform comes from the SVG itself).

import { buildMapSvg, createMapModel, ownerBorders, provinceFill } from "./mapSvg.js";

/** A press that moves more than this (CSS px) is a drag, not a click or tap. */
const TAP_SLOP_PX = 8;

/**
 * @param {HTMLElement} container  the map fills it
 * @param {object} opts
 * @param {any} opts.mapData       parsed map.json (with polygons)
 * @param {import("../../engine/world.js").World} opts.world
 * @param {any} opts.view          the state the player may see (visibleState from M9)
 * @param {boolean} [opts.debug]   show province ids
 * @param {(id: string|null) => void} [opts.onHover]   mouse only; touch has no hover
 * @param {(id: string|null) => void} [opts.onSelect]  click or tap; null = sea / off-map
 */
export function mountMap(container, { mapData, world, view, debug = false, onHover = () => {}, onSelect = () => {} }) {
  const model = createMapModel(mapData);
  container.innerHTML = buildMapSvg(model, world, view, { debug });
  const svg = /** @type {SVGSVGElement} */ (container.querySelector("svg.map"));
  const uses = new Map([...svg.querySelectorAll("use.province")].map((el) => [el.dataset.province, el]));
  const hoverMark = svg.querySelector(".hover-mark");
  const selectMark = svg.querySelector(".select-mark");
  let owners = Object.fromEntries(model.provinces.map((p) => [p.id, view.provinces[p.id]?.owner]));
  let hovered = null;
  let selected = null;

  /** Province under a screen point (CSS px, as in pointer events), or null. */
  function provinceAtClient(clientX, clientY) {
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    if (p.x < 0 || p.y < 0 || p.x > model.proj.width || p.y > model.proj.height) return null;
    const [lon, lat] = model.proj.toLonLat(p.x, p.y);
    return model.hitTest(lon, lat);
  }

  function mark(el, id) {
    if (id) { el.setAttribute("href", `#shape-${id}`); el.setAttribute("visibility", "visible"); }
    else el.setAttribute("visibility", "hidden");
  }

  function setHover(id) {
    if (id === hovered) return;
    hovered = id;
    mark(hoverMark, id);
    onHover(id);
  }

  function select(id) {
    selected = id;
    mark(selectMark, id);
    onSelect(id);
  }

  let down = null;
  svg.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") setHover(provinceAtClient(e.clientX, e.clientY));
  });
  svg.addEventListener("pointerleave", () => setHover(null));
  svg.addEventListener("pointerdown", (e) => { if (e.isPrimary && e.button === 0) down = { x: e.clientX, y: e.clientY }; });
  svg.addEventListener("pointerup", (e) => {
    if (!down || !e.isPrimary) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved <= TAP_SLOP_PX) select(provinceAtClient(e.clientX, e.clientY));
  });
  svg.addEventListener("pointercancel", () => { down = null; });

  /**
   * Redraw what changed in a new view: province colours and realm borders. Cheap when nothing changed.
   * @param {any} next
   */
  function update(next) {
    let changed = false;
    for (const p of model.provinces) {
      const owner = next.provinces[p.id]?.owner;
      if (owner === owners[p.id]) continue;
      owners = { ...owners, [p.id]: owner };
      uses.get(p.id)?.setAttribute("fill", provinceFill(world, owner));
      changed = true;
    }
    if (!changed) return;
    const b = ownerBorders(model, (id) => owners[id]);
    svg.querySelector(".realm-borders").setAttribute("d", b.realm);
    svg.querySelector(".internal-borders").setAttribute("d", b.internal);
  }

  return { svg, model, update, select, provinceAtClient, selected: () => selected, hovered: () => hovered };
}
