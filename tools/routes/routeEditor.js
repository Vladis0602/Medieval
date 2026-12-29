// Route editor (D-278): redraw the roads, coast roads, sea routes and lanes of a map by hand, in map.html. It draws on a
// layer of its own above the map and changes nothing: "Copy changes" gives a text for tools/apply_routes.py.
// The edits: routeModel.js; the rules they are checked against: rules.js.

import { esc } from "../../ui/html.js";
import { linePath } from "../../ui/map/armies.js";
import { createProjection, frameOf } from "../../ui/map/projection.js";
import { round3, samePoint } from "./lines.js";
import { shoreCorners } from "./land.js";
import { createRules } from "./rules.js";
import { addBend, dropBend, exportEdits, fitEdits, linesOf, mapWith, moveBend, movePort, partNear, partsAt, partsOf, portIndex, realEdits, takeUp, THIN_KM } from "./routeModel.js";

const NS = "http://www.w3.org/2000/svg";
/** Sizes on screen, px. */
const SIZE = { bend: 6, middle: 3.5, port: 8, hit: 13, hitTouch: 22, gap: 15, middleGap: 42, reach: 14 };
/** How often a line is checked while it is dragged, ms: a long lane takes a while. */
const CHECK_MS = 150;
/** Two clicks on a dot within this take it out, ms. */
const TWICE_MS = 400;
const KIND = { road: "Road", coast: "Coast road to the port", sea: "Sea route from the port", lane: "Sea lane" };
const MORE_THIN = [3, 7, 15, 30];
const MOST_UNDO = 100;

const saved = (id) => `rc-routes-${id}`;
const load = (id) => { try { return JSON.parse(localStorage.getItem(saved(id)) ?? "{}"); } catch { return {}; } };
const keep = (id, edits) => { try { localStorage.setItem(saved(id), JSON.stringify(edits)); } catch { /* no storage here: the edits live as long as the page */ } };

/**
 * @param {{container: HTMLElement, card: HTMLElement, mapData: any, map: () => any, onDone: () => void}} opts
 *   container: the map's box; card: where the buttons go; map: the mounted map (ui/map/mapView.js)
 */
export function createRouteEditor({ container, card, mapData, map, onDone }) {
  const proj = createProjection(frameOf(mapData)), rules = createRules(mapData), cornersOf = shoreCorners(mapData), base = partsOf(mapData);
  let edits = fitEdits(mapData, load(mapData.id)), parts = partsOf(mapData, edits);
  /** @type {null|import("./routeModel.js").Draft} */
  let draft = null;
  let active = -1; // the bend last touched
  let together = true, thin = 0, copied = "";
  /** @type {{edits: any, id: string|null}[]} */
  let past = [];
  /** @type {null|{pointer: number, i: number, before: any, parts: any, port: string|null, corners: any[], moved: boolean}} */
  let drag = null;
  let bad = new Map(); // the problems of every redrawn part
  let tapped = { i: -1, at: 0 }; // a dot clicked twice goes
  let checkedAt = 0, on = false, frame = 0;

  const layer = /** @type {SVGSVGElement} */ (document.createElementNS(NS, "svg"));
  layer.setAttribute("class", "route-layer");
  const toMap = (e) => { const r = container.getBoundingClientRect(), [x, y, w, h] = map().view(); return proj.toLonLat(x + (e.clientX - r.left) / r.width * w, y + (e.clientY - r.top) / r.height * h); };
  const ppu = () => container.clientWidth / map().view()[2];
  const xy = (p) => proj.toXY(p[0], p[1]);

  /** Work out what the redrawn parts break; `ids`: only these. */
  function check(ids = Object.keys(edits)) {
    checkedAt = performance.now();
    for (const id of ids) bad.set(id, rules.problems(id, parts));
    for (const id of bad.keys()) if (!edits[id]) bad.delete(id);
  }
  /** The routes that may have changed for the better or worse with these. */
  const beside = (ids) => { const places = new Set(ids.flatMap((id) => [parts.get(id).a, parts.get(id).b])); return Object.keys(edits).filter((id) => ids.includes(id) || places.has(parts.get(id).a) || places.has(parts.get(id).b)); };
  function setEdits(next, done = true) {
    const ids = [...new Set([...Object.keys(next), ...Object.keys(edits)])].filter((id) => next[id] !== edits[id]);
    edits = done ? realEdits(mapData, next) : next;
    parts = partsOf(mapData, edits);
    copied = "";
    if (done) { check(); keep(mapData.id, edits); } else if (performance.now() - checkedAt > CHECK_MS) check(beside(ids));
  }
  const remember = (before) => { past = [...past.slice(1 - MOST_UNDO), { edits: before, id: draft?.id ?? null }]; };

  /** Take up a part with as few points as its rules bear. */
  function pickUp(id) {
    for (const km of [THIN_KM, 0.4, 0]) {
      draft = takeUp(parts, id, km);
      const lines = linesOf(parts, draft, together), now = partsOf(mapData, { ...edits, ...lines });
      if (Object.keys(lines).every((x) => rules.problems(x, now).every((t) => bad.get(x)?.includes(t)))) break;
    }
  }
  function choose(id) {
    active = -1; thin = 0; copied = "";
    if (id) pickUp(id); else draft = null;
    render();
  }
  function change(next, before = edits) {
    if (!draft) return;
    remember(before);
    draft = next;
    setEdits({ ...edits, ...linesOf(parts, draft, together) });
    render();
  }

  // ---- What is drawn ----
  const line = (pts, cls) => `<path class="${cls}" d="${linePath(pts.map(xy))}" vector-effect="non-scaling-stroke"/>`;
  function handles(part, k) {
    const pts = draft.line, port = portIndex({ ...part, line: pts }), r = (px) => (px / k).toFixed(3), out = [], hit = matchMedia("(pointer: coarse)").matches ? SIZE.hitTouch : SIZE.hit;
    const knob = (p, cls, size, data) => { const [x, y] = xy(p); return `<g ${data}><circle class="hit" cx="${x}" cy="${y}" r="${r(hit)}"/><circle class="${cls}" cx="${x}" cy="${y}" r="${r(size)}" vector-effect="non-scaling-stroke"/></g>`; };
    let last = null;
    pts.forEach((p, i) => {
      const at = xy(p), end = i === 0 || i === pts.length - 1, far = !last || Math.hypot(at[0] - last.at[0], at[1] - last.at[1]) * k;
      if (end && i !== port) { last = { at, i }; return; }
      if (!end && far !== true && far < SIZE.gap && i !== active) return; // too near to the last one: zoom in for it
      last = { at, i };
      out.push(knob(p, i === port ? "port" : `bend${i === active ? " is-active" : ""}`, i === port ? SIZE.port : SIZE.bend, `data-i="${i}"`));
    });
    if (!drag) for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [xy(pts[i]), xy(pts[i + 1])];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) * k > SIZE.middleGap) out.unshift(knob([(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2], "middle", SIZE.middle, `data-mid="${i}"`));
    }
    return out.join("");
  }
  function draw() {
    if (!on) return;
    const [x, y, w, h] = map().view();
    layer.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    const state = (id) => (bad.get(id)?.length ? " is-bad" : ""), part = draft && parts.get(draft.id);
    layer.innerHTML = Object.keys(edits).filter((id) => id !== draft?.id).map((id) => line(parts.get(id).line, "back") + line(parts.get(id).line, `changed${state(id)}`)).join("") +
      (part ? line(draft.line, "back") + line(draft.line, `chosen${state(draft.id)}`) + handles(part, ppu()) : "");
  }
  const drawSoon = () => { frame ||= requestAnimationFrame(() => { frame = 0; draw(); }); };

  // ---- The card ----
  const button = (act, text, off = false, kind = "btn-secondary") => `<button type="button" class="btn ${kind}" data-act="${act}"${off ? " disabled" : ""}>${text}</button>`;
  const wrongList = (id) => `<ul class="route-wrong">${bad.get(id).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  function partCard() {
    const part = parts.get(draft.id), wrong = bad.get(draft.id)?.length, along = draft.along.map((f) => parts.get(f.id));
    const names = [...new Set(along.map((p) => rules.title(p)))];
    return `<h2>${esc(rules.title(part))}</h2><p class="muted">${KIND[part.kind]}${edits[part.id] ? ", redrawn" : ""}</p>
${wrong ? `<p class="bad-text">This breaks a rule of the map:</p>${wrongList(draft.id)}` : edits[part.id] ? "<p>Keeps every rule.</p>" : ""}
<details${matchMedia("(max-width: 620px)").matches ? "" : " open"}><summary>How to redraw it</summary><p>Drag a dot to move the line. Drag a small dot between two others for a new bend; double-click a dot to remove it.${portIndex(part) >= 0 ? " Drag the large dot to move the port along its shore; the length of its coast road changes with it." : ""}</p></details>
${names.length ? `<label class="route-along"><input type="checkbox" data-together${together ? " checked" : ""}> Move the shared stretch together with ${esc(names.slice(0, 3).join(", "))}${names.length > 3 ? ` and ${names.length - 3} more` : ""}</label>` : ""}
<div class="route-acts">${button("undo", "Undo", !past.length)}${button("drop", "Remove bend", active <= 0 || active >= draft.line.length - 1)}${button("thin", "Fewer bends", draft.line.length < 3)}${button("reset", "Reset this route", !edits[part.id])}${button("back", "Back to the list", false, "btn-primary")}</div>`;
  }
  function listCard() {
    const ids = Object.keys(edits), wrong = ids.filter((id) => bad.get(id)?.length).length;
    return `<h2>Edit routes</h2><p>Click a road, a sea route or a lane on the map to redraw it. The map itself stays as it is until your changes are added.</p>
${ids.length ? `<p>${ids.length} ${ids.length === 1 ? "line" : "lines"} redrawn${wrong ? `, <span class="bad-text">${wrong} breaking a rule</span>` : ""}:</p><ul class="route-list">${ids.map((id) => `<li><button type="button" class="link${bad.get(id)?.length ? " bad-text" : ""}" data-go="${esc(id)}">${esc(rules.title(parts.get(id)))}</button></li>`).join("")}</ul>` : ""}
<div class="route-acts">${button("copy", "Copy changes", !ids.length, "btn-primary")}${button("undo", "Undo", !past.length)}${button("clear", "Reset all", !ids.length)}${button("done", "Done")}</div>
${copied ? `<p role="status">${esc(copied)}</p><textarea class="route-text" readonly rows="4" aria-label="Your changes as text">${esc(JSON.stringify(exportEdits(mapData, edits)))}</textarea>` : ""}`;
  }
  function render() {
    if (!on) return;
    card.hidden = false;
    card.innerHTML = draft ? partCard() : listCard();
    drawSoon();
  }

  async function copy() {
    const text = JSON.stringify(exportEdits(mapData, edits)), wrong = [...bad.values()].some((t) => t.length);
    let ok = true;
    try { await navigator.clipboard.writeText(text); } catch { ok = false; }
    copied = `${ok ? "Copied. Paste it to Claude in the chat." : "Select this text, copy it and paste it to Claude in the chat."}${wrong ? " Red routes break a rule and can't be added like this." : ""}`;
    render();
    if (!ok) card.querySelector("textarea")?.select();
  }
  function undo() {
    const last = past.at(-1);
    if (!last) return;
    past = past.slice(0, -1);
    setEdits(last.edits);
    choose(draft && last.id ? last.id : null);
  }
  function reset() {
    remember(edits);
    const { [draft.id]: _, ...rest } = edits, port = [parts.get(draft.id).a, parts.get(draft.id).b].find((p) => p.startsWith("port:"));
    // a port has one place: when that moved, all its lines go back
    const was = port && partsAt(base, port).map((p) => p.id), moved = port && !samePoint(parts.get(draft.id).line[portIndex(parts.get(draft.id))], base.get(draft.id).line[portIndex(base.get(draft.id))]);
    setEdits(moved ? Object.fromEntries(Object.entries(rest).filter(([id]) => !was.includes(id))) : rest);
    choose(draft.id);
  }
  function fewer() {
    const before = draft.line.length, now = thin;
    let next = draft;
    for (thin = now; thin < MORE_THIN.length && next.line.length === before; thin++) next = takeUp(partsOf(mapData, { ...edits, ...linesOf(parts, draft, together) }), draft.id, MORE_THIN[thin]);
    active = -1;
    if (next.line.length < before) change(next); else render();
  }
  const drop = () => { if (!draft || active <= 0 || active >= draft.line.length - 1) return; const next = dropBend(parts, draft, active); active = -1; change(next); };
  const acts = {
    undo, drop, reset, copy, thin: fewer, back: () => choose(null), done: finish,
    clear: () => { remember(edits); setEdits({}); choose(null); },
  };

  // ---- Dragging ----
  const handleAt = (e) => { const g = e.target.closest?.("g"); return g?.dataset.i !== undefined ? { i: Number(g.dataset.i) } : g?.dataset.mid !== undefined ? { mid: Number(g.dataset.mid) } : null; };
  function down(e) {
    const h = handleAt(e);
    if (!h || e.button !== 0 || !draft) return;
    e.preventDefault();
    const before = edits, part = parts.get(draft.id);
    if (h.mid !== undefined) { draft = addBend(parts, draft, h.mid, toMap(e)); h.i = h.mid + 1; }
    active = h.i;
    const port = h.mid === undefined && h.i === portIndex({ ...part, line: draft.line }) ? [part.a, part.b].find((p) => p.startsWith("port:")) : null;
    drag = { pointer: e.pointerId, i: h.i, before, parts, port, corners: port ? cornersOf(part.key.split("|")[0]) : [], moved: h.mid !== undefined };
    layer.setPointerCapture(e.pointerId);
    render();
  }
  function move(e) {
    if (drag?.pointer !== e.pointerId) return;
    const at = toMap(e);
    drag.moved = true;
    if (drag.port) {
      const [px, py] = xy(at), near = drag.corners.reduce((best, c) => { const [x, y] = xy(c), d = Math.hypot(x - px, y - py); return d < best.d ? { c, d } : best; }, { c: null, d: Infinity }).c;
      if (!near) return;
      const lines = movePort(drag.parts, drag.port, round3(near));
      draft = { ...draft, line: lines[draft.id], along: [] };
      active = portIndex({ ...parts.get(draft.id), line: draft.line });
      setEdits({ ...drag.before, ...lines }, false);
    } else {
      draft = moveBend(draft, drag.i, at);
      setEdits({ ...edits, ...linesOf(parts, draft, together) }, false);
    }
    drawSoon();
  }
  function up(e) {
    if (drag?.pointer !== e.pointerId) return;
    const { before, moved, port, i } = drag, id = draft.id, twice = !moved && tapped.i === i && performance.now() - tapped.at < TWICE_MS;
    drag = null;
    tapped = moved ? { i: -1, at: 0 } : { i, at: performance.now() };
    if (twice) { active = i; drop(); return; }
    if (moved && edits !== before) { remember(before); setEdits(edits); if (port) pickUp(id); }
    render();
  }
  layer.addEventListener("pointerdown", down);
  layer.addEventListener("pointermove", move);
  layer.addEventListener("pointerup", up);
  layer.addEventListener("pointercancel", up);
  const takeOut = (e) => { const h = handleAt(e); if (h?.i === undefined || drag) return; e.preventDefault(); active = h.i; drop(); };
  layer.addEventListener("contextmenu", takeOut);
  layer.addEventListener("wheel", (e) => { e.preventDefault(); map().svg.dispatchEvent(new WheelEvent("wheel", e)); }, { passive: false });
  const onCard = (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act, go = e.target.closest("[data-go]")?.dataset.go;
    if (act) acts[act]?.();
    if (go) { choose(go); showPart(go); }
  };
  const onTogether = (e) => { if (e.target.matches("[data-together]")) { together = e.target.checked; render(); } };
  function onKey(e) {
    if (e.target.closest?.("input, select, textarea")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); } else if ((e.key === "Delete" || e.key === "Backspace") && draft) { e.preventDefault(); drop(); } else if (e.key === "Escape" && draft) choose(null);
  }
  /** Bring a line into view. */
  function showPart(id) { const pts = parts.get(id).line, [x, y] = xy(pts[Math.floor(pts.length / 2)]); map().lookAt(x, y); }

  function stop() {
    on = false; drag = null; draft = null;
    layer.remove(); card.hidden = true; card.innerHTML = "";
    card.removeEventListener("click", onCard); card.removeEventListener("change", onTogether);
    removeEventListener("keydown", onKey);
  }
  function finish() { stop(); onDone(); }
  return {
    start() {
      on = true;
      container.querySelector(".map-controls").before(layer);
      card.addEventListener("click", onCard); card.addEventListener("change", onTogether);
      addEventListener("keydown", onKey);
      check();
      render();
    },
    stop, finish,
    active: () => on,
    /** The map moved. */
    follow: draw,
    /** A click on the map: the route there. @param {{x: number, y: number}} at  on screen */
    tap({ x, y }) { const kmPx = 111.2 / proj.unitsPerDegLat / ppu(); choose(partNear(parts, toMap({ clientX: x, clientY: y }), SIZE.reach * kmPx)); },
    /** The map as it would look. */
    mapData: () => mapWith(mapData, edits),
    edited: () => Object.keys(edits).length > 0,
  };
}
