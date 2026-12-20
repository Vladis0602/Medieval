# Historical review: Europe map, scenario 1200

Review of `map/europe/map.json` and `scenario-1200.json` against the situation around 1200, done before
the provinces get real regional borders. It checks names, seats, owners, culture, terrain and what land each
province's shape covers (key cities tested against the shapes after the real coastline, D-077).
**Status (2026-12-20, D-078):** groups A and B are applied, with three changes to the proposals: Upper Hungary's seat is
Abaújvár (near Kassa, so distances barely move) instead of Eger; Syrmia is renamed "Bács-Syrmia" and keeps Bács; Istria keeps
Pazin, since it is no longer Venetian. From C, Thuringia → Welf and Istria → minor are applied; from D, Magdeburg, Holland,
Friuli and Mecklenburg are added. Meissen's resource and the balance pass (VP, realm sizes, asymmetry) are the follow-up.
In the balance pass that followed (D-079), Istria went back to Venice and Meissen's resource became gold.
The tables below are the review as written, before these choices.

Groups:
- **A. Names and seats:** fixes with no effect on balance.
- **B. Land in the wrong province:** seed fixes in `shapes_src.json`. No effect on balance, because production doesn't depend on area.
- **C. Owners:** these change realm sizes, so they need a balance pass.
- **D. Missing provinces:** these change balance too.
- **E. Off-map by design:** for the map expansion after v1 (D-076).

Overall verdict: the 69 provinces are a sound simplification. Every one is a real region of 1200, most seats are right, and the realms and the two starting wars fit the year. The main problems:
- a few anachronistic seats;
- land drawn in the wrong province, mostly in the west and around Venice;
- one side of the German throne war (Thuringia);
- a handful of missing principalities that mattered in 1200.

## A. Names and seats (no balance effect)

| Province / realm | Now | Problem in 1200 | Proposed |
|---|---|---|---|
| Prussia | seat Truso | Truso was a Viking-age trading place, abandoned by the 10th century. Pagan Prussia had no towns in 1200. | No seat ("—", like Cumania); keep the coordinates |
| Rügen | seat Arkona | The temple fortress of Arkona was destroyed in 1168. The princes of Rügen (Jaromar I) then sat at Garz and Rugard (Bergen). | Rugard |
| Saxony (Welf) | name Saxony | The Duchy of Saxony went to the Ascanians (Bernhard of Anhalt) in 1180. The Welfs kept only their own lands around Brunswick and Lüneburg (made a duchy in 1235). | Rename the province **Brunswick** (seat stays Brunswick) |
| Upper Hungary | seat Kassa | Kassa is first recorded in 1230. | Eger (bishopric since c. 1009) |
| Syrmia | seat Bács | Bács is in Bácska, north of the Danube, not in Syrmia. | Seat Szerém, or rename the province "Bács & Syrmia" |
| Istria | seat Pazin | Pazin was the seat of the counts of Pazin (Gorizia), not Venetian. | Pola (Pula), a coastal town bound to Venice since the 1140s–1150s (if Venice keeps Istria, see C) |
| Kingdom of Poland | realm name | Poland had no crowned king between 1079 and 1295. In 1200 it was a group of Piast duchies under a senior duke in Kraków. | **Duchy of Poland** (or "Poland (Piast duchies)") |
| Meissen | main resource iron | The Freiberg silver strike (1168) made Meissen the richest mining land in Germany around 1200. | gold (silver is wealth in our resources). This changes production, so it belongs with the balance pass; listed here because it's a factual fix. |

Checked and fine: every other seat and name (Paris, Bruges, Troyes, Dijon, Nuremberg, Ulm, Regensburg, Brixen, Vienna, Graz, St. Veit, Prague, Olomouc, Eisenach, Meissen, Brandenburg, Münster, Cologne, Leuven, Roskilde, Lund, Viborg, Schleswig, Kraków, Poznań, Wrocław, Płock, Inowrocław, Esztergom, Székesfehérvár, Pozsony, Nyitra, Csanád, Gyulafehérvár, Zagreb, Knin, Zara, Venice, Tarnovo, Vidin, Sredets, Dristra, Constantinople, Adrianople, Philippopolis, Thessalonica, Ohrid, Dyrrhachium, Arta, Larissa, Corinth, Nicaea, Visoko, Halych, Segeberg, Milan, Rouen, Stettin, Gdańsk, Ras, Nancy, Verona). Terrain and resources are plausible; the earlier asymmetry choices (D-025) are design, not errors.

## B. Land in the wrong province (seed fixes, no balance effect)

Key cities tested against the current shapes:

| City | Now in | Should be | Why |
|---|---|---|---|
| **Ancona** | **Zara** | off-map Italy | **Bug from the real coastline (D-077):** a piece of the Italian coast went to the nearest seed across the Adriatic |
| Corfu | split between Dyrrhachium and Epirus | Epirus | one island, one province |
| Tours, Poitiers, Limoges | Île-de-France | off-map (Angevin / Aquitaine) | Touraine, Poitou and Limousin were King John's lands until 1203–04; Philip II's domain did not reach them |
| Angers, Le Mans | Normandy | Normandy is fine as "the Angevin lands", or off-map | Anjou and Maine were Angevin, like Normandy |
| Lyon, Clermont | Burgundy | off-map | Lyon belonged to the imperial Kingdom of Arles; Clermont was in Auvergne |
| Besançon | Burgundy (French) | Swabia or Upper Lorraine | The County of Burgundy was imperial and Staufer: Count Otto I, Philip of Swabia's brother, died in January 1200 |
| Mainz, Worms, Speyer, Frankfurt | Rhineland (Welf) | Franconia (Staufer) | The Middle Rhine was the Staufer heartland (Speyer was the imperial burial place). Cologne and Aachen were the Welf side. |
| Aachen | Brabant | Rhineland | The coronation city (Otto IV crowned there in 1198), next to Cologne |
| Magdeburg, Halle | Saxony (Welf) | Brandenburg, or a new province (see D) | Archbishop Ludolf of Magdeburg backed Philip, who held his Christmas court there in 1199 |
| Schwerin, Rostock | Holstein | Rügen / Pomerania side, or Mecklenburg (D) | Mecklenburg, not Holstein (Danish vassals) |
| Demmin | Holstein | Pomerania | A Pomeranian seat |
| Passau | Bohemia | Bavaria | A Bavarian bishopric |
| Volodymyr, Brest | Lesser Poland | Galicia | Volhynia was Roman the Great's own principality; he took Galicia in 1199 (the scenario already folds Volhynia into Galicia) |
| Elbing (area) | Pomerelia | Prussia | Pomesanian (Prussian) land; the town was founded by the Teutonic Order in 1237 |
| Aquileia, Udine | Venice | Carinthia, or Friuli (D) | The Patriarchate of Aquileia was an imperial principality; Venice held only the lagoon (the *dogado*) in 1200 |
| Treviso, Padua | Venice | Verona, or off-map | Independent communes of the Trevisan March |
| Bologna, Ravenna, Ferrara | Verona | off-map Italy | Romagna and Emilia: separate communes and the archbishopric of Ravenna |
| Genoa, Turin | Lombardy | off-map, or Genoa (D) | The Republic of Genoa; Piedmont (Savoy and Montferrat) |

Correct as drawn (sample): Rouen, Paris area, Reims, Amiens/Arras (royal since 1185–91), Strasbourg/Basel/Zürich/Constance (Swabia), Metz/Trier, Bremen/Hamburg (Welf-leaning), Lübeck (Holstein), Stralsund (the Rügen princes held this mainland), Salzburg (folded into Bavaria), Trieste/Pula, Skopje/Prilep (Byzantine), Belgrade (Hungary), Niš/Braničevo (folded into Serbia), Varna (Dobruja), Lublin/Sandomierz, Przemyśl/Halych, Suceava/Iași (Cumania), Cluj, Oradea, Bornholm (Scania), Odense (Zealand).

## C. Owners in 1200 (balance follow-up)

1. **Thuringia → Welf.** Landgrave Hermann I backed Philip in 1198 but went over to Otto IV in 1199. Philip only forced him back in 1204 (the siege of Weißensee). Making Thuringia Welf in 1200 is more accurate; today it is Staufer.
2. **Istria → not Venetian.** The March of Istria belonged to the counts of Andechs (and from 1209 to the Patriarch of Aquileia). Venice had only treaties with the coastal towns. Options:
   - keep it Venetian as a deliberate simplification (Venice then has two provinces);
   - make it an independent minor (Venice then has one).
3. **Flanders, Champagne and Burgundy are vassals, not royal domain.** Philip II's own domain was Île-de-France with Orléans, Bourges, Amiens and Artois. Count Baldwin IX of Flanders had fought Philip alongside Richard I until the Treaty of Péronne (January 1200). Keeping them French is a fair simplification for the game (the scenario notes should say so). The alternative, Flanders as a minor, would leave France very weak.
4. **Normandy:** King John's, until 1204. It's already modelled as a minor, and the scenario notes say so. Fine.

## D. Key provinces missing (balance follow-up)

Ranked by how much they mattered in 1200 and how much they would improve the map:

| # | Province | Seat | 1200 owner | Now folded into | Why it matters |
|---|---|---|---|---|---|
| 1 | **Magdeburg** | Magdeburg | Archbishopric, Staufer side | Saxony (Welf) | A major Staufer ally in the middle of the Welf heartland; it fixes the biggest wrong-side area in the throne war |
| 2 | **Holland** | Dordrecht or Haarlem | County (Dirk VII), minor | Brabant | A distinct county with its own wars against Brabant and Utrecht |
| 3 | **Friuli** | Cividale or Udine | Patriarchate of Aquileia (imperial) | Venice | The real buffer between Venice and Carinthia; Venice shrinks to its lagoon |
| 4 | **Mecklenburg** | Schwerin | Obotrite princes and the counts of Schwerin, Danish vassals | Holstein | It closes the Holstein–Pomerania gap; target of Danish expansion (Valdemar II, 1201+) |
| 5 | **Middle Rhine** (Mainz/Palatinate) | Mainz | Archbishopric of Mainz and the Palatinate (mixed sides) | Rhineland | The Staufer heartland; a seed fix (B) covers most of it without a new province |
| 6 | **Angevin Loire** (Anjou, Touraine, Maine) | Angers or Tours | King John | Normandy / Île-de-France | Philip's 1202–04 war is fought here; it would pair with Normandy as Angevin minors |
| 7 | **Genoa** | Genoa | Republic | Lombardy | Venice's great maritime rival (Genoese Crossbowmen are already an Italian unique unit) |
| 8 | **County of Burgundy** | Besançon | Staufer | Burgundy (French) | An imperial, Staufer county on France's border; a seed fix (B) is enough for v1 |

Smaller regions that can stay folded in (as the scenario notes say):
- **Low Countries:** Hainaut (Flanders/Brabant) and Liège (Brabant).
- **Germany:** Hesse and Lusatia.
- **Alps and Balkans:** Carniola, Zeta and Hum (Serbia), and Ragusa.
- **Macedonia:** the Prosek/Strumica lordship of Dobromir Chrysos (1197–1202).

Corinth and Nauplia under Leo Sgouros (an independent warlord around 1201–04) could become a v1.5 event, not a province.

## E. Off-map by design (map expansion after v1, D-076)

These lie inside the map frame but are drawn as off-map land; they fit the "extend the Europe map" plan:
- **Italy south of the Po:** Tuscany, Pisa, the Papal States, and the Kingdom of Sicily (Frederick II, a child, under Innocent III's guardianship).
- **France south of the Loire:** Aquitaine/Gascony, Toulouse, Auvergne, Provence, Savoy and the Kingdom of Arles.
- **Rus:** Kiev (taken by Roman the Great in 1201/1203), Turov–Pinsk and Polotsk.
- **Baltic lands:** Lithuania, and Livonia (Riga founded in 1201, the Sword Brothers in 1202).
- **Sweden:** including Gotland/Visby.
- **Byzantine Anatolia and Rum:** Smyrna, the Thrakesion theme, and the Sultanate of Rum.

## Suggested order

1. **A + B now** (one PR): names, seats and seed fixes, including the Ancona bug. No balance change, so no balance pass needed.
2. **C + D** after a decision on which to take. Then one balance pass covers everything: VP, realm sizes, the asymmetry check, difficulty, and the headless games. A sensible minimum is Thuringia → Welf, Magdeburg, Holland, Friuli and Mecklenburg (+4 provinces).
