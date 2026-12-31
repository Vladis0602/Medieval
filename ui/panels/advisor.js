// The advisor's window (X5, D-258): "What should I do now?". What it says: ../advice.js.

import { adviceList } from "../advice.js";
import { patchHtml } from "../dom/patch.js";
import { infoHtml } from "../parts/info.js";
import { esc } from "../html.js";
import { buildingPicture, icon, realmShield, shipPicture, unitPicture } from "../parts/icons.js";
import { goFrom } from "./outliner.js";
import { windowHead } from "../parts/window.js";

const KEY = "medieval.advisor";

/** The picture of what a piece of advice is about, or its icon. @param {import("../advice.js").Advice} a @param {{rules: any, world: any}} o */
function signOf({ picture: p, icon: glyph }, { rules, world }) {
  if (p?.building) return buildingPicture(p.building, p.level);
  if (p?.unit) return unitPicture(rules, p.unit);
  if (p?.ship) return shipPicture(rules, p.ship);
  return p?.realm && world.realms[p.realm] ? realmShield(world.realms[p.realm].color) : icon(glyph);
}

/** @param {import("../advice.js").Advice[]|null} list  null: still thinking @param {string} [goals]  the council's goals, ready made */
export function advisorHtml(list, goals = "", about = { rules: null, world: null }) {
  const body = !list ? `<p class="muted">Your council is thinking…</p>`
    : !list.length ? `<p>Nothing better to do right now. Let the days pass, and ask again when something has changed.</p>`
      : `<ol class="plain advice">${list.map((a, i) => `<li data-key="${esc(a.id)}"><span class="advice-sign">${signOf(a, about)}</span><div><strong>${esc(a.title)}</strong><p>${esc(a.text)}</p></div>${a.go ? `<button type="button" class="btn${i ? " btn-secondary" : ""}" data-advice="${i}" aria-label="${esc(`Show me: ${a.title}`)}">Show me</button>` : ""}</li>`).join("")}</ol>`;
  return `${windowHead({ titleId: "advisor-title", title: "What should I do now?", below: `<p class="muted advice-note">You decide${infoHtml("Your council sees only what you see, and gives no orders.")}</p>`, closeLabel: "Close the advice" })}${body}${goals}`;
}

function safeStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/**
 * @param {{el: HTMLElement, btn: HTMLElement, ctx: () => import("../advice.js").Ctx, ask: () => Promise<any[]>, alerts: () => any[], hint?: () => any, goals?: () => string, onGo: (kind: string, id: string) => void, onOpen: () => void, storage?: Pick<Storage, "getItem"|"setItem">|null}} o
 *   btn: its switch in the menu; ask: what a bot would order; hint: the hint for beginners of the moment; onOpen: close whatever it would cover
 */
export function mountAdvisor({ el, btn, ctx, ask, alerts, hint = () => null, goals = () => "", onGo, onOpen, storage = safeStorage() }) {
  let on = true;
  try { on = storage?.getItem(KEY) !== "off"; } catch { /* unreadable: on */ }
  /** @type {import("../advice.js").Advice[]|null} */
  let list = null;
  let back = null; // what had the focus before
  let asked = 0; // only the newest answer counts
  const draw = () => patchHtml(el, advisorHtml(list, goals(), { rules: ctx().engine.rules, world: ctx().world }));
  const show = () => btn.setAttribute("aria-pressed", String(on));
  const isUsable = () => { const { state, playerId } = ctx(), p = state.players[playerId]; return on && !state.result && !p.steward && state.realms[p.realmId].status === "active"; };
  async function think() {
    const mine = ++asked;
    list = null;
    draw();
    const thoughts = await ask().catch(() => []); // if the game itself broke, trouble.js tells
    if (mine !== asked) return;
    list = adviceList(thoughts, alerts(), ctx(), hint());
    draw();
  }
  function toggle(open = el.hidden) {
    if (open === !el.hidden || (open && !isUsable())) return;
    if (open) { back = document.activeElement; onOpen(); think(); }
    el.hidden = !open;
    if (open) { el.focus(); el.scrollTop = 0; } else { asked++; if (back instanceof HTMLElement && back.isConnected) back.focus(); }
  }
  el.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (b?.hasAttribute("data-close")) toggle(false);
    else if (b?.dataset.go) { toggle(false); goFrom(b, onGo); }
    else if (b?.dataset.advice && list) { const { go } = list[Number(b.dataset.advice)]; toggle(false); onGo(go.kind, go.id); }
  });
  btn.addEventListener("click", () => {
    on = !on;
    try { storage?.setItem(KEY, on ? "on" : "off"); } catch { /* full or refused: only for now */ }
    if (!on) toggle(false);
    show();
  });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !el.hidden) { e.stopImmediatePropagation(); toggle(false); } }, { capture: true });
  show();
  return { toggle, close: () => toggle(false), isUsable };
}
