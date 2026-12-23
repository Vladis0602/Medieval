// The Web Worker the game runs in (M11, D-157): engine, bots and the game clock, off the screen's thread.

import { createSession } from "./session.js";

const answer = createSession();
globalThis.addEventListener("message", async (e) => globalThis.postMessage(await answer(e.data)));
