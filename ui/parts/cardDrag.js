// Passing strength on between two cards of a roster (D-302): drag one onto a damaged one of its kind, or click
// one and then the other (fingers, keyboard). Cards that can do so carry data-company="unit:id". The bar is
// redrawn while the game runs, so what is marked is kept here and put back after every redraw (`mark`).

const START_PX = 6;
const keyOf = (el) => el?.dataset.company ?? "";
const kindOf = (key) => key.slice(0, key.lastIndexOf(":"));

/** The order's value for these two cards, or "" if one can't give to the other. @param {string} from @param {string} to @param {boolean} damaged  the one that takes */
export const passValue = (from, to, damaged) => (from && to && from !== to && damaged && kindOf(from) === kindOf(to) ? `${from}:${to.slice(to.lastIndexOf(":") + 1)}` : "");

/**
 * @param {HTMLElement} el  the bar
 * @param {(value: string) => void} onPass  "levy_spearmen:c1:c2": from, to
 */
export function mountCardDrag(el, onPass) {
  let picked = "";
  /** @type {{key: string, id: number, x: number, y: number, ghost: HTMLElement|null}|null} */
  let drag = null;
  let dragged = false;
  const cardAt = (target) => { const c = target instanceof Element ? target.closest("[data-company]") : null; return /** @type {HTMLElement|null} */ (c && el.contains(c) ? c : null); };
  const under = (e) => cardAt(document.elementFromPoint(e.clientX, e.clientY));
  const valueOn = (from, card) => (card ? passValue(from, keyOf(card), card.hasAttribute("data-damaged")) : "");
  const mark = (over = null) => {
    const from = drag?.ghost ? drag.key : picked;
    for (const c of /** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll("[data-company]"))) {
      c.classList.toggle("is-giving", keyOf(c) === from);
      c.classList.toggle("can-take", Boolean(from) && Boolean(valueOn(from, c)));
      c.classList.toggle("is-over", c === over && Boolean(valueOn(from, c)));
    }
  };
  const stop = () => { drag?.ghost?.remove(); drag = null; };
  const choose = (card) => {
    const value = valueOn(picked, card);
    picked = value || keyOf(card) === picked ? "" : keyOf(card);
    mark();
    if (value) onPass(value);
  };

  el.addEventListener("pointerdown", (e) => {
    dragged = false;
    const card = e.button === 0 && e.pointerType === "mouse" ? cardAt(e.target) : null;
    if (card) drag = { key: keyOf(card), id: e.pointerId, x: e.clientX, y: e.clientY, ghost: null };
  });
  window.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < START_PX) return;
      const card = [...el.querySelectorAll("[data-company]")].find((c) => keyOf(c) === drag.key);
      if (!card) return stop();
      drag.ghost = /** @type {HTMLElement} */ (card.cloneNode(true));
      drag.ghost.removeAttribute("data-company");
      drag.ghost.classList.add("card-ghost");
      drag.ghost.style.width = `${card.getBoundingClientRect().width}px`;
      document.body.append(drag.ghost);
      picked = "";
    }
    drag.ghost.style.transform = `translate(${e.clientX + 8}px, ${e.clientY + 8}px)`;
    mark(under(e));
  });
  window.addEventListener("pointerup", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const value = drag.ghost ? valueOn(drag.key, under(e)) : "";
    dragged = Boolean(drag.ghost);
    stop();
    mark();
    if (value) onPass(value);
  });
  window.addEventListener("pointercancel", () => { stop(); mark(); });
  el.addEventListener("click", (e) => {
    if (dragged) { dragged = false; return; }
    const card = cardAt(e.target);
    if (card) choose(card);
  });
  el.addEventListener("keydown", (e) => {
    const card = e.key === "Enter" || e.key === " " ? cardAt(e.target) : null;
    if (!card) return;
    e.preventDefault();
    choose(card);
  });
  return { mark: () => mark(), clear: () => { picked = ""; stop(); } };
}
