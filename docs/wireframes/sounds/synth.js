// Eight sounds for the game, made in code (a trial, not in the game). Pure: numbers in, samples out, so a test can
// measure them without a loudspeaker. Every instrument adds its voice to the array `o`, from second `at` on.
{
  const SR = 44100, TAU = Math.PI * 2;
  const noiseOf = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; };
  /** The frequency of a note: "D4", "F#3", "Bb4". */
  const hz = (n) => { const [, l, s, o] = /^([A-G])([#b]?)(\d)$/.exec(n); return 440 * 2 ** (({ C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[l] + (s === "#" ? 1 : s === "b" ? -1 : 0)) / 12 + Number(o) - 4); };
  const each = (o, at, secs, f) => { const a = Math.round(at * SR), n = Math.min(o.length - a, Math.round(secs * SR)); for (let i = 0; i < n; i++) o[a + i] += f(i / SR, i); };

  /** A cast bell: its partials are not whole multiples, the hum an octave below rings longest. */
  function bell(o, at, note, gain, ring = 1) {
    const f = hz(note), P = [[0.5, 0.3, 2.6], [1, 0.5, 1.7], [1.19, 0.32, 1.3], [1.5, 0.16, 1], [2, 0.5, 0.9], [2.51, 0.12, 0.5], [3.01, 0.16, 0.4], [4.1, 0.1, 0.22], [5.4, 0.06, 0.12]];
    // Each partial is a swing that loses a little with every sample: far quicker than asking for a sine each time.
    for (const [k, a, d] of P) {
      const r = Math.exp(-1 / (d * ring * SR)), w = TAU * f * k / SR, turn = 2 * r * Math.cos(w), lose = r * r;
      let y1 = 0, y0 = a * gain * Math.sin(w) * r, first = true;
      each(o, at, d * ring * 7, () => { if (first) { first = false; return 0; } const y = y0; const next = turn * y0 - lose * y1; y1 = y0; y0 = next; return y; });
    }
  }
  /** A gut string, plucked (Karplus and Strong): a burst of noise that goes round and loses its edge. */
  function lute(o, at, note, gain, damp = 0.996) {
    const period = SR / hz(note) - 0.5, n = Math.floor(period), part = period - n, noise = noiseOf(n * 7919), line = new Float32Array(n + 1);
    let soft = 0, mean = 0; for (let i = 0; i < line.length; i++) { soft += 0.45 * (noise() - soft); line[i] = soft * 1.8; mean += line[i] / line.length; }
    for (let i = 0; i < line.length; i++) line[i] -= mean; // else the string hangs to one side
    let p = 0, last = 0;
    each(o, at, 2.6, (t) => {
      const a = line[p], b = line[(p + 1) % line.length], now = a * part + b * (1 - part);
      line[p] = damp * 0.5 * (now + last); last = now; p = (p + 1) % line.length;
      return gain * now * Math.min(1, (2.6 - t) * 5);
    });
  }
  /** A natural horn: it swells, gets brighter as it gets louder, and slides up into the note. */
  function horn(o, at, note, secs, gain, bright = 1) {
    const f = hz(note), noise = noiseOf(Math.round(f)); let ph = 0, ph2 = 0, air = 0;
    each(o, at, secs + 0.25, (t) => {
      const env = Math.min(1, t / 0.07) * (t < secs ? 1 - 0.2 * (t / secs) : 0.8 * Math.exp(-(t - secs) / 0.05));
      const bend = 1 - 0.05 * Math.exp(-t / 0.035) + 0.004 * Math.min(1, t * 2) * Math.sin(TAU * 5.2 * t);
      ph += TAU * f * bend / SR; ph2 += TAU * f * bend * 1.004 / SR; air += 0.12 * (noise() - air);
      let s = 0; const fall = 0.42 + 0.5 * (1 - env * Math.min(1, bright));
      for (let k = 1; k <= 11; k++) if (f * k < 7000) s += Math.exp(-(k - 1) * fall) * (Math.sin(k * ph) + 0.5 * Math.sin(k * ph2)) * (k === 1 ? 0.7 : 1);
      return gain * env * (0.33 * s + 0.12 * air);
    });
  }
  /** A big skin drum. */
  function drum(o, at, f, gain) {
    const noise = noiseOf(Math.round(f * 31)); let ph = 0, low = 0;
    each(o, at, 1.1, (t) => {
      ph += TAU * f * (1 + 1.3 * Math.exp(-t * 34)) / SR; low += 0.09 * (noise() - low);
      return gain * (Math.sin(ph) * Math.exp(-t / 0.24) + 0.45 * Math.sin(1.59 * ph) * Math.exp(-t / 0.1) + 2.2 * low * Math.exp(-t / 0.035));
    });
  }
  /** Something struck: wood dies at once, iron rings. */
  function strike(o, at, f, gain, ring, modes) {
    const noise = noiseOf(Math.round(f)); let low = 0;
    each(o, at, ring * 7 + 0.05, (t) => { low += 0.35 * (noise() - low); return gain * (modes.reduce((s, m, i) => s + Math.sin(TAU * f * m * t) * Math.exp(-t / (ring / (1 + i * 0.7))) / (1 + i * 0.6), 0) + 1.4 * low * Math.exp(-t / 0.006)); });
  }
  const wood = (o, at, f, g) => strike(o, at, f, g, 0.035, [1, 2.4, 3.9]);
  const iron = (o, at, f, g) => strike(o, at, f, g, 0.2, [1, 2.76, 5.4]);
  /** A recorder: nearly a pure tone, with breath in it. */
  function pipe(o, at, note, secs, gain) {
    const f = hz(note), noise = noiseOf(Math.round(f * 3)); let ph = 0, air = 0, air2 = 0;
    each(o, at, secs + 0.2, (t) => {
      const env = Math.min(1, t / 0.05) * (t < secs ? 1 : Math.exp(-(t - secs) / 0.05));
      ph += TAU * f * (1 + 0.005 * Math.min(1, t * 2) * Math.sin(TAU * 4.8 * t)) / SR; air += 0.3 * (noise() - air); air2 += 0.1 * (air - air2);
      return gain * env * (Math.sin(ph) + 0.12 * Math.sin(2 * ph) + 0.09 * Math.sin(3 * ph) + 0.25 * (air - air2) * (1 + 3 * Math.exp(-t / 0.03)));
    });
  }
  /** The hall it sounds in: four echoes that feed themselves and two that blur them. */
  function hall(o, wet) {
    const sum = new Float32Array(o.length);
    for (const [ms, back] of [[29.7, 0.8], [37.1, 0.78], [41.1, 0.76], [43.7, 0.74]]) {
      const n = Math.round(ms * SR / 1000), line = new Float32Array(n); let dull = 0;
      for (let i = 0; i < o.length; i++) { const v = line[i % n]; dull += 0.45 * (v - dull); line[i % n] = o[i] + back * dull; sum[i] += v / 4; }
    }
    for (const ms of [5, 1.7]) {
      const n = Math.round(ms * SR / 1000), line = new Float32Array(n);
      for (let i = 0; i < sum.length; i++) { const v = line[i % n], x = sum[i]; line[i % n] = x + 0.7 * v; sum[i] = v - 0.7 * line[i % n]; }
    }
    for (let i = 0; i < o.length; i++) o[i] = o[i] * (1 - wet / 3) + sum[i] * wet;
  }

  /** peak: how loud it may get; hall: how much room is around it. */
  const SOUNDS = {
    attack: { secs: 3.2, peak: 0.85, hall: 0.3, play(o) { drum(o, 0, 62, 0.8); drum(o, 0.22, 62, 0.6); horn(o, 0.42, "D3", 0.28, 0.55); horn(o, 0.74, "A3", 0.75, 0.65); drum(o, 1.55, 62, 0.8); horn(o, 1.6, "A3", 0.8, 0.65); } },
    won: { secs: 3.6, peak: 0.8, hall: 0.35, play(o) { for (const [t, n, d] of [[0, "D4", 0.16], [0.2, "D4", 0.16], [0.4, "F#4", 0.3], [0.75, "A4", 1.1]]) horn(o, t, n, d, 0.5); for (const [n, g] of [["D3", 0.4], ["A3", 0.3], ["F#4", 0.25]]) horn(o, 0.75, n, 1.1, g); drum(o, 0, 70, 0.5); drum(o, 0.4, 70, 0.5); drum(o, 0.75, 70, 0.8); } },
    lost: { secs: 4, peak: 0.7, hall: 0.45, play(o) { for (const [t, n, d] of [[0, "D4", 0.5], [0.6, "C4", 0.5], [1.2, "A3", 1.3]]) horn(o, t, n, d, 0.5, 0.5); horn(o, 1.2, "D3", 1.3, 0.35, 0.4); drum(o, 0, 52, 0.6); drum(o, 1.2, 52, 0.8); } },
    taken: { secs: 4.2, peak: 0.7, hall: 0.35, play(o) { for (const [t, n] of [[0, "A4"], [0.28, "F#4"], [0.56, "E4"], [0.84, "D4"], [1.25, "A4"], [1.53, "F#4"], [1.81, "D4"]]) bell(o, t, n, 0.4, 0.6); } },
    fallen: { secs: 5.2, peak: 0.7, hall: 0.45, play(o) { bell(o, 0, "D3", 0.8, 1.1); bell(o, 1.7, "D3", 0.65, 1.1); } },
    built: { secs: 1.9, peak: 0.55, hall: 0.18, play(o) { for (const [t, g] of [[0, 0.5], [0.24, 0.55], [0.48, 0.7]]) { wood(o, t, 330, g); iron(o, t, 1180, g * 0.28); } lute(o, 0.78, "D4", 0.5); lute(o, 0.8, "A4", 0.4); } },
    offer: { secs: 3, peak: 0.55, hall: 0.25, play(o) { [["D4", 0], ["A4", 0.14], ["D5", 0.28], ["E5", 0.56]].forEach(([n, t]) => lute(o, t, n, 0.6)); } },
    season: { secs: 4.6, peak: 0.55, hall: 0.4, play(o) { for (const [n, t] of [["D3", 0], ["A3", 0.05], ["C3", 1.2], ["G3", 1.25], ["D3", 2.1], ["A3", 2.15]]) lute(o, t, n, 0.55, 0.998); for (const [n, t, d] of [["A4", 0.1, 0.5], ["C5", 0.65, 0.22], ["B4", 0.9, 0.25], ["G4", 1.2, 0.5], ["E4", 1.75, 0.3], ["D4", 2.1, 0.95]]) pipe(o, t, n, d, 0.26); } },
    order: { secs: 0.7, peak: 0.35, hall: 0.12, play(o) { wood(o, 0, 420, 0.6); wood(o, 0.075, 610, 0.35); lute(o, 0.08, "D5", 0.16, 0.985); } },
    end: { secs: 8.5, peak: 0.85, hall: 0.45, play(o) {
      const chords = [[0, 1.05, ["D3", "A3", "D4", "F#4"]], [1.15, 1.05, ["G3", "B3", "D4", "G4"]], [2.3, 1.05, ["A3", "C#4", "E4", "A4"]], [3.5, 2.6, ["D3", "A3", "F#4", "D5"]]];
      for (const [t, d, notes] of chords) { notes.forEach((n, i) => horn(o, t, n, d, i === 3 ? 0.45 : 0.28)); drum(o, t, 62, 0.7); }
      for (const t of [2.9, 3.1, 3.3]) drum(o, t, 62, 0.35);
      for (const [t, n] of [[3.5, "D4"], [4.1, "A4"], [4.5, "F#4"], [4.9, "D4"], [5.5, "D3"]]) bell(o, t, n, 0.3, 0.8);
    } },
  };

  /** One sound as samples between −1 and 1. @param {string} id @returns {Float32Array} */
  function render(id) {
    const s = SOUNDS[id], o = new Float32Array(Math.round(s.secs * SR));
    s.play(o); hall(o, s.hall);
    const fade = Math.min(o.length, Math.round(Math.min(0.5, s.secs / 4) * SR));
    for (let i = 0; i < fade; i++) o[o.length - 1 - i] *= i / fade;
    let top = 0; for (const v of o) top = Math.max(top, Math.abs(v));
    for (let i = 0; i < o.length; i++) o[i] *= s.peak / top;
    return o;
  }
  globalThis.SOUND_TRIAL = { SR, ids: Object.keys(SOUNDS), render };
}
