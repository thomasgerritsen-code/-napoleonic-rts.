# Kaarten

Een slag wordt gespeeld op de kaart uit `?kaart=<id>` (keuze in het startmenu, wordt onthouden).
Zonder `kaart` en bij de fortscenario's geldt **Het Rivierdal**, de eerste kaart. Die staat
nog in de bestanden waar hij ontstond (v06, v066, v067, map-expansion-v7, open-map-v1); voor die kaart is
`__BATTLE_MAP__` `null` en verandert er niets.

Online kan op de kaarten met `online: true` (en hun id in `MAPS` van `src/network/match-rooms.js`). De host kiest de
kaart in de lobby; hij staat in de uitnodiging, en wie met alleen de kamercode op een andere kaart binnenkomt, laadt
vanzelf de goede. Op De Eilanden gaan de schepen mee over de lijn: de
simulatie vaart ze, spelers sturen het bevel `ship` (`ships-v1.js`, `obey`), en van een vijandelijk schip komt alleen
mee wat er aan te zien is.

Alle andere kaarten staan in `src/maps/battle-maps.js`: wegen, rivier (van noord naar zuid, y loopt
op), bruggen (op een punt van de rivier), dorpen, bossen, heuvels, bessen en de drie posten.

**De Bergpas** (`bergpas`, `rocky`): twee bergruggen met de rivier ertussen. Naast de weg zijn de
hellingen zwaar (`src/maps/mountain-pace-v1.js`: infanterie 62%, ruiters 42%, kanonnen 30% van het tempo)
en de routeplanner rekent dat mee. De wegen lopen door de passen.

**De Eilanden** (`eilanden`, `sea`, `islands`): twee thuiseilanden en drie eilandjes met de posten, in zee.
De rivier van de oude bestanden ligt hier ver buiten de kaart. `src/maps/sea-v1.js` rondt de kusten af,
legt een raster met de afstand tot de kust en beantwoordt daaruit elke vraag over water; het tekenen van de
grond gebruikt dezelfde kusten uit `gamemap.json`. `seed` kiest de akkers (1805: beide kanten evenveel).

De schepen staan in `src/systems/naval/ships-v1.js`: een eigen lijst, geen eenheden. Een order naar een ander
eiland is genoeg: het regiment gaat naar het strand, een vrij transportschip haalt het op en zet het aan
land, daarna marcheert het verder. Tik met een regiment op een schip om het alleen aan boord te nemen. Schepen
komen uit de haven (aan de kust); fregatten vechten op zee en beschieten de kust. De Britten doen hetzelfde.
Na een mislukte landing halen de Britten tussen twee aanvallen hun overlevenden op, en een schip dat leeg terug
zou varen neemt mee wie in de buurt staat (`fetchHome`, `takeBack`). Een schip dat bij een leeg strand ligt vraagt
na een halve minuut nog een keer en vaart na nog een minuut weg (`idle`). Verhalen: `ships-home-v1.spec.js`.
Tekenwerk: `src/systems/rendering/ship-art-v1.js`, platen uit `scripts/render-iso-ships.py`.

**Meren** (`src/maps/lakes-v1.js`): Het Rivierdal en De Bergpas hebben er elk twee, even ver van beide
hoofdkwartieren. Ze tellen als water zonder brug; troepen lopen eromheen, vissers werken aan de oever en in de
winter dragen ze net als de rivier. Verander je een meer, exporteer dan ook `rivierdal` (schrijft alleen de meren
in `graphics-lab/assets/iso/game/gamemap.json`) en schilder de grond opnieuw.

## Een kaart toevoegen

1. Schrijf hem in `battle-maps.js`.
2. `node scripts/export-battle-map.js <id> http://127.0.0.1:4191` leest hem terug uit het draaiende spel
   → `graphics-lab/assets/iso/maps/<id>/gamemap.json`.
3. `python3 scripts/export-field-sites.py --map <id>` → `src/maps/<id>-land.js` (akkers, weiden, groen);
   zet dat script in `play.html` na `greenery-data.js`.
4. `python3 scripts/render-iso-gamemap.py --map <id>` schildert de grond (proef: `--ppm 5 --samples 6 --land 6`),
   `python3 scripts/make-light-assets.py` maakt `ground-light.webp`.
5. Kaartje in het startmenu (`index.html`, `src/menu/map-<id>.webp`) en een test in `tests/battle-maps-v1.spec.js`.

Verandert er iets aan wegen, rivier, bossen, heuvels of dorpen, doe dan 2 t/m 4 opnieuw.
