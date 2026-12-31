// The game clock on screen: the frame loop, pause and the speed buttons (split from main.js, M5.5).

import { formatGameTime } from "./format.js";
import { isTyping } from "./keys.js";
import { speedIndex } from "./speedKeys.js";
import { Silence, SILENCE_MS } from "./trouble.js";

/**
 * @param {{host: any, engine: any, onState: (state: any) => void, onOver: () => void, onTrouble?: (err: Error|null, stopped: boolean) => void}} o
 *   onOver: a clock button was pressed after the match ended
 *   onState runs at most once per frame, only when the state changed
 *   onTrouble: the screen could not be drawn (the clock goes on), or the game itself broke (stopped)
 */
export function startClock({ host, engine, onState, onOver, onTrouble = () => {} }) {
  const speeds = engine.rules.time.gameSpeeds;
  const timeEl = document.getElementById("clock-time");
  const detailEl = document.getElementById("clock-detail");
  const pauseBtn = document.getElementById("btn-pause");
  const speedBtns = /** @type {HTMLElement[]} */ ([...document.querySelectorAll("[data-speed]")]);
  let last = null;
  let shownPaused = null;
  let silent = false;
  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };

  function render() {
    let s;
    try { s = host.update(); } catch (err) { onTrouble(err, true); return; }
    if (host.silentFor?.() > SILENCE_MS !== silent) { silent = !silent; onTrouble(silent ? new Silence() : null, false); }
    if (s !== last) {
      last = s;
      // A piece of the screen that can't be drawn must not stop the game, nor its saves.
      try { onState(s); } catch (err) { onTrouble(err, false); }
    }
    setText(timeEl, formatGameTime(s.result ? s.time - 1 : s.time)); // the last day ends at 23:59, no new one begins
    setText(detailEl, `tick ${s.tick} · x${host.getSpeed()}${host.isPaused() ? " · paused" : ""} · seed ${host.seed} · in the ${host.where}`); // only with ?debug=1
    if (host.isPaused() !== shownPaused) {
      shownPaused = host.isPaused();
      pauseBtn.setAttribute("aria-pressed", String(shownPaused));
      document.body.classList.toggle("is-paused", shownPaused);
    }
    for (const b of speedBtns) b.setAttribute("aria-pressed", String(!host.isPaused() && speeds[b.dataset.speed] === host.getSpeed()));
    requestAnimationFrame(render);
  }

  const togglePause = () => (host.getState().result ? onOver() : host.isPaused() ? host.resume() : host.pause());
  /** Run at a speed; this also ends a pause, like the play button of any player. */
  const run = (b) => { if (host.getState().result) { onOver(); return; } host.setSpeed(speeds[b.dataset.speed]); host.resume(); };
  pauseBtn.addEventListener("click", togglePause);
  for (const b of speedBtns) b.addEventListener("click", () => run(b));
  window.addEventListener("keydown", (e) => {
    if (isTyping(e.target)) return;
    // Space pauses anywhere except in text fields; it must not also "press" a focused button.
    if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) togglePause();
      return;
    }
    const i = speedIndex(e, speedBtns.length); // F1, F2, F3 (and F4 with ?debug=1): the speed buttons, in order
    if (i !== null) { e.preventDefault(); run(speedBtns[i]); } // not the browser's help or search
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space" && !isTyping(e.target)) e.preventDefault();
  });
  render();
}
