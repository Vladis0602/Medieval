// Shapes editor page (tools/shapes/editor.html): move, add and delete the seeds and coastline points
// of map/<id>/shapes_src.json on the map, then let the local helper (tools/shapes_server.py) save the
// file and run the real tools/build_shapes.py, and show the new shapes and the adjacency report.
// The edits themselves are pure functions in editModel.js; this file draws and handles input.

import { addSeed, checkSrc, formatSrc, insertCoastPoint, movePoint, nearestCoastSegment, removePoint } from "./editModel.js";
import { createProjection } from "../../ui/map/projection.js";
import { createHitTester, ringsPath } from "../../ui/map/geometry.js";
import { mixColor, PALETTE } from "../../ui/map/mapSvg.js";
import { clampCamera, fitCamera, panBy, pinchCamera, pxPerUnit, viewBoxOf, wheelFactor, zoomAt } from "../../ui/map/camera.js";
import { createGestures } from "../../ui/map/gestures.js";

const MAP_ROOT = new URL("../../map/", import.meta.url);
const params = new URLSearchParams(location.search);
/** Sizes on screen (CSS px), whatever the zoom. */
// A real coastline has thousands of points: their handles show only once few enough are on screen.
const COAST_HANDLES_MAX = 400;
const PX = { coast: 7, seed: 5.5, seedSelected: 8, offMap: 6, seat: 3.2, label: 12, coastSnap: 16 };
const COLORS = { coast: "#1f5f8b", link: "#3b2f1e", offMap: "#8a8068", seat: "#2b2116", select: PALETTE.select };
const ZOOM_STEP = 1.5;
const MODE_KEYS = { KeyM: "move", KeyS: "seed", KeyC: "coast", KeyD: "delete", Digit1: "move", Digit2: "seed", Digit3: "coast", Digit4: "delete" };

const $ = (id) => document.getElementById(id);
const svg = /** @type {SVGSVGElement} */ ($("map"));
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const n2 = (v) => v.toFixed(2);

const S = {
  helper: false, maps: [], mapId: null, mapData: null, scenario: null, src: null, proj: null, hit: null,
  savedText: "", builtText: "", undo: [], redo: [], mode: "move", selected: null, target: null, cam: null, ppu: 1,
  drag: null, busy: false,
};

const status = (text) => { $("status").textContent = text; };
const nameOf = (pid) => S.mapData.provinces.find((p) => p.id === pid)?.name ?? pid;
const ctx = () => ({ provinceIds: S.mapData.provinces.map((p) => p.id), frame: JSON.parse(S.savedText).frame });
const mapSize = () => ({ width: S.proj.width, height: S.proj.height });
const boxSize = () => ({ width: svg.clientWidth || 1, height: svg.clientHeight || 1 });

// ---------- loading ----------

async function getJson(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status})`);
  return res.json();
}

async function findHelper() {
  try {
    const res = await fetch(new URL("/api/status", location.origin), { cache: "no-store" });
    if (!res.ok) return null;
    const body = await res.json();
    return body.ok ? body.maps : null;
  } catch { return null; }
}

function realmColors(scenario) {
  if (!scenario) return {};
  const colors = Object.fromEntries((scenario.realms ?? []).map((r) => [r.id, r.color]));
  return Object.fromEntries(Object.entries(scenario.provinces ?? {}).map(([pid, st]) => [pid, colors[st.owner]]));
}

async function loadMap(mapId) {
  const dir = new URL(`${mapId}/`, MAP_ROOT);
  const [mapData, srcText] = await Promise.all([getJson(new URL("map.json", dir)), fetch(new URL("shapes_src.json", dir), { cache: "no-store" }).then((r) => {
    if (!r.ok) throw new Error(`map/${mapId}/shapes_src.json not found`);
    return r.text();
  })]);
  const scenId = S.maps.find((m) => m.id === mapId)?.scenarios?.[0] ?? params.get("scenario");
  const scenario = scenId ? await getJson(new URL(`scenario-${scenId}.json`, dir)).catch(() => null) : null;
  Object.assign(S, {
    mapId, mapData, scenario, src: JSON.parse(srcText), savedText: srcText, builtText: srcText,
    undo: [], redo: [], selected: null, target: null, drag: null,
  });
  S.proj = createProjection(S.src.frame);
  S.hit = createHitTester(mapData);
  S.cam = fitCamera(mapSize());
  buildSvg();
  fillTargets();
  apply(S.cam);
  showSelection();
  refreshState();
  status(`${mapData.name ?? mapId}: ${mapData.provinces.length} provinces. ${S.helper ? "Local helper connected." : "Local helper not running: editing only."}`);
}

// ---------- drawing ----------

function buildSvg() {
  const { width, height } = S.proj;
  svg.innerHTML = `<rect x="0" y="0" width="${width}" height="${height}" fill="${PALETTE.sea}"/>
<g id="g-offmap"></g><g id="g-provinces"></g>
<path id="sel-outline" fill="none" stroke="${COLORS.select}" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
<g id="g-coast" fill="none" stroke="${COLORS.coast}" stroke-width="1.6" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"></g>
<g id="g-links" stroke="${COLORS.link}" stroke-width="0.8" stroke-opacity="0.55" vector-effect="non-scaling-stroke"></g>
<g id="g-seats" fill="${COLORS.seat}"></g>
<g id="g-labels" fill="${PALETTE.ink}" text-anchor="middle" paint-order="stroke" stroke="${PALETTE.parchment}" stroke-opacity="0.8" stroke-linejoin="round" pointer-events="none"></g>
<g id="g-handles"></g>`;
  drawShapes();
}

/** Provinces and off-map land as built (map.json): redrawn after each rebuild. */
function drawShapes() {
  const p = S.proj;
  const off = S.mapData.background?.offMap ?? {};
  $("g-offmap").innerHTML = Object.values(off).map((rings) =>
    `<path d="${ringsPath(rings, p)}" fill="${PALETTE.offMap}" fill-rule="evenodd" stroke="#c4bba5" stroke-width="0.8" vector-effect="non-scaling-stroke"/>`).join("");
  const colors = realmColors(S.scenario);
  $("g-provinces").innerHTML = S.mapData.provinces.filter((q) => q.polygon?.length).map((q) => {
    const c = /^#[0-9a-f]{6}$/i.test(colors[q.id] ?? "") ? colors[q.id] : PALETTE.neutral;
    return `<path data-province="${esc(q.id)}" d="${ringsPath(q.polygon, p)}" fill="${mixColor(c, PALETTE.parchment, 0.45)}" fill-rule="evenodd" stroke="${PALETTE.ink}" stroke-width="0.9" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  }).join("");
}

const refStr = (ref) => `${ref.kind}|${ref.owner}|${ref.i}`;
const parseRef = (s) => { const [kind, owner, i] = s.split("|"); return { kind, owner, i: Number(i) }; };

/** Seeds, coastline, seats and labels: redrawn on every edit and zoom (sizes are kept constant on screen). */
function drawEditable() {
  const p = S.proj, u = 1 / S.ppu, src = S.src;
  const xy = (pt) => p.toXY(pt[0], pt[1]);
  $("g-coast").innerHTML = Object.values(src.land).map((ring) => `<path d="${ringsPath([ring], p)}"/>`).join("");
  const seats = Object.fromEntries(S.mapData.provinces.map((q) => [q.id, xy([q.lon, q.lat])]));
  const colors = realmColors(S.scenario);
  const links = [], handles = [];
  for (const [pid, list] of Object.entries(src.extraSeeds)) {
    const sel = pid === S.selected;
    const fill = /^#[0-9a-f]{6}$/i.test(colors[pid] ?? "") ? colors[pid] : PALETTE.neutral;
    list.forEach((pt, i) => {
      const [x, y] = xy(pt), [sx, sy] = seats[pid] ?? [x, y];
      links.push(`<line x1="${n2(sx)}" y1="${n2(sy)}" x2="${n2(x)}" y2="${n2(y)}"${sel ? ' stroke-opacity="1" stroke-width="1.6"' : ""}/>`);
      handles.push(`<circle data-ref="${esc(refStr({ kind: "seed", owner: pid, i }))}" cx="${n2(x)}" cy="${n2(y)}" r="${n2((sel ? PX.seedSelected : PX.seed) * u)}" fill="${fill}" stroke="${sel ? COLORS.select : PALETTE.ink}" stroke-width="${n2((sel ? 2.5 : 1.2) * u)}"><title>${esc(nameOf(pid))}: extra seed</title></circle>`);
    });
  }
  for (const [name, list] of Object.entries(src.offMap)) {
    list.forEach((pt, i) => {
      const [x, y] = xy(pt), s = PX.offMap * u;
      handles.push(`<rect data-ref="${esc(refStr({ kind: "offmap", owner: name, i }))}" x="${n2(x - s / 2)}" y="${n2(y - s / 2)}" width="${n2(s)}" height="${n2(s)}" transform="rotate(45 ${n2(x)} ${n2(y)})" fill="${COLORS.offMap}" stroke="${PALETTE.ink}" stroke-width="${n2(u)}"><title>Off-map: ${esc(name)}</title></rect>`);
    });
  }
  const [vx, vy, vw, vh] = viewBoxOf(S.cam, mapSize(), boxSize());
  const coastInView = [];
  for (const [name, ring] of Object.entries(src.land)) {
    ring.forEach((pt, i) => {
      const [x, y] = xy(pt);
      if (x >= vx && x <= vx + vw && y >= vy && y <= vy + vh) coastInView.push([name, i, x, y]);
    });
  }
  const showCoast = coastInView.length <= COAST_HANDLES_MAX;
  $("coast-note").hidden = showCoast;
  for (const [name, i, x, y] of showCoast ? coastInView : []) {
    const s = PX.coast * u;
    handles.push(`<rect data-ref="${esc(refStr({ kind: "coast", owner: name, i }))}" x="${n2(x - s / 2)}" y="${n2(y - s / 2)}" width="${n2(s)}" height="${n2(s)}" fill="#fff" stroke="${COLORS.coast}" stroke-width="${n2(1.4 * u)}"><title>Coast: ${esc(name)} #${i}</title></rect>`);
  }
  $("g-links").innerHTML = links.join("");
  $("g-handles").innerHTML = handles.join("");
  $("g-seats").innerHTML = S.mapData.provinces.map((q) => {
    const [x, y] = seats[q.id];
    return `<circle cx="${n2(x)}" cy="${n2(y)}" r="${n2(PX.seat * u)}"><title>${esc(q.name)}: seat (map.json)</title></circle>`;
  }).join("");
  const labels = $("g-labels");
  labels.setAttribute("font-size", n2(PX.label * u));
  labels.setAttribute("stroke-width", n2(2.6 * u));
  labels.innerHTML = S.mapData.provinces.map((q) => {
    const [x, y] = seats[q.id];
    return `<text x="${n2(x)}" y="${n2(y - 6 * u)}">${esc(q.name)}</text>`;
  }).join("");
}

let frame = 0;
const redraw = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; drawEditable(); }); };

function apply(next) {
  const box = boxSize();
  S.cam = clampCamera(next, mapSize(), box);
  svg.setAttribute("viewBox", viewBoxOf(S.cam, mapSize(), box).map(n2).join(" "));
  const ppu = pxPerUnit(S.cam, mapSize(), box);
  if (ppu !== S.ppu) { S.ppu = ppu; drawEditable(); }
  else redraw(); // coast handles follow the visible area
}

// ---------- side panel ----------

function fillTargets() {
  const sel = $("seed-target");
  const provs = [...S.mapData.provinces].sort((a, b) => a.name.localeCompare(b.name));
  sel.innerHTML = `<option value="">Choose a province or an off-map area</option>
<optgroup label="Provinces">${provs.map((q) => `<option value="seed|${esc(q.id)}">${esc(q.name)}</option>`).join("")}</optgroup>
<optgroup label="Off-map land">${Object.keys(S.src.offMap).map((n) => `<option value="offmap|${esc(n)}">${esc(n)}</option>`).join("")}</optgroup>`;
}

function setTarget(value) {
  const [kind, owner] = value ? value.split("|") : [];
  S.target = kind ? { kind, owner } : null;
  $("seed-target").value = value || "";
}

function showSelection() {
  const pid = S.selected;
  $("sel-outline").setAttribute("d", pid ? ringsPath(S.mapData.provinces.find((q) => q.id === pid)?.polygon ?? [], S.proj) : "");
  if (!pid) {
    $("sel-name").textContent = "No province selected";
    $("sel-info").innerHTML = "Click a province in Move mode.";
    return;
  }
  const q = S.mapData.provinces.find((x) => x.id === pid);
  const seeds = (S.src.extraSeeds[pid] ?? []).length;
  const nb = q.neighbors.map((n) => `${esc(nameOf(n.id))}${n.link === "land" ? "" : ` (${esc(n.link)})`}`).join(", ");
  $("sel-name").textContent = q.name;
  $("sel-info").innerHTML = `<span class="muted">${esc(pid)} · seat ${esc(q.seat ?? "?")}</span><br>${seeds} extra seed${seeds === 1 ? "" : "s"}<br>Neighbours in map.json: ${nb}`;
}

function refreshState() {
  const text = formatSrc(S.src);
  $("dirty").hidden = text === S.savedText;
  $("undo").disabled = !S.undo.length || S.busy;
  $("redo").disabled = !S.redo.length || S.busy;
  $("rebuild").disabled = !S.helper || S.busy;
  $("docs").disabled = !S.helper || S.busy;
  $("helper-note").hidden = S.helper;
  if (text !== S.builtText) status("Edited: the shapes on the map are from the last build. Save & rebuild to see the new ones.");
}

function renderReport(out) {
  const el = $("report");
  if (!out.ok && out.stage === "check") {
    el.innerHTML = `<p class="bad">Not saved: the source has problems.</p><ul>${out.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`;
    return;
  }
  if (!out.ok && out.errors) { el.innerHTML = `<p class="bad">${out.errors.map(esc).join("<br>")}</p>`; return; }
  if (!out.ok) {
    el.innerHTML = `<p class="bad">Saved, but build_shapes.py failed.</p><details open><summary>Output</summary><pre>${esc(out.log ?? "")}</pre></details>`;
    return;
  }
  const r = out.report;
  const pair = (x) => `<li>${esc(nameOf(x.a))} — ${esc(nameOf(x.b))} <span class="muted">(${x.touchPx} px)</span></li>`;
  const mism = r.missing.length + r.extra.length + r.pixelOnly + r.vectorOnly + r.edgesOver + r.problems.length;
  el.innerHTML = `<p class="${mism ? "bad" : "ok"}">${mism ? `${mism} issue${mism === 1 ? "" : "s"} to fix` : "Shapes match the neighbour list"}</p>
${r.problems.length ? `<p><b>Problems</b></p><ul>${r.problems.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
<p><b>Linked in map.json but not touching:</b> ${r.missing.length}</p>${r.missing.length ? `<ul>${r.missing.map(pair).join("")}</ul>` : ""}
<p><b>Touching but not linked:</b> ${r.extra.length}</p>${r.extra.length ? `<ul>${r.extra.map(pair).join("")}</ul>` : ""}
<p class="muted">${r.sharedPairs} shared borders · ${r.pixelOnly + r.vectorOnly} border mismatches · ${r.edgesOver} edges used 3+ times · ${r.vertices} vertices · ${r.seeds} seeds</p>
<p>Map validator: <span class="${out.validate.ok ? "ok" : "bad"}">${out.validate.ok ? "passed" : "failed"}</span></p>
<details><summary>Tool output</summary><pre>${esc(out.buildLog)}\n${esc(out.validate.log)}</pre></details>
<p class="muted">Saved map/${esc(r.mapId)}/shapes_src.json and map.json. Run Regenerate docs before committing.</p>`;
}

// ---------- edits ----------

function commit(next) {
  if (next === S.src) return;
  S.undo.push(S.src);
  S.redo = [];
  S.src = next;
  redraw();
  showSelection();
  refreshState();
}

function undo() {
  if (!S.undo.length) return;
  S.redo.push(S.src);
  S.src = S.undo.pop();
  redraw(); showSelection(); refreshState();
}

function redo() {
  if (!S.redo.length) return;
  S.undo.push(S.src);
  S.src = S.redo.pop();
  redraw(); showSelection(); refreshState();
}

function clientToLonLat(x, y) {
  const m = svg.getScreenCTM();
  const pt = new DOMPoint(x, y).matrixTransform(m.inverse());
  return S.proj.toLonLat(pt.x, pt.y);
}

function tapAt(x, y) {
  const ll = clientToLonLat(x, y);
  if (S.mode === "move" || S.mode === "delete") {
    S.selected = S.hit(ll[0], ll[1]);
    if (S.selected) setTarget(`seed|${S.selected}`);
    redraw(); showSelection();
    return;
  }
  if (S.mode === "seed") {
    if (!S.target) { status("Choose where the seed goes: click a province in Move mode, or pick one in the side panel."); return; }
    commit(addSeed(S.src, S.target.kind, S.target.owner, ll).src);
    status(`Added a seed to ${S.target.kind === "seed" ? nameOf(S.target.owner) : `off-map ${S.target.owner}`} at ${n2(ll[0])}, ${n2(ll[1])}.`);
    return;
  }
  const near = nearestCoastSegment(S.src, ll, S.proj.kx);
  if (!near || near.dist * S.proj.unitsPerDegLat * S.ppu > PX.coastSnap) { status("Click closer to the coastline (dashed blue line)."); return; }
  commit(insertCoastPoint(S.src, near.owner, near.after, near.at).src);
  status(`Added a point to the ${near.owner} coastline.`);
}

function deleteAt(ref) {
  const r = removePoint(S.src, ref);
  if (r.error) { status(r.error); return; }
  commit(r.src);
  status("Point deleted.");
}

// ---------- input ----------

const gestures = createGestures();
let base = null;
const toLocal = ([x, y]) => { const r = svg.getBoundingClientRect(); return [x - r.left, y - r.top]; };

function onGesture(g) {
  if (!g) return;
  if (g.type === "tap") return tapAt(g.x, g.y);
  if (g.type === "end") { svg.classList.remove("panning"); return; }
  if (g.begin) { base = S.cam; svg.classList.add("panning"); }
  if (g.type === "pan") apply(panBy(base, mapSize(), boxSize(), g.to[0] - g.from[0], g.to[1] - g.from[1]));
  else apply(pinchCamera(base, mapSize(), boxSize(), g.from.map(toLocal), g.to.map(toLocal)));
}

svg.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !S.src || S.busy) return;
  const handle = /** @type {Element} */ (e.target).closest?.("[data-ref]");
  if (handle && !gestures.active() && !S.drag) {
    const ref = parseRef(handle.getAttribute("data-ref"));
    if (S.mode === "delete") { deleteAt(ref); return; }
    S.drag = { id: e.pointerId, ref, before: S.src };
    svg.setPointerCapture(e.pointerId);
    return;
  }
  onGesture(gestures.down(e.pointerId, e.clientX, e.clientY));
  try { svg.setPointerCapture(e.pointerId); } catch { /* gone */ }
});
svg.addEventListener("pointermove", (e) => {
  if (S.drag && e.pointerId === S.drag.id) {
    const ll = clientToLonLat(e.clientX, e.clientY);
    S.src = movePoint(S.src, S.drag.ref, ll);
    redraw();
    status(`${n2(ll[0])}, ${n2(ll[1])}`);
    return;
  }
  if (gestures.active()) { onGesture(gestures.move(e.pointerId, e.clientX, e.clientY)); return; }
  if (e.pointerType === "mouse" && S.hit) {
    const ll = clientToLonLat(e.clientX, e.clientY);
    const pid = S.hit(ll[0], ll[1]);
    if (formatSrc(S.src) === S.builtText) status(`${n2(ll[0])}, ${n2(ll[1])}${pid ? ` · ${nameOf(pid)}` : ""}`);
  }
});
function endDrag(e) {
  if (!S.drag || e.pointerId !== S.drag.id) return false;
  const { before } = S.drag;
  S.drag = null;
  if (S.src !== before) { S.undo.push(before); S.redo = []; }
  showSelection(); refreshState();
  return true;
}
svg.addEventListener("pointerup", (e) => { if (!endDrag(e)) onGesture(gestures.up(e.pointerId, e.clientX, e.clientY)); });
svg.addEventListener("pointercancel", (e) => { if (!endDrag(e)) onGesture(gestures.up(e.pointerId, e.clientX, e.clientY, true)); });
svg.addEventListener("wheel", (e) => {
  e.preventDefault();
  if (!S.src || gestures.mode() === "pan" || gestures.mode() === "pinch") return;
  const r = svg.getBoundingClientRect();
  apply(zoomAt(S.cam, mapSize(), boxSize(), wheelFactor(e), e.clientX - r.left, e.clientY - r.top));
}, { passive: false });
new ResizeObserver(() => { if (S.src) apply(S.cam); }).observe(svg);

function setMode(mode) {
  S.mode = mode;
  document.body.dataset.mode = mode;
  for (const b of document.querySelectorAll("[data-mode]")) if (b.tagName === "BUTTON") b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
}

document.querySelector(".bar").addEventListener("click", (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest("button[data-mode]");
  if (b) setMode(b.dataset.mode);
});
document.querySelector(".zoom").addEventListener("click", (e) => {
  const b = /** @type {HTMLElement} */ (e.target).closest("button[data-zoom]");
  if (!b || !S.src) return;
  const z = b.dataset.zoom;
  apply(z === "fit" ? fitCamera(mapSize()) : zoomAt(S.cam, mapSize(), boxSize(), z === "in" ? ZOOM_STEP : 1 / ZOOM_STEP));
});
$("undo").addEventListener("click", undo);
$("redo").addEventListener("click", redo);
$("seed-target").addEventListener("change", (e) => setTarget(/** @type {HTMLSelectElement} */ (e.target).value));
window.addEventListener("keydown", (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(/** @type {HTMLElement} */ (e.target).tagName) || !S.src) return;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.code === "KeyZ") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (ctrl && e.code === "KeyY") { e.preventDefault(); redo(); return; }
  if (ctrl || e.altKey) return;
  if (MODE_KEYS[e.code]) setMode(MODE_KEYS[e.code]);
  else if (e.code === "Home") apply(fitCamera(mapSize()));
  else if (e.key === "+" || e.key === "=") apply(zoomAt(S.cam, mapSize(), boxSize(), ZOOM_STEP));
  else if (e.key === "-") apply(zoomAt(S.cam, mapSize(), boxSize(), 1 / ZOOM_STEP));
  else if (e.code === "Escape") { S.selected = null; redraw(); showSelection(); }
});
window.addEventListener("beforeunload", (e) => { if (S.src && formatSrc(S.src) !== S.savedText) e.preventDefault(); });

// ---------- helper actions ----------

async function post(path, body) {
  const res = await fetch(new URL(path, location.origin), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return res.json();
}

async function rebuild() {
  const problems = checkSrc(S.src, ctx());
  if (problems.length) { renderReport({ ok: false, stage: "check", errors: problems }); status("Not saved: see the problems in the side panel."); return; }
  S.busy = true; refreshState();
  status("Saving and rebuilding (build_shapes.py, then validate_map.py): about 10 seconds…");
  try {
    const out = await post(`/api/shapes/${encodeURIComponent(S.mapId)}/rebuild`, { src: S.src });
    if (out.saved) S.savedText = formatSrc(S.src);
    renderReport(out);
    if (out.ok) {
      S.mapData = await getJson(new URL(`${S.mapId}/map.json`, MAP_ROOT));
      S.hit = createHitTester(S.mapData);
      S.builtText = S.savedText;
      drawShapes(); drawEditable(); showSelection();
      status("Rebuilt. The map shows the new shapes; the report is in the side panel.");
    } else status("The rebuild did not finish: see the side panel.");
  } catch (err) {
    status(`Rebuild failed: ${err.message}`);
  } finally {
    S.busy = false; refreshState();
  }
}

async function regenerateDocs() {
  S.busy = true; refreshState();
  status("Running build_docs.py…");
  try {
    const out = await post("/api/docs", {});
    status(out.ok ? "Docs regenerated. Review the changes with git, then commit." : "build_docs.py failed: see the side panel.");
    if (!out.ok) $("report").insertAdjacentHTML("afterbegin", `<p class="bad">build_docs.py failed</p><pre>${esc(out.log ?? out.errors ?? "")}</pre>`);
  } catch (err) {
    status(`build_docs.py failed: ${err.message}`);
  } finally {
    S.busy = false; refreshState();
  }
}

$("rebuild").addEventListener("click", rebuild);
$("docs").addEventListener("click", regenerateDocs);
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(formatSrc(S.src)); status(`Copied. Paste it over map/${S.mapId}/shapes_src.json, then run build_shapes.py ${S.mapId} --write.`); }
  catch { status("The browser refused the clipboard."); }
});
$("map-select").addEventListener("change", async (e) => {
  const next = /** @type {HTMLSelectElement} */ (e.target).value;
  if (formatSrc(S.src) !== S.savedText && !window.confirm("Discard unsaved changes?")) { e.target.value = S.mapId; return; }
  await loadMap(next).catch((err) => status(err.message));
});

// ---------- start ----------

async function start() {
  const maps = await findHelper();
  S.helper = !!maps;
  S.maps = maps ?? [{ id: params.get("map") ?? "europe_full", scenarios: params.get("scenario") ? [params.get("scenario")] : [] }];
  $("map-select").innerHTML = S.maps.map((m) => `<option value="${esc(m.id)}">${esc(m.id)}</option>`).join("");
  const first = S.maps.find((m) => m.id === params.get("map")) ?? S.maps[0];
  $("map-select").value = first.id;
  setMode("move");
  await loadMap(first.id);
}

start().catch((err) => { status(`The editor failed to start: ${err.message}`); console.error(err); });
