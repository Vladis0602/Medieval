// "What's new" (D-348): the versions of the game and what came with each. A window of its own over the start screen and
// the match alike (parts/dialog.js).

import { safeStorage } from "../browserStorage.js";
import { esc } from "../html.js";
import { openDialog } from "../parts/dialog.js";
import { windowHead } from "../parts/window.js";
import { RELEASES, VERSION } from "../releases.js";

/** localStorage key: the newest version whose news the player has opened. */
const SEEN_KEY = "medieval.newsSeen";

const day = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** @param {readonly import("../releases.js").Release[]} [releases] */
export const whatsNewHtml = (releases = RELEASES) => `${windowHead({ titleId: "whats-new-title", title: "What's new", note: `You are playing ${releases[0].version}`, closeLabel: "Close what's new" })}
${releases.map((r) => `<section><h3>${esc(r.version)} · ${esc(r.title)}</h3><p class="muted">${esc(day(r.date))}</p><ul>${r.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></section>`).join("")}`;

/** Is there news this player hasn't opened? Someone who has never played has nothing to compare it with. */
export function hasNews(playedBefore, store = safeStorage()) {
  try { const seen = store?.getItem(SEEN_KEY); return seen ? seen !== VERSION : playedBefore; } catch { return false; }
}

/** Open the window. @param {() => void} [onClose] */
export function openWhatsNew(onClose = () => {}) {
  try { safeStorage()?.setItem(SEEN_KEY, VERSION); } catch { /* not kept: fine */ }
  openDialog({ titleId: "whats-new-title", cls: "whats-new", html: whatsNewHtml(), lightClose: true, onClose });
}
