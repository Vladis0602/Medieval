// Puts the map on the page, moves the camera (drag, wheel, WASD / arrow keys, zoom buttons) and
// turns pointer input into province ids. Hit-testing uses the polygons (createHitTester), not the
// element under the pointer, so it works the same for mouse and touch at any pan and zoom.
//
// Zooming changes the SVG viewBox. Lines keep their screen width (non-scaling strokes); markers,
// labels and terrain marks are resized here whenever the zoom changes, and names appear once they
// fit their province (ui/map/labels.js).

import { buildMapSvg, createMapModel, ownerBorders, patternTransform, provinceFill, SCREEN, seatRadii } from "./mapSvg.js";
import { clampCamera, fitCamera, panBy, pxPerUnit, viewBoxOf, wheelFactor, zoomAt } from "./camera.js";
import { layoutLabels } from "./labels.js";

/** A press that moves more than this (CSS px) is a drag, not a click or tap. */
const TAP_SLOP_PX = 8;
/** Keyboard panning speed (CSS px per second). */
const KEY_PAN_PX_PER_S = 700;
/** Zoom step of the + / − buttons and keys. */
const ZOOM_STEP = 1.5;

const PAN_KEYS = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [1, 0], ArrowLeft: [1, 0], KeyD: [-1, 0], ArrowRight: [-1, 0],
};

const isTyping = (el) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function zoomControls() {
  const box = document.createElement("div");
  box.className = "map-controls";
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", "Map zoom");
  box.innerHTML = `<button type="button" data-zoom="in" title="Zoom in (+ or mouse wheel)" aria-label="Zoom in">+</button>
<button type="button" data-zoom="out" title="Zoom out (−)" aria-label="Zoom out">−</button>
<button type="button" data-zoom="fit" title="Whole map (Home)" aria-label="Show the whole map">⤢</button>`;
  return box;
}

/**
 * @param {HTMLElement} container  the map fills it
 * @param {object} opts
 * @param {any} opts.mapData       parsed map.json (with polygons)
 * @param {import("../../engine/world.js").World} opts.world
 * @param {any} opts.view          the state the player may see (visibleState from M9)
 * @param {boolean} [opts.debug]   show province ids
 * @param {boolean} [opts.keyboard]  WASD / arrows pan, + / − / Home zoom (default true)
 * @param {(id: string|null) => void} [opts.onHover]   mouse only; touch has no hover
 * @param {(id: string|null) => void} [opts.onSelect]  click or tap; null = sea / off-map
 */
export function mountMap(container, { mapData, world, view, debug = false, keyboard = true, onHover = () => {}, onSelect = () => {} }) {
  const model = createMapModel(mapData);
  container.innerHTML = buildMapSvg(model, world, view, { debug });
  container.append(zoomControls());
  const svg = /** @type {SVGSVGElement} */ (container.querySelector("svg.map"));
  const uses = new Map([...svg.querySelectorAll("use.province")].map((el) => [el.dataset.province, el]));
  const labelEls = [...svg.querySelectorAll("text[data-label]")];
  const labelGroup = svg.querySelector("g.labels");
  const patterns = [...svg.querySelectorAll(".terrain-pattern")];
  const seats = { capital: [...svg.querySelectorAll("circle.capital")], capitalDot: [...svg.querySelectorAll("circle.capital-dot")], seat: [...svg.querySelectorAll("circle.seat")] };
  const hoverMark = svg.querySelector(".hover-mark");
  const selectMark = svg.querySelector(".select-mark");
  const mapSize = { width: model.proj.width, height: model.proj.height };
  let owners = Object.fromEntries(model.provinces.map((p) => [p.id, view.provinces[p.id]?.owner]));
  let hovered = null;
  let selected = null;
  let cam = fitCamera(mapSize);
  let lastPpu = null;

  const boxSize = () => ({ width: svg.clientWidth || 1, height: svg.clientHeight || 1 });

  /** Resize markers, labels and terrain marks for a new zoom. */
  function rescale(ppu) {
    const r = seatRadii(ppu);
    for (const [kind, els] of Object.entries(seats)) for (const el of els) el.setAttribute("r", r[kind].toFixed(2));
    for (const el of patterns) el.setAttribute("patternTransform", patternTransform(ppu));
    labelGroup.setAttribute("stroke-width", (SCREEN.labelHalo / ppu).toFixed(2));
    const layout = layoutLabels(model.labels, ppu);
    for (const el of labelEls) {
      const l = layout[el.dataset.label];
      el.setAttribute("font-size", l.fontUnits.toFixed(2));
      el.setAttribute("visibility", l.visible ? "visible" : "hidden");
    }
  }

  /** Show the camera: viewBox, and the zoom-dependent sizes when the zoom changed. */
  function apply(next) {
    const box = boxSize();
    cam = clampCamera(next, mapSize, box);
    svg.setAttribute("viewBox", viewBoxOf(cam, mapSize, box).map((v) => v.toFixed(2)).join(" "));
    const ppu = pxPerUnit(cam, mapSize, box);
    if (ppu !== lastPpu) { rescale(ppu); lastPpu = ppu; }
  }

  const local = (e) => {
    const r = svg.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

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

  // Drag to pan (mouse, pen or one finger); a press that hardly moves is a click / tap.
  let press = null;
  svg.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, cam, dragging: false };
  });
  svg.addEventListener("pointermove", (e) => {
    if (press && e.pointerId === press.id) {
      const dx = e.clientX - press.x, dy = e.clientY - press.y;
      if (!press.dragging && Math.hypot(dx, dy) > TAP_SLOP_PX) {
        press.dragging = true;
        svg.setPointerCapture(e.pointerId);
        svg.classList.add("dragging");
        setHover(null);
      }
      if (press.dragging) { apply(panBy(press.cam, mapSize, boxSize(), dx, dy)); return; }
    }
    if (e.pointerType === "mouse") setHover(provinceAtClient(e.clientX, e.clientY));
  });
  const endPress = (e, cancelled) => {
    if (!press || e.pointerId !== press.id) return;
    const wasDrag = press.dragging;
    press = null;
    svg.classList.remove("dragging");
    if (!wasDrag && !cancelled) select(provinceAtClient(e.clientX, e.clientY));
  };
  svg.addEventListener("pointerup", (e) => endPress(e, false));
  svg.addEventListener("pointercancel", (e) => endPress(e, true));
  svg.addEventListener("pointerleave", () => { if (!press) setHover(null); });

  // Wheel (and trackpad pinch, which arrives as ctrl + wheel) zooms around the pointer.
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    const [sx, sy] = local(e);
    apply(zoomAt(cam, mapSize, boxSize(), wheelFactor(e), sx, sy));
  }, { passive: false });

  const zoomBy = (f) => apply(zoomAt(cam, mapSize, boxSize(), f));
  const fit = () => apply(fitCamera(mapSize));
  container.querySelector(".map-controls").addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button[data-zoom]");
    if (!b) return;
    ({ in: () => zoomBy(ZOOM_STEP), out: () => zoomBy(1 / ZOOM_STEP), fit })[b.dataset.zoom]();
  });

  // Keyboard: hold WASD / arrows to pan; + / − zoom; Home shows the whole map.
  const held = new Set();
  let keyFrame = 0;
  let keyLast = 0;
  function keyLoop(t) {
    const dt = keyLast ? Math.min(0.05, (t - keyLast) / 1000) : 1 / 60;
    keyLast = t;
    let dx = 0, dy = 0;
    for (const k of held) { dx += PAN_KEYS[k][0]; dy += PAN_KEYS[k][1]; }
    const len = Math.hypot(dx, dy);
    if (len) apply(panBy(cam, mapSize, boxSize(), (dx / len) * KEY_PAN_PX_PER_S * dt, (dy / len) * KEY_PAN_PX_PER_S * dt));
    keyFrame = held.size ? requestAnimationFrame(keyLoop) : 0;
    if (!keyFrame) keyLast = 0;
  }
  const onKeyDown = (e) => {
    if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (PAN_KEYS[e.code]) {
      e.preventDefault();
      held.add(e.code);
      if (!keyFrame) keyFrame = requestAnimationFrame(keyLoop);
    } else if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") { e.preventDefault(); zoomBy(ZOOM_STEP); }
    else if (e.key === "-" || e.code === "NumpadSubtract") { e.preventDefault(); zoomBy(1 / ZOOM_STEP); }
    else if (e.code === "Home") { e.preventDefault(); fit(); }
  };
  const onKeyUp = (e) => held.delete(e.code);
  const onBlur = () => held.clear();
  if (keyboard) {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
  }

  // Keep the same view when the window or layout changes size.
  const resize = new ResizeObserver(() => apply(cam));
  resize.observe(svg);
  apply(cam);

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

  /** Remove listeners (e.g. before mounting another map). */
  function destroy() {
    resize.disconnect();
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    if (keyFrame) cancelAnimationFrame(keyFrame);
  }

  return {
    svg, model, update, select, provinceAtClient, destroy,
    selected: () => selected,
    hovered: () => hovered,
    camera: () => cam,
    setCamera: (c) => apply(c),
    zoomBy,
    fit,
  };
}
