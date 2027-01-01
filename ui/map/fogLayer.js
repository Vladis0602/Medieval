// The fog of war on the map (D-334): a canvas between the base map and the armies. Foreign land is dark;
// every town, army, fleet and fort lights a circle as far as it sees, in forest, marsh and mountains
// half as far. It moves with the marching armies, so it has a layer of its own: the base map stays untouched (D-083).
// The sea is dark too (D-336): a band along every shore of the player's side is light, and the circles of ships and
// towns. A port icon lies half on land and half at sea: it is dark or light as a whole, as the sea there is.
// For a selected army or fleet it draws how far that one sees and, dashed, how far it counts.

import { coastOf, coverIn, foggedLand, seaInSight, shoreWatch } from "../../engine/index.js";
import { ringsPath } from "./geometry.js";
import { PALETTE } from "./mapSvg.js";
import { PORT_MARK } from "./ports.js";

const KM_PER_DEG = 111.2;
/** From this share of its radius a circle of light fades out. */
const SOFT = 0.86;
/** While armies march it is drawn anew this often at most (real time). */
const EVERY_MS = 120;
/** Points along a shore lie this near to each other (km): their circles make the band. */
const SHORE_STEP_KM = 24;
/** The band fades out in steps: [share of its width, how much of the dark goes]. */
const FADE = [[1, 0.25], [0.95, 0.35], [0.9, 0.5], [0.85, 1]];
const HATCH = { gap: 9, width: 1.3, alpha: 0.24 };

/**
 * The circle around an eye on the map: an ellipse, as the map is a little stretched in the north.
 * @param {{proj: import("./projection.js").Projection}} model
 * @param {{lat: number, lon: number, cos: number}} eye
 * @param {number} km
 * @returns {{x: number, y: number, rx: number, ry: number}} in map units
 */
export function ringOf({ proj }, { lat, lon, cos }, km) {
  const [x, y] = proj.toXY(lon, lat), ry = (km / KM_PER_DEG) * proj.unitsPerDegLat;
  return { x, y, rx: (ry * proj.kx) / cos, ry };
}

/** What the picture of the fog depends on, rounded so that it changes only when one would see it. */
export const fogKey = (fogged, eyes, marked, thin, shores = []) => `${thin}|${fogged.join()}|${shores.join()}|${eyes.map((e) => `${e.lat.toFixed(2)},${e.lon.toFixed(2)},${Math.round(e.km)}`).join(";")}|${[...marked].join()}`;

/** Points along the shore of a province, near enough to each other to draw a band. @returns {{lat: number, lon: number, cos: number}[]} */
export function shorePoints(world, pid) {
  const out = [];
  for (const [p, q] of coastOf(world, pid)?.parts ?? []) {
    const cos = Math.cos((p[1] * Math.PI) / 180), km = Math.hypot((q[0] - p[0]) * cos, q[1] - p[1]) * KM_PER_DEG;
    for (let i = 0, n = Math.ceil(km / SHORE_STEP_KM); i < n; i++) out.push({ lon: p[0] + ((q[0] - p[0]) * i) / n, lat: p[1] + ((q[1] - p[1]) * i) / n, cos });
  }
  // Short edges give more points than needed: keep those that lie apart.
  const kept = [];
  for (const s of out) if (!kept.some((k) => Math.hypot((k.lon - s.lon) * s.cos, k.lat - s.lat) * KM_PER_DEG < SHORE_STEP_KM * 0.6)) kept.push(s);
  return kept;
}

/** One square of the hatching, which repeats. Only for the map modes whose colours a shade would falsify (D-341). */
function hatching(el) {
  const g = HATCH.gap, c = (Object.assign(el, { width: g, height: g })).getContext("2d");
  Object.assign(c, { strokeStyle: "#11141a", lineWidth: HATCH.width });
  for (const d of [0, g, 2 * g]) { c.moveTo(d + 1, -1); c.lineTo(d - g - 1, g + 1); }
  c.stroke();
  return el;
}

/**
 * @param {{model: any, world: any, rules: any, ports: () => {x: number, y: number}[]}} ctx  ports: the port icons as drawn now
 */
export function createFogLayer({ model, world, rules, ports }) {
  const el = document.createElement("canvas");
  el.className = "map-fog";
  const ctx = /** @type {CanvasRenderingContext2D} */ (el.getContext("2d"));
  const shapes = Object.fromEntries(model.provinces.map((p) => [p.id, ringsPath(p.polygon, model.proj)]));
  const canvas = () => document.createElement("canvas");
  const tile = hatching(canvas());
  // Land with cover has a picture of its own: the same eye sees less far into it than over open country and the sea.
  const parts = [{ cover: 1, sea: true, land: canvas(), lit: canvas() }, { cover: rules?.terrain.vision.cover.factor ?? 1, sea: false, land: canvas(), lit: canvas() }];
  const { width, height } = model.proj;
  // All that isn't land: the whole map with the land cut out of it.
  const seaPath = new Path2D(`M0 0H${width}V${height}H0Z${Object.values(shapes).join("")}${Object.values(model.mapData.background?.offMap ?? {}).map((rings) => ringsPath(rings, model.proj)).join("")}`);
  const shoreOf = new Map();
  const shoreAt = (pid) => shoreOf.get(pid) ?? shoreOf.set(pid, shorePoints(world, pid).map((s) => ringOf(model, s, rules.terrain.vision.shore))).get(pid);
  const factor = Object.fromEntries(world.provinceIds.map((pid) => [pid, rules ? coverIn(rules, world, pid) : 1]));
  let view = null, area = null, thin = false, marked = new Set();
  let landKey = "", drawnKey = "", drawnAt = -Infinity, timer = 0, paths = null, pathsKey = null;

  /** The dark land itself, drawn anew only when the camera or the land out of sight changes. */
  function drawLand(fogged, shores, scale) {
    const key = `${area.join()}|${el.width}x${el.height}|${thin}|${fogged.join()}|${shores.join()}`;
    if (key === landKey) return;
    landKey = key;
    if (pathsKey !== fogged.join()) {
      pathsKey = fogged.join();
      paths = parts.map(({ sea }) => new Path2D(fogged.filter((pid) => (factor[pid] === 1) === sea).map((pid) => shapes[pid]).join("")));
    }
    parts.forEach(({ land, sea }, i) => {
      Object.assign(land, { width: el.width, height: el.height }); // clears it too
      const c = land.getContext("2d");
      c.setTransform(scale, 0, 0, scale, -area[0] * scale, -area[1] * scale);
      // The hatching is fixed to the land, so that it doesn't swim when the map is moved.
      const hatch = c.createPattern(tile, "repeat");
      hatch.setTransform(new DOMMatrix([1 / scale, 0, 0, 1 / scale, 0, 0]));
      const darken = (path, fog, lines) => {
        Object.assign(c, thin ? { globalAlpha: lines, fillStyle: hatch } : { globalAlpha: fog, fillStyle: PALETTE.fog });
        c.fill(path, "evenodd");
      };
      // The sea first: the light of the shores is cut out of it alone, not of the land.
      if (sea) { darken(seaPath, PALETTE.seaFogShare, HATCH.alpha * 0.6); lightShores(c, shores); }
      darken(paths[i], PALETTE.fogShare, HATCH.alpha);
    });
  }

  /** The light band along these provinces' shores; `c` draws in map units. */
  function lightShores(c, shores) {
    const at = shores.flatMap(shoreAt).filter(onScreen);
    c.globalCompositeOperation = "destination-out";
    c.fillStyle = "#000";
    for (const [share, gone] of FADE) {
      c.globalAlpha = gone;
      c.beginPath();
      for (const { x, y, rx, ry } of at) { c.moveTo(x + rx * share, y); c.ellipse(x, y, rx * share, ry * share, 0, 0, 2 * Math.PI); }
      c.fill();
    }
    c.globalCompositeOperation = "source-over";
  }

  /** The port icons, dark or light as a whole. */
  function wholePorts(shores, scale) {
    const r = PORT_MARK.radius + 1;
    for (const p of ports()) {
      const x = (p.x - area[0]) * scale, y = (p.y - area[1]) * scale;
      if (x < -r || y < -r || x > el.width + r || y > el.height + r) continue;
      const [lon, lat] = model.proj.toLonLat(p.x, p.y);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#000";
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      if (thin || seaInSight(rules, world, view, { lat, lon }, shores)) continue;
      Object.assign(ctx, { globalAlpha: PALETTE.fogShare, fillStyle: PALETTE.fog });
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const onScreen = ({ x, y, rx, ry }) => x + rx > area[0] && x - rx < area[0] + area[2] && y + ry > area[1] && y - ry < area[1] + area[3];

  function light(c, { x, y, rx, ry }, scale) {
    c.setTransform(rx * scale, 0, 0, ry * scale, (x - area[0]) * scale, (y - area[1]) * scale);
    const g = c.createRadialGradient(0, 0, SOFT, 0, 0, 1);
    g.addColorStop(0, "#000");
    g.addColorStop(1, "#0000");
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 1, 0, 2 * Math.PI);
    c.fill();
  }

  /** Two rings around the selected: as far as it sees, and as far as it counts. */
  function rings(eyes, scale) {
    for (const e of eyes.filter((x) => marked.has(x.id))) {
      for (const [km, dash] of [[e.km, []], ...(e.count < e.km ? [[e.count, [7, 6]]] : [])]) {
        const r = ringOf(model, e, km);
        for (const [color, width] of [["rgba(59,47,30,.55)", 3.4], [PALETTE.hover, 1.6]]) {
          Object.assign(ctx, { strokeStyle: color, lineWidth: width });
          ctx.setLineDash(dash);
          ctx.beginPath();
          ctx.ellipse((r.x - area[0]) * scale, (r.y - area[1]) * scale, r.rx * scale, r.ry * scale, 0, 0, 2 * Math.PI);
          ctx.stroke();
        }
      }
    }
    ctx.setLineDash([]);
  }

  function draw() {
    clearTimeout(timer);
    timer = 0;
    if (!view || !area || !el.width) return;
    const fogged = foggedLand(world, view), eyes = view.eyes ?? [], shores = shoreWatch(world, view);
    const key = `${area.join()}|${el.width}x${el.height}|${fogKey(fogged, eyes, marked, thin, shores)}|${ports().length}`;
    if (key === drawnKey) return;
    drawnKey = key;
    drawnAt = performance.now();
    const scale = el.width / area[2];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.width, el.height);
    if (fogged.length) {
      drawLand(fogged, shores, scale);
      for (const { cover, land, lit } of parts) {
        Object.assign(lit, { width: el.width, height: el.height });
        const c = lit.getContext("2d");
        c.drawImage(land, 0, 0);
        c.globalCompositeOperation = "destination-out";
        for (const e of eyes) { const r = ringOf(model, e, e.km * cover); if (onScreen(r)) light(c, r, scale); }
        ctx.drawImage(lit, 0, 0);
      }
      wholePorts(shores, scale);
    }
    rings(eyes, scale);
  }

  /** At once after a pause, else a moment later: armies move a little with every frame. */
  const soon = () => {
    if (timer) return;
    const wait = EVERY_MS - (performance.now() - drawnAt);
    if (wait <= 0) draw(); else timer = window.setTimeout(draw, wait);
  };

  return {
    el,
    /** A new view of the state. */
    update(next) { view = next; soon(); },
    /** The stretch of the map the layers show, and their size in CSS px. @param {number[]} next  [x, y, width, height] in map units */
    setArea(next, width, height) {
      const w = Math.round(width), h = Math.round(height);
      if (el.width !== w || el.height !== h) Object.assign(el, { width: w, height: h });
      area = next;
      draw();
    },
    /** In the map modes whose colours carry a meaning only the hatching is drawn. */
    setThin(on) { thin = on; draw(); },
    /** The selected armies or fleet. @param {Iterable<string>} ids */
    mark(ids) { marked = new Set(ids); draw(); },
  };
}
