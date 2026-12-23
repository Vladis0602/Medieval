// The new-game screen (M12, D-163): pick the scenario, a realm on the map or in the list, the
// difficulty and the speed. It covers the page until Start is pressed; the game doesn't exist yet.

import { matchEnd } from "../engine/victory.js";
import { realmProfile } from "../engine/profile.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { patchHtml } from "./dom/patch.js";
import { esc } from "./html.js";
import { buildMapSvg, createMapModel, provinceFill, realmNameMarks } from "./map/mapSvg.js";
import { realmNameSpots } from "./map/realmNames.js";
import { icon } from "./parts/icons.js";
import { completeSetup, START_SPEEDS } from "./setup.js";

const RATINGS = { easy: "Easier", medium: "Medium", hard: "Harder" };
const HEX = /^#[0-9a-fA-F]{6}$/;

/** The scenario as it starts, in the shape of a game state: enough for the map and the profiles. */
export function startView(world) {
  const { provinces } = world.scenario;
  const capital = (id) => world.provinceIds.find((pid) => provinces[pid].owner === id && provinces[pid].capital) ?? null;
  return {
    provinces: Object.fromEntries(world.provinceIds.map((pid) => [pid, { owner: provinces[pid].owner }])),
    realms: Object.fromEntries(world.realmIds.filter((id) => !world.realms[id].minor).map((id) => [id, { capital: capital(id) }])),
  };
}

/** What the screen says about each major realm, those you can play first. */
export function realmChoices(rules, world) {
  const view = startView(world);
  const wars = world.scenario.startingWars ?? [];
  const name = (id) => world.realms[id].name;
  return world.scenario.realms.map((r) => {
    const own = world.provinceIds.filter((pid) => view.provinces[pid].owner === r.id);
    const profile = realmProfile(rules, world, view, r.id);
    return {
      id: r.id, name: r.name, color: r.color ?? null, playable: world.realms[r.id].playable, rating: RATINGS[r.difficulty] ?? "",
      intro: r.intro ?? "", ruler: r.ruler ?? null,
      provinces: own.length, vp: own.reduce((n, pid) => n + world.provinces[pid].vp, 0), vpTotal: world.vpTotal,
      enemies: wars.flatMap((w) => (w.a === r.id ? [name(w.b)] : w.b === r.id ? [name(w.a)] : [])),
      lacks: profile?.deficits ?? [], plenty: profile?.surpluses ?? [],
    };
  }).sort((a, b) => Number(b.playable) - Number(a.playable));
}

/** What a level of difficulty.json does, in plain words. */
export function difficultyText({ startResourcesPct: pct, startMoraleAdd: morale }) {
  const change = (n, unit, what) => (n === 0 ? null : `${Math.abs(n)}${unit} ${n > 0 ? "more" : "less"} ${what}`);
  const parts = [change(pct - 100, "%", "gold and goods"), change(morale, "", "morale")].filter(Boolean);
  return parts.length ? `Your realm starts with ${parts.join(" and ")}. The other realms play the same.` : "Your realm starts as the scenario sets it.";
}

/** Real hours a whole game takes at a speed, to the nearest half. */
const realHours = (rules, world, speed) => Math.round((2 * matchEnd(rules, world)) / MS_PER_HOUR / rules.time.gameSpeeds[speed]) / 2;

const list = (items) => (items.length ? esc(items.join(", ")) : "—");

function detailsHtml(r) {
  const s = r.ruler;
  return `<div class="ng-details">${r.intro ? `<p>${esc(r.intro)}</p>` : ""}<dl class="tip-rows">
${s ? `<dt>Ruler</dt><dd>${esc(s.name)}, ${s.age}</dd><dt>Martial skill</dt><dd>${s.martial}</dd>` : ""}
<dt>Provinces</dt><dd>${r.provinces}</dd>
<dt>Victory points</dt><dd>${r.vp} of ${r.vpTotal}</dd>
<dt>At war with</dt><dd>${r.enemies.length ? list(r.enemies) : "nobody"}</dd>
<dt>Lacks</dt><dd>${list(r.lacks)}</dd>
<dt>Plenty of</dt><dd>${list(r.plenty)}</dd></dl></div>`;
}

function realmHtml(r, chosen) {
  const style = HEX.test(r.color ?? "") ? ` style="--realm:${r.color}"` : "";
  const note = r.playable ? r.rating : "Played by a bot";
  return `<li><button type="button" class="ng-realm" data-realm="${esc(r.id)}" aria-pressed="${chosen}"${r.playable ? "" : " disabled"}${style}>${icon("shield")}<span class="ng-name">${esc(r.name)}</span><span class="badge">${esc(note)}</span></button>${chosen ? detailsHtml(r) : ""}</li>`;
}

const segments = (name, title, options, chosen, note) => `<fieldset class="ng-option"><legend>${esc(title)}</legend><div class="ng-segments">${options.map((o) =>
  `<button type="button" class="btn btn-secondary" data-${name}="${esc(o.id)}" aria-pressed="${o.id === chosen}">${esc(o.name)}</button>`).join("")}</div><p class="muted">${esc(note)}</p></fieldset>`;

const scenariosHtml = (maps, setup) => {
  const all = maps.flatMap((m) => m.scenarios.map((s) => ({ m, s })));
  const now = all.find(({ m, s }) => m.id === setup.mapId && s.id === setup.scenarioId);
  if (all.length < 2) return `<p class="ng-scenario">${esc(now?.s.name ?? "")}</p>`;
  return `<label class="ng-scenario">Scenario <select data-scenario>${maps.map((m) => `<optgroup label="${esc(m.name)}">${m.scenarios.map((s) =>
    `<option value="${esc(`${m.id}/${s.id}`)}"${m.id === setup.mapId && s.id === setup.scenarioId ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</optgroup>`).join("")}</select></label>`;
};

/**
 * Everything but the map.
 * @param {{rules: any, world: any, maps: any[], setup: import("./setup.js").Setup, realms: ReturnType<typeof realmChoices>, note?: string}} o
 */
export function newGameHtml({ rules, world, maps, setup, realms, note = "" }) {
  const { levels } = rules.data.difficulty;
  const hours = realHours(rules, world, setup.speed);
  return `<header class="ng-head"><h1 id="new-game-title">New game</h1>${scenariosHtml(maps, setup)}</header>
<section class="ng-realms" aria-labelledby="ng-realms-title"><h2 id="ng-realms-title">Choose your realm</h2><ul>${realms.map((r) => realmHtml(r, r.id === setup.realmId)).join("")}</ul></section>
<footer class="ng-foot">${segments("difficulty", "Difficulty", Object.entries(levels).map(([id, l]) => ({ id, name: l.name })), setup.difficulty, difficultyText(levels[setup.difficulty]))}
${segments("speed", "Speed", START_SPEEDS, setup.speed, `A whole game takes about ${hours} hours. You can pause or change the speed at any time.`)}
<div class="ng-go"><button type="button" class="btn ng-start" data-start>Start as ${esc(realms.find((r) => r.id === setup.realmId).name)}</button><p class="blocked" role="status">${esc(note)}</p></div></footer>`;
}

/** The map with the realms' names; `show` picks out one realm and darkens the rest. */
function mountPreview(el, { mapData, world }) {
  const model = createMapModel(mapData);
  const view = startView(world);
  const ownerOf = (id) => view.provinces[id].owner;
  const ppu = () => Math.min(el.clientWidth / model.proj.width, el.clientHeight / model.proj.height) || 0.3;
  el.innerHTML = buildMapSvg(model, world, view, { ppu: ppu() });
  const spots = realmNameSpots(model, world, ownerOf, (r) => view.realms[r]?.capital);
  const names = el.querySelector(".realm-names");
  names.removeAttribute("visibility");
  const resize = () => { names.innerHTML = realmNameMarks(spots, ppu()); };
  resize();
  return {
    resize,
    show(realmId) {
      for (const p of el.querySelectorAll("[data-province]")) p.setAttribute("fill", provinceFill(world, ownerOf(p.dataset.province), ownerOf(p.dataset.province) !== realmId));
    },
    realmAt: (target) => { const pid = target.closest?.("[data-province]")?.dataset.province; return pid ? ownerOf(pid) : null; },
  };
}

/**
 * Show the screen until a game is chosen.
 * @param {{el: HTMLElement, behind: HTMLElement[], maps: any[], loaded: {rules: any, world: any, mapData: any}, wishes: any[],
 *   load: (mapId: string, scenarioId: string) => Promise<{rules: any, world: any, mapData: any}>}} o  behind: what it covers
 * @returns {Promise<{setup: import("./setup.js").Setup, loaded: {rules: any, world: any, mapData: any}}>}
 */
export function askNewGame({ el, behind, maps, loaded, wishes, load }) {
  el.innerHTML = `<div class="ng-map" aria-hidden="true"></div><div class="ng-body"></div>`;
  const [mapEl, body] = /** @type {HTMLElement[]} */ ([...el.children]);
  let setup = completeSetup(loaded.rules, loaded.world, wishes);
  let realms, preview;
  let note = "";
  const draw = () => {
    patchHtml(body, newGameHtml({ ...loaded, maps, setup, realms, note }));
    preview.show(setup.realmId);
  };
  const open = () => { realms = realmChoices(loaded.rules, loaded.world); preview = mountPreview(mapEl, loaded); draw(); };
  const choose = (change) => { note = ""; setup = { ...setup, ...change }; draw(); };
  /** Another scenario: the same choices where they exist there. */
  const change = async (value) => {
    const [mapId, scenarioId] = value.split("/");
    try {
      loaded = await load(mapId, scenarioId);
      note = "";
      setup = completeSetup(loaded.rules, loaded.world, [setup]);
      open();
    } catch (err) { note = `This scenario can't be loaded: ${err.message}`; draw(); }
  };
  for (const b of behind) b.inert = true;
  el.hidden = false;
  open();
  const watch = new ResizeObserver(() => preview.resize());
  watch.observe(mapEl);
  mapEl.addEventListener("click", (e) => {
    const realmId = preview.realmAt(e.target);
    if (!realms.some((r) => r.id === realmId && r.playable)) return;
    choose({ realmId });
    body.querySelector(`[data-realm="${CSS.escape(realmId)}"]`)?.scrollIntoView({ block: "nearest" });
  });
  body.addEventListener("change", (e) => { const s = /** @type {HTMLSelectElement} */ (e.target); if (s.matches("[data-scenario]")) change(s.value); });
  return new Promise((resolve) => {
    body.addEventListener("click", (e) => {
      const b = /** @type {HTMLElement} */ (e.target).closest("button");
      if (!b) return;
      if (b.dataset.realm) choose({ realmId: b.dataset.realm });
      else if (b.dataset.difficulty) choose({ difficulty: b.dataset.difficulty });
      else if (b.dataset.speed) choose({ speed: b.dataset.speed });
      else if (b.hasAttribute("data-start")) {
        watch.disconnect();
        el.hidden = true;
        el.innerHTML = ""; // the game's map uses the same shape ids
        for (const x of behind) x.inert = false;
        resolve({ setup, loaded });
      }
    });
  });
}
