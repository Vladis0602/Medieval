# Proposal: tidier routes and better spread resources (both maps)

2026-12-27. **Built (D-237)**, with one difference: Mecklenburg keeps grain on the current map, because with horses Hungary had no surplus left to trade. From the comments on the test copy. Built already (D-236): the 50 km limit for crossings without a Port, Artois, Scotland, Norway, shorter names.

## 1. Routes that cross or run side by side

33 pairs on All Europe and 19 on the current map (`europe`), counting roads, crossings and sea routes. Four kinds, four cures:

| Kind | Where | Cure |
|---|---|---|
| **A. Two crossings to the same shore** | Jutland–Zealand and Schleswig–Zealand (both maps) | **Remove Jutland–Zealand.** Jutland goes by Schleswig, or by ship |
| **B. Two roads leave one town in the same direction** | Carinthia–Croatia / –Slavonia / Istria; Esztergom–Pozsony / Transdanubia–Pozsony; Greater Poland and Masovia–Lesser Poland; Thessalonica–Thessaly / –Ohrid; Epirus–Hellas–Thessaly; Lothian–Fife / –Moray; Lisbon–Coimbra / –Extremadura; Galloway–Ulster. Current map also: Holland–Westphalia / –Rhineland, Dyrrhachium–Ohrid / –Epirus, Tarnovo, Sredets and Serbia–Vidin | **Crossroads as drawing:** one shared stretch, then a fork. Armies still march from town to town and nothing changes in the rules |
| **C. A road crosses a coast road or a sea route of the same province** | Croatia and Quarnero, Dyrrhachium, Hellas, Genoa, Venice, Vestland, Viken, Constantinople, Bithynia, Scania, Epirus | The coast road starts on the land road and forks off it, or the port moves along the shore |
| **D. Two sea routes, or a crossing and a sea route, cut each other on the water** | Rügen (three routes), Devon, Finland, Zara, Galloway | Move the ports along the shore; for Rügen–Zealand give up the crossing, because ships go there |

**Recommended:** A, B, C and D as above. The validator then refuses any new crossing pair, so it stays tidy.

**Not recommended now:** forks where an army can really turn off to another town. That is a new rule for marching, for forts on roads and for the bots, and for little gain.

## 2. Resources

The rule, as agreed: every realm lacks at least one resource. A realm of up to 5 provinces lacks 1 or 2, a larger one exactly 1. The validator will check it on both maps. Each change below fits the terrain, and with all of them together every realm keeps the rule (checked with the validator's own formulas).

### Changes that make realms keep the rule

| Province | Now | New | Map | Why |
|---|---|---|---|---|
| Saxony (Welfs) | gold | iron | both | They lack 3 today. Harz ores |
| Burgundy (France) | gold | iron | both | France has 6 provinces with Artois and lacks 2; it also breaks up the gold block Flanders–Rhine |
| Venice | gold | timber | current | It lacks 3 with only 2 provinces |
| Istria (Venice) | timber | iron | current | as above |
| Franconia, Swabia (Empire) | timber, grain | iron | current | The Empire has 12 provinces and lacks 2 |
| Bohemia (Empire) | iron | gold | current | as above; silver mines |
| Dyrrhachium (Byzantium) | gold | timber | All Europe | 12 provinces and lacks 2 |
| Rostov (Vladimir) | grain | horses | All Europe | It lacks 3 today |

### Changes that break up blocks of the same resource

| Province | Now | New | Map |
|---|---|---|---|
| Brabant | gold | horses | both |
| Schleswig, Mecklenburg | grain | horses | both |
| Lithuania, Smolensk, Novgorod, Volhynia, Finland, Ovruch | timber | iron | All Europe |
| Prussia, Vodia, Turov | timber | gold | All Europe (amber, the Neva trade, river tolls) |
| Budjak, Dnieper Steppe | horses | grain | All Europe |

| Largest block of neighbours with one resource | Before | After |
|---|---|---|
| Timber, north-east (All Europe) | 22 provinces | 5 |
| Horses, steppe (All Europe) | 9 | below 5 |
| Gold, Flanders to Burgundy (both) | 6 | below 5 |
| Grain, Denmark (both) | 6 on the current map, 7 on All Europe | below 5 |
| **New:** iron, Burgundy to Istria (current map) | – | **8** |
| **New:** grain, Poland to the steppe (All Europe) | – | **7** |

The two new blocks are the price of these choices. The reasons (ores, amber) are plausible history, not looked up yet; I would check them before building.
