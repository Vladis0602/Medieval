// The new-game screen (M12, D-163): pick the scenario, a realm on the map or in the list, the
// difficulty and the speed. It covers the page until Start is pressed; the game doesn't exist yet.

import { seafarer } from "../engine/index.js";
import { matchEnd } from "../engine/victory.js";
import { realmProfile } from "../engine/profile.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { patchHtml } from "./dom/patch.js";
import { esc } from "./html.js";
import { buildMapSvg, createMapModel, provinceFill, realmNameMarks } from "./map/mapSvg.js";
import { placeRealmNames, realmNameSpots } from "./map/realmNames.js";
import { hideSeaNames, SEA_NAMES_PPU, seaNameSizes } from "./map/seaLanes.js";
import { icon } from "./parts/icons.js";
import { savesHtml } from "./saves.js";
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
      special: seafarer(rules, world, r.id)?.text ?? "",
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
<dt>Plenty of</dt><dd>${list(r.plenty)}</dd></dl>${r.special ? `<p>${icon("ship")} ${esc(r.special)}</p>` : ""}</div>`;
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
 * @param {{rules: any, world: any, maps: any[], setup: import("./setup.js").Setup, realms: ReturnType<typeof realmChoices>, note?: string, saves?: string}} o  saves: savesHtml()
 */
export function newGameHtml({ rules, world, maps, setup, realms, note = "", saves = "" }) {
  const { levels } = rules.data.difficulty;
  const { paces } = rules.data.time;
  const hours = realHours(rules, world, setup.speed);
  return `<header class="ng-head"><div class="ng-title"><p class="ng-brand">Restless Crowns</p><h1 id="new-game-title">New game</h1></div>${scenariosHtml(maps, setup)}</header>
<div class="ng-realms">${saves}<section aria-labelledby="ng-realms-title"><h2 id="ng-realms-title">Choose your realm</h2><ul>${realms.map((r) => realmHtml(r, r.id === setup.realmId)).join("")}</ul></section></div>
<footer class="ng-foot">${segments("difficulty", "Difficulty", Object.entries(levels).map(([id, l]) => ({ id, name: l.name })), setup.difficulty, difficultyText(levels[setup.difficulty]))}
${segments("pace", "Pace", Object.entries(paces).map(([id, p]) => ({ id, name: p.name })), setup.pace, paces[setup.pace].text)}
${segments("speed", "Speed", START_SPEEDS, setup.speed, `A game takes about ${hours === 1 ? "an hour" : `${hours} hours`}. Pause or change speed at any time.`)}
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
  const seaNames = el.querySelector(".sea-names");
  const resize = () => {
    const [scale, placed] = [ppu(), placeRealmNames(spots, ppu(), model.proj)];
    names.innerHTML = realmNameMarks(placed, scale);
    if (!seaNames) return;
    for (const [k, v] of Object.entries({ visibility: scale >= SEA_NAMES_PPU ? "visible" : "hidden", ...seaNameSizes(scale) })) seaNames.setAttribute(k, v);
    hideSeaNames(seaNames, placed.map((n) => n.box), scale);
  };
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
 * Show the screen until a new game is chosen or a saved one goes on.
 * @param {{el: HTMLElement, behind: HTMLElement[], maps: any[], loaded: {rules: any, world: any, mapData: any}, wishes: any[],
 *   load: (mapId: string, scenarioId: string) => Promise<{rules: any, world: any, mapData: any}>,
 *   saves: {heads: import("../storage/saves.js").SaveHead[], remove: (id: string) => Promise<void>, resume: (head: any) => Promise<any>}, note?: string}} o
 *   behind: what it covers; resume: starts a saved game, or throws the reason why not
 * @returns {Promise<{setup: import("./setup.js").Setup, loaded: {rules: any, world: any, mapData: any}} | {resumed: any}>}
 */
export function askNewGame({ el, behind, maps, loaded, wishes, load, saves, note = "" }) {
  el.innerHTML = `<div class="ng-map" aria-hidden="true"></div><div class="ng-body"></div>`;
  const [mapEl, body] = /** @type {HTMLElement[]} */ ([...el.children]);
  let setup = completeSetup(loaded.rules, loaded.world, wishes);
  let realms, preview;
  let { heads } = saves;
  /** @type {{all: boolean, sure: string|null, busy: boolean}} */
  const list = { all: false, sure: null, busy: false };
  const draw = () => {
    patchHtml(body, newGameHtml({ ...loaded, maps, setup, realms, note, saves: savesHtml({ heads, levels: loaded.rules.data.difficulty.levels, paces: loaded.rules.data.time.paces, maps, ...list }) }));
    preview.show(setup.realmId);
  };
  const open = () => { realms = realmChoices(loaded.rules, loaded.world); preview = mountPreview(mapEl, loaded); draw(); };
  const choose = (change) => { note = ""; list.sure = null; setup = { ...setup, ...change }; draw(); };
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
  /** Uncover the page: the game's map uses the same shape ids, so this one goes. */
  const close = () => {
    watch.disconnect();
    el.hidden = true;
    el.innerHTML = "";
    for (const x of behind) x.inert = false;
  };
  const remove = async (id) => {
    if (list.sure !== id) { list.sure = id; draw(); return; }
    list.sure = null;
    try { await saves.remove(id); heads = heads.filter((h) => h.id !== id); note = ""; } catch (err) { note = `This save can't be deleted: ${err.message}.`; }
    draw();
  };
  return new Promise((resolve) => {
    const resume = async (id) => {
      if (list.busy) return;
      Object.assign(list, { busy: true, sure: null });
      note = "";
      draw();
      try {
        const resumed = await saves.resume(heads.find((h) => h.id === id));
        close();
        resolve({ resumed });
      } catch (err) { note = `This save can't be loaded: ${err.message}.`; list.busy = false; draw(); }
    };
    body.addEventListener("click", (e) => {
      const b = /** @type {HTMLElement} */ (e.target).closest("button");
      if (!b) return;
      if (b.dataset.realm) choose({ realmId: b.dataset.realm });
      else if (b.dataset.difficulty) choose({ difficulty: b.dataset.difficulty });
      else if (b.dataset.pace) choose({ pace: b.dataset.pace });
      else if (b.dataset.speed) choose({ speed: b.dataset.speed });
      else if (b.hasAttribute("data-start")) {
        if (list.busy) return;
        close();
        resolve({ setup, loaded });
      } else if (b.dataset.load) resume(b.dataset.load);
      else if (b.dataset.remove) remove(b.dataset.remove);
      else if (b.hasAttribute("data-all-saves")) { list.all = true; draw(); }
    });
  });
}
