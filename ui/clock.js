// The game clock on screen: the frame loop, pause and the speed buttons (split from main.js, M5.5).

import { formatGameTime } from "./format.js";
import { isTyping } from "./keys.js";
import { icon } from "./parts/icons.js";
import { speedIndex } from "./speedKeys.js";

/**
 * @param {{host: any, engine: any, gameSeed: number|string, onState: (state: any) => void}} o
 *   onState runs at most once per frame, only when the state changed
 */
export function startClock({ host, engine, gameSeed, onState }) {
  const speeds = engine.rules.time.gameSpeeds;
  const timeEl = document.getElementById("clock-time");
  const detailEl = document.getElementById("clock-detail");
  const pauseBtn = document.getElementById("btn-pause");
  const speedBtns = /** @type {HTMLElement[]} */ ([...document.querySelectorAll("[data-speed]")]);
  let last = null;
  let shownPaused = null;

  function render() {
    const s = host.update();
    if (s !== last) { onState(s); last = s; }
    timeEl.textContent = formatGameTime(s.time);
    detailEl.textContent = `tick ${s.tick} · x${host.getSpeed()}${host.isPaused() ? " · paused" : ""} · seed ${gameSeed}`;
    if (host.isPaused() !== shownPaused) { // only on a change: replacing it every frame would lose clicks
      shownPaused = host.isPaused();
      pauseBtn.innerHTML = shownPaused ? `${icon("play")} Resume` : `${icon("pause")} Pause`;
    }
    for (const b of speedBtns) b.setAttribute("aria-pressed", String(speeds[b.dataset.speed] === host.getSpeed()));
    requestAnimationFrame(render);
  }

  const togglePause = () => (host.isPaused() ? host.resume() : host.pause());
  pauseBtn.addEventListener("click", togglePause);
  for (const b of speedBtns) b.addEventListener("click", () => host.setSpeed(speeds[b.dataset.speed]));
  window.addEventListener("keydown", (e) => {
    if (isTyping(e.target)) return;
    // Space pauses anywhere except in text fields; it must not also "press" a focused button.
    if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) togglePause();
      return;
    }
    const i = speedIndex(e, speedBtns.length); // 1, 2, 3: the speed buttons, left to right
    if (i !== null) host.setSpeed(speeds[speedBtns[i].dataset.speed]);
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space" && !isTyping(e.target)) e.preventDefault();
  });
  render();
}
