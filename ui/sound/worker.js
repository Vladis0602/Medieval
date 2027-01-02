// Works the sounds out off the screen's thread: together they take a second or two.

import { render } from "./synth.js";

globalThis.addEventListener("message", (e) => {
  const samples = render(e.data);
  globalThis.postMessage({ id: e.data, samples }, /** @type {any} */ ([samples.buffer]));
});
