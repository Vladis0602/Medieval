// Plays the sounds of the game (D-344): one at a time, the most pressing one, and the same one not again for some
// seconds, so that a fast game makes no noise storm. The switch and the volume are kept in the browser. A browser
// lets a page sound only after the first click or key: nothing is made before that, nor while the sounds are off.

import { mostPressing, SOUND_ORDER } from "../notifications/sounds.js";
import { safeStorage } from "../browserStorage.js";
import { render, SAMPLE_RATE } from "./synth.js";

const KEY = { on: "medieval.sound", volume: "medieval.volume" };
const MEDIUM = 50;
/** How long the same sound rests (ms, real time); the knock for an order less. */
const REST_MS = 8000;
const REST_ORDER_MS = 3000;
/** A sound that gives way to a more pressing one fades this fast (s). */
const FADE = 0.15;
/** Without a worker: the pause between two sounds worked out, so that the page can move (ms). */
const BREATH_MS = 400;

const rank = (id) => SOUND_ORDER.indexOf(id);

/**
 * Decides whether a sound may start now.
 * @param {() => number} now  ms
 */
export function createTurns(now) {
  const last = {};
  let playing = null, until = 0;
  return {
    /** @param {string} id @returns {boolean} may it start: nothing as pressing is playing, and it has rested? */
    may(id) {
      const t = now();
      if (t < until && rank(id) >= rank(playing)) return false;
      return t - (last[id] ?? -Infinity) >= (id === "order" ? REST_ORDER_MS : REST_MS);
    },
    /** @param {string} id @param {number} ms  its length */
    started(id, ms) { playing = id; last[id] = now(); until = last[id] + ms; },
  };
}

/** How loud: an ear hears small steps better than large ones. @param {number} volume 0–100 */
export const gainOf = (volume) => (volume / 100) ** 1.6;

const read = (storage, key) => { try { return storage?.getItem(key) ?? null; } catch { return null; } };
const keep = (storage, key, value) => { try { storage?.setItem(key, value); } catch { /* full or refused: only for now */ } };

/** The samples of every sound, as they are ready: from a worker, or where none may run from the page itself. @param {(id: string, samples: Float32Array) => void} onReady */
function makeAll(onReady) {
  const left = [...SOUND_ORDER].reverse(); // the short and frequent ones first
  const here = () => { const id = left.shift(); if (!id) return; onReady(id, render(id)); setTimeout(here, BREATH_MS); };
  try {
    const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    worker.addEventListener("message", ({ data }) => { left.splice(left.indexOf(data.id), 1); onReady(data.id, data.samples); if (!left.length) worker.terminate(); });
    worker.addEventListener("error", () => { worker.terminate(); here(); }, { once: true });
    for (const id of left) worker.postMessage(id);
  } catch { here(); }
}

/** @param {{storage?: Storage|null, page?: EventTarget, now?: () => number}} [o] */
export function createSounds({ storage = safeStorage(), page = window, now = () => performance.now() } = {}) {
  let on = read(storage, KEY.on) !== "0";
  const kept = Number(read(storage, KEY.volume) ?? MEDIUM);
  let volume = kept >= 0 && kept <= 100 ? kept : MEDIUM;
  /** @type {AudioContext|null} */
  let audio = null;
  let loud = null, current = null;
  const ready = {}, turns = createTurns(now);

  const begin = () => {
    try {
      audio = new AudioContext();
      loud = audio.createGain();
      loud.gain.value = gainOf(volume);
      loud.connect(audio.destination);
      makeAll((id, samples) => {
        const buffer = audio.createBuffer(1, samples.length, SAMPLE_RATE);
        buffer.copyToChannel(/** @type {any} */ (samples), 0);
        ready[id] = buffer;
      });
    } catch { on = false; } // a browser without sound
  };
  // A phone may also take the sound away later (a call), so every click looks after it.
  const wake = () => {
    if (!on) return;
    if (!audio) begin();
    if (audio && audio.state !== "running") audio.resume().catch(() => {});
  };
  for (const type of ["click", "keydown"]) page.addEventListener(type, wake, { capture: true });

  const quiet = () => {
    if (!current) return;
    const { source, gain } = current;
    gain.gain.setTargetAtTime(0, audio.currentTime, FADE / 3);
    source.stop(audio.currentTime + FADE);
    current = null;
  };
  const start = (id) => {
    quiet();
    const source = audio.createBufferSource(), gain = audio.createGain();
    source.buffer = ready[id];
    source.connect(gain).connect(loud);
    source.start();
    current = { source, gain };
    source.onended = () => { if (current?.source === source) current = null; };
    turns.started(id, ready[id].duration * 1000);
  };
  const play = (id) => { if (on && volume && ready[id] && audio.state === "running" && turns.may(id)) start(id); };

  return {
    play,
    /** Of several things at once only the most pressing one sounds. @param {string[]} ids */
    playOne: (ids) => { const id = mostPressing(ids); if (id) play(id); },
    /** One to hear how loud it is, whatever else plays. */
    sample: () => { if (on && audio?.state === "running" && ready.built) start("built"); },
    isOn: () => on,
    turn(next) { on = next; keep(storage, KEY.on, on ? "1" : "0"); if (on) wake(); else quiet(); },
    volume: () => volume,
    setVolume(next) { volume = next; keep(storage, KEY.volume, String(next)); if (loud) loud.gain.value = gainOf(next); },
  };
}

/** The switch and the slider in the menu. @param {{btn: HTMLElement, row: HTMLElement, sounds: ReturnType<typeof createSounds>}} o */
export function mountSounds({ btn, row, sounds }) {
  const slider = row.querySelector("input");
  const show = () => { btn.setAttribute("aria-pressed", String(sounds.isOn())); row.hidden = !sounds.isOn(); };
  slider.value = String(sounds.volume());
  btn.addEventListener("click", () => { sounds.turn(!sounds.isOn()); sounds.sample(); show(); });
  slider.addEventListener("input", () => sounds.setVolume(Number(slider.value)));
  slider.addEventListener("change", sounds.sample);
  slider.addEventListener("pointerup", () => slider.blur()); // else the hotkeys take it for a field being typed in
  show();
}
