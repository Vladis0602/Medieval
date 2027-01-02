// The new-game screen (M12, D-163): pick the scenario, a realm on the map or in the list, the
// difficulty, the length and the speed. It covers the page until Start is pressed; the game doesn't exist yet.

import { hasPort, seafarer } from "../engine/index.js";
import { matchEnd } from "../engine/victory.js";
import { realmProfile } from "../engine/profile.js";
import { MS_PER_HOUR } from "../engine/time.js";
import { patchHtml } from "./dom/patch.js";
import { esc, hexColor } from "./html.js";
import { MIN_ZOOM } from "./map/camera.js";
import { provinceFill } from "./map/mapSvg.js";
import { mountMap } from "./map/mapView.js";
import { knowArms } from "./parts/arms.js";
import { goodsHtml } from "./parts/goods.js";
import { icon, shieldIcon } from "./parts/icons.js";
import { hasNews, openWhatsNew } from "./panels/whatsNew.js";
import { VERSION } from "./releases.js";
import { savesHtml } from "./saves.js";
import { completeSetup, START_SPEEDS } from "./setup.js";

const RATINGS = { easy: "Easier", medium: "Medium", hard: "Harder" };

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
      first: firstRank(world, r.id) < Infinity, intro: r.intro ?? "", ruler: r.ruler ?? null,
      provinces: own.length, vp: own.reduce((n, pid) => n + world.provinces[pid].vp, 0), vpTotal: world.vpTotal,
      special: seafarer(rules, world, r.id)?.text ?? "",
      enemies: wars.flatMap((w) => (w.a === r.id ? [name(w.b)] : w.b === r.id ? [name(w.a)] : [])),
      lacks: profile?.deficits ?? [], plenty: profile?.surpluses ?? [],
    };
  }).sort((a, b) => Number(b.playable) - Number(a.playable) || byFirst(world, a.id, b.id));
}

/** Where a realm stands among those the scenario names as good for a first game. */
const firstRank = (world, id) => { const i = (world.scenario.firstGame ?? []).indexOf(id); return i < 0 ? Infinity : i; };

const byFirst = (world, a, b) => { const [x, y] = [firstRank(world, a), firstRank(world, b)]; return x === y ? 0 : x - y; }; // Infinity − Infinity is no number

/** What the game is, for someone who has never seen it. */
const aboutText = (years) => `Rule a realm of the Middle Ages for ${years === 1 ? "a year" : `${["", "", "two", "three"][years] ?? years} years`}. Conquer, trade and make allies: the realm or alliance with the most victory points wins.`;

/** What a level of difficulty.json does, in plain words. */
export function difficultyText({ startResourcesPct: pct, startMoraleAdd: morale }) {
  const change = (n, unit, what) => (n === 0 ? null : `${Math.abs(n)}${unit} ${n > 0 ? "more" : "less"} ${what}`);
  const parts = [change(pct - 100, "%", "gold and goods"), change(morale, "", "morale")].filter(Boolean);
  return parts.length ? `You start with ${parts.join(" and ")}; the others start as usual.` : "You start as the scenario sets it.";
}

/** The years a game set up like this lasts. */
export const yearsOf = (rules, world, { length }) => rules.data.time.lengths[length]?.years ?? world.scenario.victory.matchYears;

/** Real hours a whole game takes at a speed, to the nearest half. */
const realHours = (rules, years, speed) => Math.round((2 * matchEnd(rules, { years })) / MS_PER_HOUR / rules.time.gameSpeeds[speed]) / 2;

const list = (items) => (items.length ? esc(items.join(", ")) : "—");
/** Goods, each with its icon. */

function detailsHtml(r) {
  const s = r.ruler;
  return `<div class="ng-details">${r.intro ? `<p>${esc(r.intro)}</p>` : ""}<dl class="tip-rows">
${s ? `<dt>Ruler</dt><dd>${esc(s.name)}, ${s.age} · martial ${s.martial}</dd>` : ""}
<dt>Provinces</dt><dd>${r.provinces}, with ${r.vp} of ${r.vpTotal} victory points</dd>
<dt>At war with</dt><dd>${r.enemies.length ? list(r.enemies) : "nobody"}</dd>
<dt>Lacks</dt><dd>${goodsHtml(r.lacks, "—")}</dd>
<dt>Plenty of</dt><dd>${goodsHtml(r.plenty, "—")}</dd></dl>${r.special ? `<p>${icon("ship")} ${esc(r.special)}</p>` : ""}</div>`;
}

function realmHtml(r, chosen) {
  const style = hexColor(r.color) ? ` style="--realm:${r.color}"` : "";
  const note = r.playable ? r.rating : "Played by a bot";
  return `<li><button type="button" class="ng-realm" data-realm="${esc(r.id)}" aria-pressed="${chosen}"${r.playable ? "" : " disabled"}${style}>${shieldIcon(r.color)}<span class="ng-name">${esc(r.name)}</span><span class="badge">${esc(note)}</span></button>${chosen ? detailsHtml(r) : ""}</li>`;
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
 * @param {{rules: any, world: any, maps: any[], setup: import("./setup.js").Setup, realms: ReturnType<typeof realmChoices>, note?: string, saves?: string, news?: boolean, good?: boolean}} o  saves: savesHtml(); news: this version is new to the player; good: the note is no refusal
 */
export function newGameHtml({ rules, world, maps, setup, realms, note = "", saves = "", news = false, good = false }) {
  const { levels } = rules.data.difficulty;
  const { paces, lengths } = rules.data.time;
  const hours = realHours(rules, yearsOf(rules, world, setup), setup.speed);
  const firsts = realms.filter((r) => r.first), rows = (list) => `<ul>${list.map((r) => realmHtml(r, r.id === setup.realmId)).join("")}</ul>`;
  return `<header class="ng-head"><div class="ng-title"><p class="ng-brand">Restless Crowns</p><h1 id="new-game-title">New game</h1></div><p class="ng-about">${esc(aboutText(yearsOf(rules, world, setup)))}</p>${scenariosHtml(maps, setup)}
<div class="ng-links"><button type="button" class="btn btn-secondary" data-news>What's new in ${esc(VERSION)}${news ? ` <span class="badge ng-fresh">New</span>` : ""}</button><button type="button" class="btn btn-secondary" data-from-file>Load a save file</button></div></header>
<div class="ng-realms">${saves}<section aria-labelledby="ng-realms-title"><h2 id="ng-realms-title">Choose your realm</h2>${firsts.length ? `<h3>Good for a first game</h3>${rows(firsts)}<h3>All other realms</h3>` : ""}${rows(realms.filter((r) => !r.first))}</section></div>
<footer class="ng-foot">${segments("difficulty", "Difficulty", Object.entries(levels).map(([id, l]) => ({ id, name: l.name })), setup.difficulty, difficultyText(levels[setup.difficulty]))}
${segments("pace", "Pace", Object.entries(paces).map(([id, p]) => ({ id, name: p.name })), setup.pace, paces[setup.pace].text)}
${segments("length", "Length", Object.entries(lengths).map(([id, l]) => ({ id, name: l.name })), setup.length, lengths[setup.length]?.text ?? `${yearsOf(rules, world, setup)} years, as the scenario has it.`)}
${segments("speed", "Speed", START_SPEEDS, setup.speed, `About ${hours === 1 ? "an hour" : `${hours} hours`} a game. You can change it later.`)}
<div class="ng-go"><button type="button" class="btn ng-start" data-start>Start as ${esc(realms.find((r) => r.id === setup.realmId).name)}</button><p class="${good ? "ng-good" : "blocked"}" role="status">${esc(note)}</p></div></footer>`;
}

/**
 * The game's own map, to zoom and move, with the chosen realm lit and the rest darkened. A click or tap picks a realm.
 * Armies are left out: they aren't what you choose by.
 */
function mountPreview(el, { rules, mapData, world }, start, onRealm) {
  const ownerOf = (id) => start.provinces[id].owner;
  const map = mountMap(el, { mapData, world, view: start, keyboard: false, isPort: (p) => hasPort(rules, p), onTap: ({ province }) => { if (province) onRealm(ownerOf(province)); } });
  return {
    show: (realmId) => map.setFills(() => Object.fromEntries(world.provinceIds.map((id) => [id, provinceFill(world, ownerOf(id), ownerOf(id) !== realmId)]))),
    /** Zoomed in, bring a realm picked in the list into view. */
    find(realmId) { if (map.camera().zoom > MIN_ZOOM) map.centerOn(start.realms[realmId].capital); },
    destroy: map.destroy,
  };
}

/**
 * Show the screen until a new game is chosen or a saved one goes on.
 * @param {{el: HTMLElement, behind: HTMLElement[], maps: any[], loaded: {rules: any, world: any, mapData: any}, wishes: any[],
 *   load: (mapId: string, scenarioId: string) => Promise<{rules: any, world: any, mapData: any}>,
 *   opening: (loaded: any) => any, saves: {heads: import("../storage/saves.js").SaveHead[], remove: (id: string) => Promise<void>, toFile: (id: string) => Promise<string>, fromFile: (file: File) => Promise<any>, resume: (head: any) => Promise<any>}, note?: string}} o
 *   opening: the state a scenario starts from, for the map; behind: what it covers; resume: starts a saved game, or throws the reason why not
 * @returns {Promise<{setup: import("./setup.js").Setup, loaded: {rules: any, world: any, mapData: any}} | {resumed: any}>}
 */
export function askNewGame({ el, behind, maps, loaded, wishes, load, opening, saves, note = "" }) {
  el.innerHTML = `<div class="ng-map map-area"></div><div class="ng-body"></div>`;
  const [mapEl, body] = /** @type {HTMLElement[]} */ ([...el.children]);
  let setup = completeSetup(loaded.rules, loaded.world, wishes);
  let realms, preview;
  let { heads } = saves;
  let news = hasNews(heads.length > 0);
  let good = false; // the note tells of something that worked
  /** @type {{all: boolean, sure: string|null, busy: boolean}} */
  const list = { all: false, sure: null, busy: false };
  const draw = () => {
    patchHtml(body, newGameHtml({ ...loaded, maps, setup, realms, note, good, news, saves: savesHtml({ heads, levels: loaded.rules.data.difficulty.levels, paces: loaded.rules.data.time.paces, maps, ...list }) }));
    preview?.show(setup.realmId);
  };
  const open = () => { knowArms(loaded.world.scenario.realms); realms = realmChoices(loaded.rules, loaded.world); preview?.destroy(); preview = null; mapEl.innerHTML = ""; draw(); drawMap(); };
  /** The map takes longer than all the rest: it comes once the choices are on the screen (D-324). */
  const drawMap = () => {
    cancel();
    let timer = 0;
    const frame = requestAnimationFrame(() => { timer = setTimeout(() => { preview = mountPreview(mapEl, loaded, opening(loaded), pickOnMap); preview.show(setup.realmId); }); });
    cancel = () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  };
  let cancel = () => {};
  const choose = (change) => { note = ""; list.sure = null; setup = { ...setup, ...change }; draw(); };
  const pickOnMap = (realmId) => {
    if (!realms.some((r) => r.id === realmId && r.playable)) return;
    choose({ realmId });
    body.querySelector(`[data-realm="${CSS.escape(realmId)}"]`)?.scrollIntoView({ block: "nearest" });
  };
  /** Another scenario: the same choices where they exist there. */
  const change = async (value) => {
    const [mapId, scenarioId] = value.split("/");
    try {
      loaded = await load(mapId, scenarioId);
      note = "";
      setup = completeSetup(loaded.rules, loaded.world, [setup]);
      open();
    } catch (err) { good = false; note = `This scenario can't be loaded: ${err.message}`; draw(); }
  };
  for (const b of behind) b.inert = true;
  el.hidden = false;
  open();
  body.addEventListener("change", (e) => { const s = /** @type {HTMLSelectElement} */ (e.target); if (s.matches("[data-scenario]")) change(s.value); });
  /** Uncover the page: the game's map uses the same shape ids, so this one goes. */
  const close = () => {
    cancel();
    preview?.destroy();
    el.hidden = true;
    el.innerHTML = "";
    for (const x of behind) x.inert = false;
  };
  const remove = async (id) => {
    if (list.sure !== id) { list.sure = id; draw(); return; }
    list.sure = null;
    try { await saves.remove(id); heads = heads.filter((h) => h.id !== id); note = ""; } catch (err) { good = false; note = `This save can't be deleted: ${err.message}.`; }
    draw();
  };
  const toFile = async (id) => {
    try { note = `Your browser saves it as ${await saves.toFile(id)}.`; good = true; } catch (err) { good = false; note = `This save can't be put in a file: ${err.message}.`; }
    draw();
  };
  const fromFile = async (file) => {
    try {
      const head = await saves.fromFile(file);
      heads = [head, ...heads];
      list.sure = null;
      note = `Loaded from the file: ${head.realmName}. It is the first of your saved games now.`;
      good = true;
    } catch (err) { good = false; note = `This file can't be loaded: ${err.message}.`; }
    draw();
  };
  /** Ask for a file, with the browser's own window. */
  const askFile = () => {
    const input = Object.assign(document.createElement("input"), { type: "file" });
    input.addEventListener("change", () => { if (input.files[0]) fromFile(input.files[0]); });
    input.click();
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
      } catch (err) { good = false; note = `This save can't be loaded: ${err.message}.`; list.busy = false; draw(); }
    };
    body.addEventListener("click", (e) => {
      const b = /** @type {HTMLElement} */ (e.target).closest("button");
      if (!b) return;
      if (b.dataset.realm) { choose({ realmId: b.dataset.realm }); preview?.find(b.dataset.realm); }
      else if (b.dataset.difficulty) choose({ difficulty: b.dataset.difficulty });
      else if (b.dataset.pace) choose({ pace: b.dataset.pace });
      else if (b.dataset.length) choose({ length: b.dataset.length });
      else if (b.dataset.speed) choose({ speed: b.dataset.speed });
      else if (b.hasAttribute("data-start")) {
        if (list.busy) return;
        close();
        resolve({ setup, loaded });
      } else if (b.dataset.load) resume(b.dataset.load);
      else if (b.dataset.file) toFile(b.dataset.file);
      else if (b.hasAttribute("data-from-file")) askFile();
      else if (b.hasAttribute("data-news")) { news = false; draw(); openWhatsNew(); }
      else if (b.dataset.remove) remove(b.dataset.remove);
      else if (b.hasAttribute("data-all-saves")) { list.all = true; draw(); }
    });
  });
}
