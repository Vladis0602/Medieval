// The Orders page (M12, GDD §23 X2, D-167): the standing orders of the whole realm, to list, add,
// change and delete, and those the armies carry. A page of the realm (realmPages.js). Pure; the
// engine decides what is allowed, and its reasons show here.

import { MS_PER_HOUR, nextStartOf, realmRoster, seasonInfo, unitRequirement, upkeepPct } from "../../engine/index.js";
import { formatGameTime } from "../format.js";
import { roughHours } from "./routePreview.js";
import { esc, label } from "../html.js";
import { icon } from "../parts/icons.js";
import { infoHtml } from "../parts/info.js";
import { armyName } from "../annals.js";
import { refusal } from "./refusal.js";

const KINDS = {
  SendLeviesHome: { name: "Send levies home", glyph: "home", text: "When a season begins, called-up levies in your own land go home. Armies abroad follow when they return." },
  RaiseLevies: { name: "Raise levies", glyph: "flag", text: "When a season begins, your provinces raise every company that is ready." },
  LimitRecruiting: { name: "Limit upkeep", glyph: "gold", text: "New companies wait to be recruited while your upkeep would be too high." },
};

const pctText = (pct) => (Number.isFinite(pct) ? `${Math.round(pct)}%` : "more than all");

/** The seasons that still begin in this match. */
function seasonsAhead({ world, engine, state }) {
  const { rules } = engine;
  const { whileRaised } = rules.data.economy.levies;
  return rules.terrain.seasons.order.map((id) => ({ id, name: label(id), at: nextStartOf(rules, world, state.time, id), harvest: (whileRaised.seasonMultiplier[id] ?? 1) > 1 }))
    .filter((s) => s.at !== null).sort((a, b) => a.at - b.at);
}

/** The levies the realm raises; the first needs no building. */
const levyKinds = (rules, culture) => realmRoster(rules.units, culture, "levy").sort((a, b) => Object.keys(unitRequirement(rules.buildings, a).needs).length - Object.keys(unitRequirement(rules.buildings, b).needs).length);

/** A new order of a kind to start from: the first season that doesn't contradict another order. */
export function newRealmOrder(ctx, kind) {
  const { world, engine: { rules }, state, playerId } = ctx;
  const { realmId, realmOrders } = state.players[playerId];
  if (kind === "LimitRecruiting") return { kind, maxPct: rules.data.economy.realmOrders.limitPct.start };
  const ahead = seasonsAhead(ctx);
  const free = ahead.filter((s) => !realmOrders.some((o) => o.season === s.id));
  const season = (free[0] ?? ahead[0])?.id;
  return kind === "RaiseLevies" ? { kind, season, unit: levyKinds(rules, world.realms[realmId].culture)[0], provinceId: null } : { kind, season };
}

/** Change the order being written by one press. */
export function changeRealmOrder(ctx, draft, what, value) {
  if (what === "maxPct") {
    const { min, max, step } = ctx.engine.rules.data.economy.realmOrders.limitPct;
    return { ...draft, maxPct: Math.max(min, Math.min(max, draft.maxPct + Number(value) * step)) };
  }
  return { ...draft, [what]: value || null };
}

/** What the engine is sent: no empty fields. */
export function realmOrderPayload(draft) {
  return Object.fromEntries(["id", "kind", "season", "unit", "provinceId", "maxPct"].filter((k) => draft[k] !== null && draft[k] !== undefined).map((k) => [k, draft[k]]));
}

/**
 * @param {{world: any, engine: any, state: any, playerId: string}} ctx
 * @param {any} [draft]  the order being written, or null
 */
export function realmOrdersInfo(ctx, draft = null) {
  const { world, engine, state, playerId } = ctx;
  const { rules } = engine;
  const { realmId, realmOrders, steward } = state.players[playerId];
  const place = (pid) => (pid ? world.provinces[pid]?.name ?? pid : "every province");
  const unitName = (u) => rules.units[u]?.name ?? label(u);
  const now = seasonInfo(rules.terrain, state.time, world.scenario.startSeason).season;
  const pct = upkeepPct(rules, world, state, realmId);
  const when = (o) => {
    const at = nextStartOf(rules, world, state.time, o.season);
    if (o.waiting?.length) return `${o.waiting.length} ${o.waiting.length === 1 ? "army still has" : "armies still have"} levies to send home`;
    return at !== null ? `In ${roughHours((at - state.time) / MS_PER_HOUR)}, on ${formatGameTime(at).split(" · ")[0].toLowerCase()}` : o.season === now ? "Done when the season began" : "Done: the season is over";
  };
  const held = Object.values(state.provinces).filter((p) => p.owner === realmId && p.recruitment.length && p.recruitment[0].startedAt === null).length;
  const orders = realmOrders.map((o) => ({
    id: o.id, glyph: KINDS[o.kind].glyph, order: o, past: o.kind !== "LimitRecruiting" && nextStartOf(rules, world, state.time, o.season) === null,
    title: o.kind === "LimitRecruiting" ? `Recruit nobody above ${o.maxPct}% upkeep` : `${label(o.season)}: ${o.kind === "RaiseLevies" ? "raise" : "send"} levies${o.kind === "RaiseLevies" ? "" : " home"}`,
    note: o.kind === "LimitRecruiting" ? `Upkeep takes ${pctText(pct)} of your provinces' gold now.${held ? ` Recruiting waits in ${held} ${held === 1 ? "province" : "provinces"}.` : ""}`
      : `${o.kind === "RaiseLevies" ? `${unitName(o.unit)} from ${place(o.provinceId)}. ` : ""}${when(o)}.`,
  }));
  const armies = Object.values(state.armies).filter((a) => a.owner === realmId && a.role === "field" && (a.standing || a.siegeOrder !== "blockade")).map((a) => ({
    id: a.id, name: armyName(a, ctx),
    text: [a.standing && `falls back to ${place(a.standing.provinceId)}`, a.siegeOrder === "assault" ? "storms forts when it would win" : a.siegeOrder === "bombard" && "bombards forts"].filter(Boolean).join("; "),
  }));
  const ahead = seasonsAhead(ctx);
  const { max } = rules.data.economy.realmOrders;
  return {
    orders, armies, max, pct, steward: Boolean(steward),
    kinds: Object.entries(KINDS).map(([id, k]) => ({ id, ...k,
      blocked: realmOrders.length >= max ? `You have ${max} standing orders already.` : id === "LimitRecruiting" ? (realmOrders.some((o) => o.kind === id) ? "You have one already: change it above." : "") : ahead.length ? "" : "No season begins any more in this match." })),
    draft: draft && {
      ...draft, name: KINDS[draft.kind].name, text: KINDS[draft.kind].text, seasons: ahead,
      units: draft.kind === "RaiseLevies" ? levyKinds(rules, world.realms[realmId].culture).map((id) => ({ id, name: unitName(id) })) : [],
      provinces: draft.kind === "RaiseLevies" ? world.provinceIds.filter((pid) => state.provinces[pid].owner === realmId).map((id) => ({ id, name: place(id) })) : [],
      blocked: refusal("SetRealmOrder", realmOrderPayload(draft), ctx)?.reason ?? "",
      warn: draft.kind === "RaiseLevies" && ahead.find((s) => s.id === draft.season)?.harvest ? "That is the harvest: provinces with levies away lose twice as much." : "",
    },
  };
}

const btn = (value, text, { cls = "btn-secondary", on = null, off = false, name = "" } = {}) =>
  `<button type="button" class="btn ${cls}" data-rule="${esc(value)}"${name ? ` aria-label="${esc(name)}"` : ""}${on === null ? "" : ` aria-pressed="${on}"`}${off ? " disabled" : ""}>${text}</button>`;
const group = (title, html) => `<h4>${title}</h4><div class="acts" role="group" aria-label="${title}">${html}</div>`;

function draftHtml(d, notice) {
  const pick = (what, list, chosen) => list.map((x) => btn(`${what}:${x.id}`, esc(x.name), { on: x.id === chosen })).join("");
  const body = d.kind === "LimitRecruiting"
    ? `<h4>Highest upkeep</h4><div class="amount">${btn("maxPct:-1", "−", { name: "Lower" })}<strong>${d.maxPct}%</strong>${btn("maxPct:1", "+", { name: "Higher" })}</div><p class="muted">Gold upkeep of buildings, castles and armies, as a share of the gold your provinces make.</p>`
    : `${group("When it begins", pick("season", d.seasons, d.season))}${d.kind === "RaiseLevies" ? group("Which levies", pick("unit", d.units, d.unit)) + group("Where", btn("provinceId:", "Every province", { on: !d.provinceId }) + pick("provinceId", d.provinces, d.provinceId)) : ""}`;
  const why = notice || d.blocked;
  return `<div class="rule-draft" data-key="draft"><h3>${esc(d.id ? `Change: ${d.name}` : d.name)}</h3><p class="muted">${esc(d.text)}</p>${body}
${d.warn ? `<p class="warn">${esc(d.warn)}</p>` : ""}${why ? `<p class="blocked" role="alert">${esc(why)}</p>` : ""}
<div class="acts">${btn("save", d.id ? "Save changes" : "Give the order", { cls: "", off: Boolean(d.blocked) })}${btn("cancel", "Cancel")}</div></div>`;
}

/**
 * @param {ReturnType<typeof realmOrdersInfo>} r
 * @param {{ruleNotice?: string}} [v]
 */
export function realmOrdersHtml(r, { ruleNotice = "" } = {}) {
  const row = (o) => (r.draft?.id === o.id ? `<li data-key="${esc(o.id)}">${draftHtml(r.draft, ruleNotice)}</li>`
    : `<li class="waiting" data-key="${esc(o.id)}">${icon(o.glyph)}<div><strong>${esc(o.title)}</strong><br><span class="muted">${esc(o.note)}</span>
<div class="acts">${o.past ? "" : btn(`edit:${o.id}`, "Change", { name: `Change: ${o.title}` })}${btn(`delete:${o.id}`, "Delete", { name: `Delete: ${o.title}` })}</div></div></li>`);
  const writing = r.draft && !r.draft.id;
  return `<div class="court">
<section><h3>Standing orders <span class="muted">${r.orders.length} of ${r.max}</span>${infoHtml("Carried out without asking you again.")}</h3>
${r.steward ? `<p class="muted">They rest while your steward rules.</p>` : r.orders.length ? "" : `<p class="muted">None yet.</p>`}
${ruleNotice && !r.draft ? `<p class="blocked" role="alert">${esc(ruleNotice)}</p>` : ""}
${r.orders.length ? `<ul class="plain">${r.orders.map(row).join("")}</ul>` : ""}</section>
<section>${writing ? draftHtml(r.draft, ruleNotice) : `<h3>New order</h3><ul class="plain">${r.kinds.map((k) => `<li class="waiting">${icon(k.glyph)}<div><strong>${k.name}</strong>${infoHtml(k.text)}${k.blocked ? `<br><span class="blocked">${esc(k.blocked)}</span>` : ""}</div>${btn(`new:${k.id}`, "Add", { off: Boolean(k.blocked), name: `Add: ${k.name}` })}</li>`).join("")}</ul>`}</section>
<section><h3>Armies${infoHtml("An army's own orders, at forts and against stronger enemies, are under Orders in its bar.")}</h3>${r.armies.length ? `<ul class="plain">${r.armies.map((a) => `<li class="waiting">${icon("flag")}<div><button type="button" class="link" data-go="army:${esc(a.id)}">${esc(a.name)}</button><br><span class="muted">${esc(a.text)}</span></div></li>`).join("")}</ul>` : `<p class="muted">No army has orders of its own.</p>`}</section>
</div>`;
}

/** Follow a press on the page. @param {string} press  data-rule: "what:value" */
export function pressRealmOrder(press, { selection, orders, ctx, refresh }) {
  const [what, value = ""] = press.split(":");
  orders.clearNotice("rules");
  if (what === "new") selection.rule = newRealmOrder(ctx(), value);
  else if (what === "cancel") selection.rule = null;
  else if (what === "edit") {
    const c = ctx();
    const o = c.state.players[c.playerId].realmOrders.find((x) => x.id === value);
    selection.rule = o ? { ...o } : null;
  } else if (what === "delete") orders.give({ type: "ClearRealmOrder", payload: { id: value }, section: "rules" });
  else if (what === "save") {
    if (selection.rule) orders.give({ type: "SetRealmOrder", payload: realmOrderPayload(selection.rule), section: "rules" }).then((ok) => { if (ok) { selection.rule = null; refresh(); } });
  } else if (selection.rule) selection.rule = changeRealmOrder(ctx(), selection.rule, what, value);
  refresh();
}
