// Small helpers for the land of a random map, all on a grid of cells (index = row * columns + column).
// Only + - * / and square roots: the same seed gives the same map in every browser.

/** The four cells beside a cell. @param {{columns: number, rows: number}} size */
export function neighboursOf(size) {
  const { columns, rows } = size;
  return Array.from({ length: columns * rows }, (_, i) => {
    const x = i % columns, y = (i - x) / columns, out = [];
    if (x > 0) out.push(i - 1);
    if (x < columns - 1) out.push(i + 1);
    if (y > 0) out.push(i - columns);
    if (y < rows - 1) out.push(i + columns);
    return out;
  });
}

const ease = (t) => t * t * (3 - 2 * t);

/**
 * Smooth random hills and valleys, about -1 to 1, in several sizes on top of each other.
 * @param {import("../../engine/rng.js").Rng} rng
 * @param {{columns: number, rows: number}} size
 * @param {{wave: number, octaves?: number}} o  wave: cells from one hill to the next
 */
export function noise(rng, { columns, rows }, { wave, octaves = 4 }) {
  const out = new Float64Array(columns * rows);
  let strength = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const w = Math.max(2, wave / 2 ** o), gx = Math.ceil(columns / w) + 2, gy = Math.ceil(rows / w) + 2;
    const at = Array.from({ length: gx * gy }, () => rng.range(-1, 1));
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const u = x / w, v = y / w, i = Math.floor(u), j = Math.floor(v), s = ease(u - i), t = ease(v - j);
      const top = at[j * gx + i] * (1 - s) + at[j * gx + i + 1] * s, low = at[(j + 1) * gx + i] * (1 - s) + at[(j + 1) * gx + i + 1] * s;
      out[y * columns + x] += strength * (top * (1 - t) + low * t);
    }
    total += strength;
    strength *= 0.55;
  }
  return out.map((v) => (v * 1.8) / total);
}

/** Connected pieces of the cells that pass the test, the biggest first. @returns {number[][]} */
export function pieces(beside, test) {
  const seen = new Uint8Array(beside.length), out = [];
  for (let start = 0; start < beside.length; start++) {
    if (seen[start] || !test(start)) continue;
    const piece = [start];
    seen[start] = 1;
    for (let k = 0; k < piece.length; k++) for (const n of beside[piece[k]]) if (!seen[n] && test(n)) { seen[n] = 1; piece.push(n); }
    out.push(piece);
  }
  return out.sort((a, b) => b.length - a.length || a[0] - b[0]);
}

/**
 * Share cells out to the start they are nearest to, by the cost of the way there.
 * @param {number[][]} beside
 * @param {number[]} starts
 * @param {(cell: number) => number} cost  Infinity: no way through
 * @returns {{owner: Int16Array, way: Float64Array}}  owner -1: out of reach
 */
export function spread(beside, starts, cost) {
  const owner = new Int16Array(beside.length).fill(-1), way = new Float64Array(beside.length).fill(Infinity);
  const heap = [];
  const push = (d, c) => {
    let i = heap.length;
    heap.push([d, c]);
    while (i > 0) { const up = (i - 1) >> 1; if (heap[up][0] <= d) break; heap[i] = heap[up]; i = up; }
    heap[i] = [d, c];
  };
  const pop = () => {
    const first = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k += 1;
        if (heap[k][0] >= last[0]) break;
        heap[i] = heap[k]; i = k;
      }
      heap[i] = last;
    }
    return first;
  };
  starts.forEach((c, k) => { way[c] = 0; owner[c] = k; push(0, c); });
  while (heap.length) {
    const [d, c] = pop();
    if (d > way[c]) continue;
    for (const n of beside[c]) {
      const to = d + cost(n);
      if (to < way[n]) { way[n] = to; owner[n] = owner[c]; push(to, n); }
    }
  }
  return { owner, way };
}
