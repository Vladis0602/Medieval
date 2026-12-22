# UI review and plan (before M6)

Reviewed 2026-12-21 on the build after D-102, by playing it in Chromium at 1440×900, 1920×1080 and as a Pixel 7
(412×839). Figures marked **measured** come from that session. The work is milestone **M5.5** in `MILESTONES.md`;
the decision is D-103.

**Verdict.** The rules behind the UI are good: route preview, battle forecast, reasons for every refused order.
The presentation is the problem. The game is laid out like a web page (header, page, form, footer), and everything
about a place goes into one long text column. Genre games are laid out as a full-screen map with small, separate
windows on top. A few real defects make it feel worse than the layout alone would.

Target, on the real map: [`wireframes/ui-v2.html`](wireframes/ui-v2.html) (`?screen=army` for the army view; resize
below 900 px for mobile).

| Now | Target |
|---|---|
| ![Now](wireframes/ui-m5-before.jpg) | ![Target](wireframes/ui-v2.jpg) |

## 1. Defects to fix first

These are bugs, not taste. **Fixed since the review:** B1 and B5 (D-104).

| # | What happens | Evidence | Cause and fix |
|---|---|---|---|
| B1 | **Panel buttons mostly don't work while something is being built and the game runs.** | Measured: a click held 90 ms gave 0 of 10 orders at the default speed; 10 of 10 when paused. | The queue's progress is part of the panel's HTML, so `provincePanel.js` replaces the whole panel about 13 times a second (35 at x5000). The button is gone before the mouse comes up. Update changing numbers and bars in place; never replace a button under the pointer. This also loses keyboard focus. |
| B2 | **With an army selected, most of the map means "road", not "province".** | Measured share of land that targets a road at the default zoom: 43% at 1440×900, 34% at 1080p, **77% on the phone**. | `roadAtClient` runs before the province test (7 px mouse, 14 px touch). My own test attack on Thuringia became "hold the road to Brunswick", 4 d 8 h away. Default to the province; hold a road only on purpose (see U5). |
| B3 | **Selecting an army can show no army.** | Measured: with the panel scrolled to Build, the army section opens 900 px above the visible part. | The army shares the province's scroll position. Goes away with a separate army bar (U4). |
| B4 | **The map jumps when a panel opens.** | Measured: 180 px sideways at 1440 px. On the phone the map shrinks to half height and zooms out. | The panel takes space from the map (D-073). Float windows over the map (U1). |
| B5 | **Keys 1–4 don't change speed**, though GDD §21 lists them. | Tested; there is no handler. | Add them. |
| B6 | **You can't merge or split armies.** | The engine has `Merge` and `Split` (D-092); nothing in `/ui` calls them. | Add them to the army bar (U4). M5's "Done when" doesn't need them, but M6's levies do. |

## 2. Shortfalls against the genre

Severity: 🔴 hurts every session · 🟠 often · 🟡 polish. The Crusader Kings 3 points on the outliner, map modes and
alerts were checked against published guides; the Supremacy points are from general knowledge of the genre.

| Area | Now | Genre norm | Sev. |
|---|---|---|---|
| **Screen use** | The map is letterboxed: at 1440×900 the land map covers 55% of the map area, the rest is empty sea. The game opens on all of Europe, not on your realm. | The map fills the screen; you start zoomed on your capital. | 🔴 |
| **Province panel** | One column of 3,159 px in a 764 px window (**4 screens**; 11 on the phone, where 293 px show). 26 buttons. Land, climate and culture come first; Recruit starts at 560 px and Build at 1,350 px. | Key numbers on top, then tabs. | 🔴 |
| **Your realm at a glance** | No list of your armies, provinces, queues or wars. To find an army you search the map. | CK3's outliner; Supremacy's army and province lists. | 🔴 |
| **War and peace** | Nothing shows who you are at war with. You learn it from a refused march. | War list, coloured on the map and in every tooltip. | 🔴 |
| **Army control** | Army details and orders sit inside the province panel, above that province's land and buildings. Hovering an army describes the province. | A separate army bar with command buttons; army tooltip. | 🔴 |
| **What needs me now?** | Only past events (cards, News). Nothing says "3 provinces are building nothing" or "this army is idle". | Alert icons for things you can act on, one click to get there. | 🟠 |
| **Icons** | Almost none. Costs read "1,050 gold · 150 iron · 150 grain · 100 manpower". Units and buildings are names only. | An icon for every resource, unit and building; missing resources in red. | 🟠 |
| **Time controls** | Speeds are "x168", "x336", "x5000"; the last is a debug speed. No season or victory points shown. | Pause ▶ ▶▶, with date and season beside them. | 🟠 |
| **Top bar** | Two rows (92 px) on PC, five (199 px, 24% of the screen) on the phone. Mixes play controls with dev links and the realm picker. | One row: realm, resources, date, speed, menu. | 🟠 |
| **Status bar** | 44 px (70 on the phone) for a permanent hint and debug text (tick, seed, layout). | None. | 🟠 |
| **Map reading** | One view. No realm names; neutral lands look alike. Garrisons don't show. All roads are always drawn, so the zoomed-out map looks like a wire mesh. Army markers cover names. | Map modes; big realm names when zoomed out, provinces when zoomed in; detail appears with zoom. | 🟠 |
| **Tooltips** | One level, only on the map. Resources use the browser's own slow tooltip, which touch can't reach. | Tooltips on every number, with where it comes from. | 🟠 |
| **Feedback** | An accepted order gives no confirmation; the panel just changes. | Button press, route line, short confirmation. | 🟡 |
| **Look** | Arial panels under Georgia bars, one flat brown for every button, emoji mixed with drawn symbols, so it looks different on each device. Selected and normal buttons differ by a contrast of only 1.8 : 1. | One type system, one icon set, clear main and secondary buttons. | 🟡 |
| **Overlaps** | News opens over the province panel. | Windows have fixed places. | 🟡 |

**Keep:** engine-checked reasons on blocked buttons, route preview, battle forecast, 44 px touch targets (all pass),
parchment palette, smooth pan and zoom, and the overlay layer (D-083).

## 3. Recommendations

**U1 · Full-screen map, floating windows.** The map never resizes. Windows have fixed places: the thing you're
looking at on the left, lists on the right, the selected army at the bottom centre, map modes bottom right. The
camera needs padding so a selected province is never under a window, also at the map's edge. Start on the capital.

**U2 · One top bar.** Realm shield (opens the realm window), six resource icons with stock and rate, date with season
and victory points, pause and two speeds, News, menu. x5000, seed, tick, Simulator and Headless move behind
`?debug=1`. The realm picker moves into the menu until M12. The status bar goes.

**U3 · Province window with tabs.** Header and four key numbers (morale, income, fort, VP) always visible, then
Overview / Build / Recruit / Troops. Build shows **slots as tiles** (built, in progress, empty) instead of a list.
Things you can't do yet are grouped and folded. Never more than about 1.5 screens per tab. The window remembers its
tab when you click another province.

**U4 · Army bar.** Selecting an army opens its own bar: unit icons with strength, then Move, Halt, Split, Merge, Raid,
Retreat to. It leaves room for the commander (M8) and siege stances (M7). The province window doesn't open by itself.

**U5 · Orders.** Right-click (PC) or Move then tap (mobile) always targets the **province**. Holding a road is
explicit: hold Shift on PC; on mobile, a "Hold the road" choice in the confirm card. Then a short confirmation.

**U6 · Outliner.** A folding list on the right: Wars, Armies, In progress. Click to select and centre. On mobile it's
the Armies and Realm tabs.

**U7 · Alerts.** Round icons under the top bar for what you can act on *now*: under attack, capture choice waiting,
idle army, nothing being built, upkeep unpaid. Clicking goes through them one by one. They disappear when solved.
News stays the history.

**U8 · Map modes and zoom detail.** Realms (default), War and peace, Terrain, Economy; supply joins in M6. Zoomed out:
realm names, no roads. Zoomed in: province names, then roads. Roads also show while an army is selected. A mode only
recolours the provinces, a rare base-map change, so it fits D-083.

**U9 · Tooltips.** One shared component for map, army, resources, buttons and units, with the breakdown of each number.
On touch, long-press opens the same card. CK3's tooltips inside tooltips are **not** worth it now.

**U10 · Visual system.** Colour, size and spacing variables; one font for text and one for headings; three button
types (main, secondary, danger); one SVG icon set for about 40 things. No emoji.

**U11 · Mobile.** Top bar of two short rows (about 85 px instead of 199), bottom tabs (Map, Realm, Armies, News,
Menu), and a sheet that drags between small, half and full. The army bar and confirm card sit above the tabs.
Landscape phones get the sheet at the side; today only 241 of 412 px is left for the map.

### Measures of success

| Check | At M5 | Goal | After M5.5 (2026-12-21) |
|---|---|---|---|
| Panel clicks that work while building at default speed | 0 of 10 | 10 of 10 | 10 of 10 (PC and Pixel 7 emulation) |
| Province window, PC | 4 screens | ≤ 1.5 per tab | 1.4 at most (France's capital, 1440 × 900) |
| Map share of the screen, phone, nothing selected | 68% | ≥ 80% | 83% (Pixel 7) |
| Clicks from anywhere to any of your armies | search the map | 1 | PC: 1 in the list; phone: 2 (Armies tab, then the army) |
| Map movement when a window opens | 180 px | 0, unless the selection would be hidden | 0 |
| Land that targets a province by default, phone | 23% | 100% | 100% |

## 4. Not in this milestone

New rules, sound, animation beyond short transitions, 3D or painted art, character portraits (M8), diplomacy and
trade windows (M10), new game and save/load screens (M12). They reuse the window, tab, tooltip and icon parts.

## 5. Choices for you

All four recommendations were confirmed on 2026-12-21 (D-103).

1. **Windows float over the map** instead of shrinking it. Reverses D-073. *Recommended: yes.*
2. **Road holding needs Shift** (PC) or an explicit choice (mobile). Changes D-097's input, not its rules.
   *Recommended: yes.*
3. **Icons:** draw a simple set in the repo, or use game-icons.net (free, CC BY 3.0, needs a credit line; check the
   licence before importing). *Recommended: draw the ~40 in one style; no licence duty.*
4. **Fonts:** system fonts, or one open medieval-style heading font stored in the repo (roughly 30–60 KB).
   *Recommended: the heading font, so every device looks the same.*
