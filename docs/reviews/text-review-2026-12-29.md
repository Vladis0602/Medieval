# Text review, 2026-12-29

Every window opened with real content (England and France on day 15 of a match, PC 1400 × 900, plus the main ones on an emulated phone), its visible words and the height of its content counted before and after. The question was: does a player need this sentence every time, once, or never? Built as D-287.

## Verdict
Three habits made the windows wordy: a rule was printed every time instead of once on request; the same fact stood there twice (a bar and a sentence, a name in the title and on the button); and lists used two lines per row.

## Before and after
| Window | Words | | Content height (px) | |
|---|---|---|---|---|
| | before | after | before | after |
| Diplomacy | 218 | 135 | 1800 | 1507 |
| Diplomacy, a realm at war opened | 301 | 190 | 2246 | 1890 |
| Trade | 133 | 91 | 859 | 820 |
| Trade, contract | 161 | 98 | 952 | 863 |
| Orders | 136 | 67 | 848 | 730 |
| Who leads the army | 169 | 63 | 438 | 367 |
| News (a whole match) | 1412 | 1013 | 5821 | 4637 |
| Victory and ranking | 554 | 344 | 2783 | 1602 |
| Menu | 266 | 61 | 2047 | 1188 |
| Army bar, 9 companies | 120 | 96 | 438 | 438 |
| Fleet bar | 56 | 36 | 312 | 291 |
| Court | 114 | 109 | 820 | 820 |

The Court hardly shrinks in words, because its traits were already one word each there; their effects, printed in the army's commander card, are tooltips now.

## What changed
| Where | Before | Now |
|---|---|---|
| Rulers and commanders | "martial 7 (+10% damage) · Brave, Cavalry Master (+15% ...)" | Chips: martial skill and traits. The effect is the tooltip. |
| Trade | Goods as words, the way and the loss as sentences | Icons, "12 d 11 h, 2945 km · 25% lost"; the way and toll behind an "i" |
| Diplomacy | Two lines per realm, alliances as sentences | One line per realm: shield, trust, state. Allies and enemies as shields |
| Orders, taxes, fleet tasks, sieges, forced march | The rule under every choice | A short line; the rule behind the "i" |
| News | "Day 14 · 23:50" on every line | A heading per day, the hour on the line |
| Ranking | Every realm listed under the alliances | Folded, one click away |
| Menu | The full list of keys | Folded under "Controls" |

## The rule for new texts
1. A window shows what is the case and what can be done. Why, and how a rule works, sits behind the "i" (`ui/parts/info.js`) or in the tooltip of the thing itself.
2. **Warnings, prices and reasons why something is refused stay visible words.**
3. A fact stands once: a bar with its number needs no sentence.
4. Icons may replace the names of the goods, never the names of units and buildings.
5. An "i" opens on hover, keyboard focus and tap.

## Left as it is, on purpose
New-game screen, province window (made compact in D-227), battle report, chronicle, overview and army list; battle forecasts; questions that ask for confirmation, such as leaving an alliance.

## Open, a matter of taste
- The overview on the left (197 words) is the longest text that is always on screen. It could show only what needs attention.
- The News keep every arrival and finished building. A filter (all, war, realm) would help more than shorter lines.
- The army bar shows its supply and recovery as lines; they could become icons with numbers.
