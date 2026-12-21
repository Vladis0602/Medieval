// Puts the map on the page, moves the camera (drag, pinch, wheel, WASD / arrow keys, zoom buttons)
// and turns pointer input into province ids. Hit-testing uses the polygons (createHitTester), not the
// element under the pointer, so it works the same for mouse and touch at any pan and zoom.
//
// Zooming changes the SVG viewBox. Lines keep their screen width (non-scaling strokes); markers,
// labels are resized here whenever the zoom changes, and names appear once they fit their province
// (ui/map/labels.js). Terrain marks are fixed to the land: they move and zoom with it, and only
// switch to a tile half or twice the size when they get too small or too large (mapSvg.js).

import { buildMapSvg, createMapModel, ownerBorders, patternTransform, provinceFill, SCREEN, seatRadii, terrainTile } from "./mapSvg.js";
import { clampCamera, fitCamera, gestureTransform, overscanPx, overscanViewBox, panBy, pinchCamera, pxPerUnit, screenToMap, wheelFactor, zoomAt } from "./camera.js";
import { createGestures } from "./gestures.js";
import { layoutLabels } from "./labels.js";
/** Keyboard panning speed (CSS px per second). */
const KEY_PAN_PX_PER_S = 700;
/** Zoom step of the + / − buttons and keys. */
const ZOOM_STEP = 1.5;
/** Redraw this long after the last wheel step; until then the picture is only moved. */
const WHEEL_REDRAW_MS = 150;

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
  let tile = null; // terrain tile in map units (mapSvg.js terrainTile)
  let gesturing = false;

  let drawn = null; // the camera the SVG was last drawn for
  let margin = 0; // px drawn past each edge of the visible box (overscanPx)

  /** The visible map box (CSS px); the SVG element itself is larger by `margin` on each side. */
  const boxSize = () => ({ width: container.clientWidth || 1, height: container.clientHeight || 1 });

  /** Resize markers and labels for a new zoom; pick the terrain tile size. */
  function rescale(ppu) {
    const r = seatRadii(ppu);
    for (const [kind, els] of Object.entries(seats)) for (const el of els) el.setAttribute("r", r[kind].toFixed(2));
    setTerrainTile(terrainTile(ppu, tile, gesturing));
    labelGroup.setAttribute("stroke-width", (SCREEN.labelHalo / ppu).toFixed(2));
    const layout = layoutLabels(model.labels, ppu);
    for (const el of labelEls) {
      const l = layout[el.dataset.label];
      el.setAttribute("font-size", l.fontUnits.toFixed(2));
      el.setAttribute("visibility", l.visible ? "visible" : "hidden");
    }
  }

  /** Terrain marks are fixed to the land; only a new tile size rewrites the patterns. */
  function setTerrainTile(next) {
    if (next === tile) return;
    tile = next;
    for (const el of patterns) el.setAttribute("patternTransform", patternTransform(tile));
  }

  /** Draw the camera: viewBox (with the overscan margin), and the zoom-dependent sizes. */
  function apply(next) {
    const box = boxSize();
    cam = clampCamera(next, mapSize, box);
    const m = overscanPx(box);
    if (m !== margin || svg.style.width !== `${box.width + 2 * m}px` || svg.style.height !== `${box.height + 2 * m}px`) {
      margin = m;
      Object.assign(svg.style, { left: `${-m}px`, top: `${-m}px`, width: `${box.width + 2 * m}px`, height: `${box.height + 2 * m}px` });
    }
    svg.setAttribute("viewBox", overscanViewBox(cam, mapSize, box, margin).map((v) => v.toFixed(2)).join(" "));
    svg.style.transform = "";
    drawn = cam;
    const ppu = pxPerUnit(cam, mapSize, box);
    if (ppu !== lastPpu) { rescale(ppu); lastPpu = ppu; }
  }

  /**
   * Show the camera without redrawing: move and scale the picture already drawn (a GPU transform,
   * cheap on phones). Redraws only when the picture no longer covers the box or gets too blurry.
   */
  function preview(next) {
    const box = boxSize();
    const c = clampCamera(next, mapSize, box);
    const t = drawn && gestureTransform(drawn, c, mapSize, box, margin);
    if (!t || !t.ok) { apply(c); return; }
    cam = c;
    svg.style.transform = `translate(${t.tx.toFixed(2)}px, ${t.ty.toFixed(2)}px) scale(${t.scale.toFixed(5)})`;
  }

  /** A client point (pointer events) in the visible box's px. */
  const toBox = (clientX, clientY) => {
    const r = container.getBoundingClientRect();
    return /** @type {[number, number]} */ ([clientX - r.left, clientY - r.top]);
  };

  /** Province under a screen point (CSS px, as in pointer events), or null. Uses the camera, so
   *  it is right while the picture is being moved too. */
  function provinceAtClient(clientX, clientY) {
    const [sx, sy] = toBox(clientX, clientY);
    const [x, y] = screenToMap(cam, mapSize, boxSize(), sx, sy);
    if (x < 0 || y < 0 || x > model.proj.width || y > model.proj.height) return null;
    const [lon, lat] = model.proj.toLonLat(x, y);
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

  // Drag and pinch move the picture at most once per frame (touch screens send more moves than
  // that) and redraw it sharp when the fingers lift.
  let pending = null;
  let frame = 0;
  const schedule = (next) => {
    pending = next;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; preview(pending); });
  };
  const flush = () => {
    if (!frame) return;
    cancelAnimationFrame(frame);
    frame = 0;
    preview(pending);
  };

  // Mouse, pen or one finger: drag to pan, a press that hardly moves is a click / tap.
  // Two fingers: pinch to zoom and pan together (ui/map/gestures.js).
  const gestures = createGestures();
  let base = cam;
  const toLocal = ([x, y]) => toBox(x, y);
  function onGesture(g) {
    if (!g) return;
    if (g.type === "tap") { select(provinceAtClient(g.x, g.y)); return; }
    if (g.type === "end") {
      flush();
      gesturing = false;
      apply(cam); // redraw sharp, with the normal terrain tile bounds
      svg.classList.remove("dragging");
      return;
    }
    if (g.begin) {
      flush();
      gesturing = true;
      base = cam;
      svg.classList.add("dragging");
      setHover(null);
    }
    if (g.type === "pan") schedule(panBy(base, mapSize, boxSize(), g.to[0] - g.from[0], g.to[1] - g.from[1]));
    else schedule(pinchCamera(base, mapSize, boxSize(), [toLocal(g.from[0]), toLocal(g.from[1])], [toLocal(g.to[0]), toLocal(g.to[1])]));
  }
  svg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    onGesture(gestures.down(e.pointerId, e.clientX, e.clientY));
    try { svg.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  });
  svg.addEventListener("pointermove", (e) => {
    if (gestures.active()) {
      onGesture(gestures.move(e.pointerId, e.clientX, e.clientY));
      if (gestures.mode() !== "press") return;
    }
    if (e.pointerType === "mouse") setHover(provinceAtClient(e.clientX, e.clientY));
  });
  svg.addEventListener("pointerup", (e) => onGesture(gestures.up(e.pointerId, e.clientX, e.clientY)));
  svg.addEventListener("pointercancel", (e) => onGesture(gestures.up(e.pointerId, e.clientX, e.clientY, true)));
  svg.addEventListener("pointerleave", () => { if (!gestures.active()) setHover(null); });

  // Wheel (and trackpad pinch, which arrives as ctrl + wheel) zooms around the pointer.
  let wheelTimer = 0;
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (gestures.mode() === "pan" || gestures.mode() === "pinch") return; // the gesture owns the camera
    const [sx, sy] = toBox(e.clientX, e.clientY);
    preview(zoomAt(cam, mapSize, boxSize(), wheelFactor(e), sx, sy));
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => apply(cam), WHEEL_REDRAW_MS); // a trackpad sends many small steps
    setHover(provinceAtClient(e.clientX, e.clientY)); // near the edges the view is clamped, so the map can shift under the cursor
  }, { passive: false });

  const zoomBy = (f) => apply(zoomAt(cam, mapSize, boxSize(), f));
  /** Centre the view on a province (its label point), keeping the zoom. */
  const centerOn = (id) => {
    const l = model.labels[id];
    if (!l) return;
    const [x, y] = model.proj.toXY(l.at[0], l.at[1]);
    apply({ ...cam, cx: x, cy: y });
  };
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
    if (len) preview(panBy(cam, mapSize, boxSize(), (dx / len) * KEY_PAN_PX_PER_S * dt, (dy / len) * KEY_PAN_PX_PER_S * dt));
    keyFrame = held.size ? requestAnimationFrame(keyLoop) : 0;
    if (!keyFrame) { keyLast = 0; apply(cam); }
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
  const onBlur = () => { held.clear(); onGesture(gestures.reset()); };
  if (keyboard) {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
  }
  window.addEventListener("blur", onBlur);

  // Keep the same view when the window or layout changes size.
  const resize = new ResizeObserver(() => apply(cam));
  resize.observe(container);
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
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(wheelTimer);
  }

  return {
    svg, model, update, select, provinceAtClient, destroy,
    selected: () => selected,
    hovered: () => hovered,
    camera: () => cam,
    setCamera: (c) => apply(c),
    zoomBy,
    fit,
    centerOn,
  };
}
