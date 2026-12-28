// map.html (D-221): the maps as a game starts with them, to zoom and look at. The game's own drawing and data, but
// no clock, no bots and no save: only the state of the first moment, which never changes.

import { hasPort, placeName, seasonAt } from "../engine/index.js";
import { createGame, loadMapList } from "../host/loadGame.js";
import { esc, label } from "../ui/html.js";
import { mountMap } from "../ui/map/mapView.js";
import { knowArms } from "../ui/parts/arms.js";
import { icon, iconSprite, realmShield } from "../ui/parts/icons.js";

const $ = (id) => /** @type {any} */ (document.getElementById(id));
const CLOSE = 5; // how far a found province is zoomed in at least
let shown = null; // the map on screen
let turn = 0; // the last map asked for

/** What the card says of a province. */
function cardHtml(pid, { world, state, rules }) {
  const g = world.provinces[pid], p = state.provinces[pid], owner = world.realms[p.owner];
  const roads = g.neighbors.map((n) => `<li>${icon("road")} ${esc(world.provinces[n.id].name)} <span class="muted">${n.link === "land" ? "" : `${esc(label(n.link))}, `}${Math.round(n.km)} km</span></li>`);
  const seas = Object.keys(world.seas?.zones ?? {}).filter((z) => world.seas.zones[z].coasts.includes(pid)).map((z) => `<li>${icon("anchor")} ${esc(placeName(world, z))}${g.coast?.[z] ? ` <span class="muted">${Math.round(g.coast[z])} km from the town to the shore</span>` : ""}</li>`);
  return `<button type="button" class="btn btn-secondary btn-icon" data-close aria-label="Close">${icon("close")}</button><h2>${esc(g.name)}</h2>
<p>${owner?.minor ? "" : realmShield(owner?.color)}${esc(g.seat)} · ${esc(owner?.name ?? "")}${state.realms[p.owner]?.capital === pid ? ", its capital" : ""}</p>
<p class="muted">${[label(g.terrain), label(g.resource), ...g.features.map(label), `${label(g.culture)} culture`].map(esc).join(" · ")}</p>
<p>${esc(rules.data.buildings.fortifications.levels.find((l) => l.level === p.fortLevel)?.name ?? (p.fortLevel ? `Fort level ${p.fortLevel}` : "No walls"))}${hasPort(rules, p) ? ", Port" : ""}</p><ul>${roads.join("")}${seas.join("")}</ul>`;
}

/** Show a map; `key` is "mapId/scenarioId". */
async function open(key) {
  const mine = ++turn, [mapId, scenarioId] = key.split("/");
  const { engine: { rules }, world, mapData, state } = await createGame(mapId, scenarioId, 1);
  if (mine !== turn) return;
  knowArms(world.scenario.realms);
  shown?.map.destroy();
  $("card").hidden = true;
  $("find").value = "";
  const select = (pid) => {
    $("card").hidden = !pid;
    if (pid) $("card").innerHTML = cardHtml(pid, { world, state, rules });
  };
  const map = mountMap($("map"), { mapData, world, view: state, buildingOrder: Object.keys(rules.data.buildings.buildings), isPort: (p) => hasPort(rules, p), seasonOf: (v) => seasonAt(rules.terrain, v.time, world.scenario.startSeason), onSelect: select, onTap: ({ province }) => shown?.map.select(province ?? null) });
  shown = { map, byName: new Map(mapData.provinces.map((p) => [p.name.toLowerCase(), p.id])) };
  $("names").innerHTML = mapData.provinces.map((p) => p.name).sort().map((n) => `<option value="${esc(n)}">`).join("");
}

/** Look for the province that is typed: its whole name, or on Enter the first that begins with it. */
function find(first = false) {
  const text = $("find").value.trim().toLowerCase();
  const id = shown && text && (shown.byName.get(text) ?? (first ? [...shown.byName].find(([n]) => n.startsWith(text))?.[1] : null));
  if (!id) return;
  const { map } = shown;
  map.select(id);
  map.setCamera({ ...map.camera(), zoom: Math.max(CLOSE, map.camera().zoom) }); // zoomed out there is nothing to move
  map.centerOn(id);
}

const fail = (e) => { $("map").innerHTML = `<p class="map-loading">The map could not be loaded: ${esc(e.message)}</p>`; };
document.body.insertAdjacentHTML("afterbegin", iconSprite());
$("find").addEventListener("input", () => find());
$("find").addEventListener("keydown", (e) => { if (e.key === "Enter") find(true); });
$("card").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) shown.map.select(null); });
$("map-pick").addEventListener("change", (e) => open(e.target.value).catch(fail));
loadMapList().then((maps) => {
  $("map-pick").innerHTML = maps.flatMap((m) => m.scenarios.map((s) => `<option value="${esc(m.id)}/${esc(s.id)}">${esc(s.name)}</option>`)).join("");
  // ?map=europe opens another one first. The main map comes first by itself.
  const want = new URLSearchParams(location.search).get("map") ?? maps[0].id;
  $("map-pick").value = [...$("map-pick").options].find((o) => o.value.startsWith(`${want}/`))?.value ?? $("map-pick").options[0].value;
  return open($("map-pick").value);
}).catch(fail);
