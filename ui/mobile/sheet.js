// Bottom sheets of the phone layout (M5.5, U11, D-112): the province window, the realm lists and the
// news can be dragged by their head between three heights. The size is kept in data-size and styled
// in styles.css; it does nothing in the PC layout or on a phone held sideways.

export const SIZES = ["small", "half", "full"];
/** Height of the smallest: the head and the key numbers (styles.css .sheet). */
const SMALL_PX = 146;
/** Share of the room between the top bar and the tabs that each size takes. */
export const sharesIn = (room) => ({ small: Math.min(0.4, SMALL_PX / room), half: 0.52, full: 1 });
/** A quick flick (px per ms) goes one size further in its direction. */
const FLICK_SPEED = 0.45;
/** Moving less than this is a tap on the head. */
const DRAG_SLOP_PX = 6;

/**
 * The size a sheet snaps to, or "closed" when it is pulled well below the smallest.
 * @param {number} share  height ÷ room when the finger lifts
 * @param {number} speed  px per ms, positive = downward
 * @param {number} room   px between the top bar and the tabs
 * @returns {string}
 */
export function snapSize(share, speed, room) {
  const SHARES = sharesIn(room);
  const nearest = SIZES.reduce((best, s) => (Math.abs(SHARES[s] - share) < Math.abs(SHARES[best] - share) ? s : best), SIZES[0]);
  if (Math.abs(speed) < FLICK_SPEED) return share < SHARES.small * 0.6 ? "closed" : nearest;
  if (speed > 0) return [...SIZES].reverse().find((s) => SHARES[s] < share) ?? "closed";
  return SIZES.find((s) => SHARES[s] > share) ?? "full";
}

/**
 * @param {HTMLElement} el
 * @param {{canDrag: () => boolean, onClose: () => void}} o
 */
export function mountSheet(el, { canDrag, onClose }) {
  el.classList.add("sheet");
  el.dataset.size = "half";
  let drag = null;
  const isHead = (t) => t instanceof Element && !t.closest("button, a, select, input") && Boolean(t === el || t.closest(".window-head, .province-head"));
  el.addEventListener("pointerdown", (e) => {
    if (!canDrag() || e.button !== 0 || !isHead(e.target)) return;
    drag = { id: e.pointerId, y: e.clientY, height: el.offsetHeight, room: el.parentElement.clientHeight, at: e.timeStamp, last: e.clientY, speed: 0, moved: false };
  });
  window.addEventListener("pointermove", (e) => {
    if (e.pointerId !== drag?.id) return;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) < DRAG_SLOP_PX) return;
    drag.moved = true;
    const dt = e.timeStamp - drag.at;
    if (dt > 0) drag.speed = 0.6 * ((e.clientY - drag.last) / dt) + 0.4 * drag.speed;
    drag.at = e.timeStamp;
    drag.last = e.clientY;
    el.classList.add("dragging");
    el.style.height = `${Math.max(40, Math.min(drag.room, drag.height - dy))}px`;
  });
  const lift = (e) => {
    if (e.pointerId !== drag?.id) return;
    const d = drag;
    drag = null;
    el.classList.remove("dragging");
    const share = el.offsetHeight / d.room;
    el.style.height = "";
    if (e.type === "pointercancel") return;
    if (!d.moved) { // a tap: taller, or back to half
      if (e.timeStamp - d.at < 400) el.dataset.size = el.dataset.size === "half" ? "full" : "half";
      return;
    }
    const size = snapSize(share, e.timeStamp - d.at > 80 ? 0 : d.speed, d.room);
    if (size === "closed") onClose(); else el.dataset.size = size;
  };
  window.addEventListener("pointerup", lift);
  window.addEventListener("pointercancel", lift);
  return { reset: () => { el.dataset.size = "half"; } };
}
