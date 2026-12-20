import { pickLayout } from "./layout.js";
import { formatGameTime } from "./format.js";
import { createEngine } from "../engine/index.js";
import { loadRules } from "../host/loadRules.js";
import { createLocalHost } from "../host/localHost.js";

/** Read the browser environment and tag <body> with the chosen layout. */
function applyLayout() {
  const env = {
    width: window.innerWidth,
    finePointer: window.matchMedia("(pointer: fine)").matches,
  };
  const { layout, input } = pickLayout(env);
  document.body.dataset.layout = layout;
  document.body.dataset.input = input;
  const info = document.getElementById("layout-info");
  info.textContent = `Layout: ${layout === "pc" ? "PC" : "Mobile"} · input: ${input} · width ${env.width}px`;
}

/** ?seed=123 for reproducible games (number or text); default 1. */
function seedFromUrl() {
  const raw = new URLSearchParams(location.search).get("seed");
  if (!raw) return 1;
  return /^\d{1,15}$/.test(raw) ? Number(raw) : raw;
}

/** Start an empty single-player game on the local host and show its clock. */
async function startClock() {
  const engine = createEngine(await loadRules());
  const gameSeed = seedFromUrl();
  const state = engine.createState({
    gameSeed,
    mapId: "empty",
    scenarioId: "empty",
    realms: [{ id: "realm_a", name: "Realm A" }],
    players: [{ id: "player_1", realmId: "realm_a" }],
  });
  const host = createLocalHost({ engine, state });
  const speeds = engine.rules.time.gameSpeeds;
  const timeEl = document.getElementById("clock-time");
  const detailEl = document.getElementById("clock-detail");
  const pauseBtn = document.getElementById("btn-pause");
  const speedBtns = [...document.querySelectorAll("[data-speed]")];

  function render() {
    const s = host.update();
    timeEl.textContent = formatGameTime(s.time);
    detailEl.textContent = `tick ${s.tick} · speed x${host.getSpeed()}${host.isPaused() ? " · paused" : ""} · seed ${gameSeed}`;
    pauseBtn.textContent = host.isPaused() ? "Resume" : "Pause";
    for (const b of speedBtns) b.setAttribute("aria-pressed", String(speeds[b.dataset.speed] === host.getSpeed()));
    requestAnimationFrame(render);
  }

  const togglePause = () => (host.isPaused() ? host.resume() : host.pause());
  pauseBtn.addEventListener("click", togglePause);
  for (const b of speedBtns) b.addEventListener("click", () => host.setSpeed(speeds[b.dataset.speed]));
  // Space pauses anywhere except in text fields; it must not also "press" a focused button.
  const isTyping = (el) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || isTyping(e.target)) return;
    e.preventDefault();
    if (!e.repeat) togglePause();
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "Space" && !isTyping(e.target)) e.preventDefault();
  });
  render();
}

applyLayout();
window.addEventListener("resize", applyLayout);
startClock().catch((err) => {
  document.getElementById("clock-time").textContent = `Engine failed to start: ${err.message}`;
});
