# Werkafspraken voor AI-assistenten (ChatGPT/Codex en Claude)

Twee assistenten werken tegelijk aan dit spel, op dezelfde branch
(`claude/continue-updates-o6whr4`, PR #329). Deze afspraken houden het werk van
de een heel als de ander pusht.

## Waar het werk nu heen gaat (besluit van de eigenaar, 10 november 2026)

- Sinds 4 december 2026: terug naar de grote, uitgebreide webversie
  (`play.html?view=iso`), zo licht mogelijk. De lichte modus
  (`src/foundation/light-mode.js`, standaard aan voor spelers, schakelaar in het
  startmenu, `?licht=0/1`) bepaalt wat er geladen en getekend wordt, nooit de
  simulatie. Nieuw werk houdt de lichte modus licht; test met
  `tests/light-mode-v1.spec.js`. De simpele versie in `simple/` blijft staan.
- (Eerder, 1 december 2026:) de eigenaar wilde een simpele 2.5D-versie in JavaScript.
  Die staat los in `simple/` (ES-modules `.mjs`, geen bouwstap, hergebruikt de
  sprites uit `graphics-lab/assets/`). Nieuw werk aan het spel gaat daarheen;
  houd hem klein, overzichtelijk en snel op de telefoon. Test met
  `tests/simple-2.5d.spec.js`.
- De webversie (JavaScript: `play.html`, `src/`) wordt weer verder gebouwd, met
  voorrang voor snelheid (vloeiend spelen, ook op de telefoon) en de 2.5D-weergave
  (`?view=iso`: `src/systems/rendering/iso-view-v1.js`, `iso-gl-scene-v1.js`,
  `iso-gpu-v1.js` en de Blender-sprites in `graphics-lab/assets/`).
- Draai `npm run test:fast` bij elke wijziging aan web of `scripts/`, en de
  Playwright-specs die bij het onderwerp horen (zoals `tests/iso-*.spec.js`).
- De Godot-versie (`godot/`) blijft staan zoals hij is (laatste build 111); geen
  nieuw werk daar tenzij de eigenaar erom vraagt. Het besluit van 3 november
  (alleen Godot, alleen 3D) is hiermee vervallen.

## Voor je begint en voor je pusht

1. Haal eerst de laatste stand op: `git fetch origin` en daarna
   `git merge --ff-only origin/claude/continue-updates-o6whr4` (of een gewone
   merge als je al eigen commits hebt).
2. Nooit `git push --force`, nooit rebasen of amenden van commits die al gepusht
   zijn. Bij een geweigerde push: eerst ophalen en mergen, dan opnieuw pushen.
3. Kleine, losse commits per onderwerp, en meteen pushen als ze klaar en getest
   zijn. Lang ongepusht werk is de grootste bron van conflicten.

## Code van de ander

- Breid uit in plaats van te herschrijven. Een bestand dat de ander recent heeft
  aangepast (`git log -3 -- <bestand>`): alleen het nodige veranderen, en in de
  commit uitleggen waarom.
- Gedrag van de ander niet stilletjes terugdraaien. Is iets echt fout, repareer
  het dan gericht en noem de oorzaak in de commit.
- Nieuwe functionaliteit liefst in een eigen module (`src/systems/...`), aangehaakt
  met de gebruikelijke wrapper (`const base = fn; fn = function (...) { ... }`).

## Laden en cache

- Het spel is `play.html`; `index.html` is het startmenu. Nieuwe scripts komen in
  `play.html`.
- Verander je een script, verhoog dan zijn `?build=`-parameter in `play.html`
  (of in `src/foundation/legacy-facades.js` voor de scripts die daar laden), anders
  ziet de browser de oude versie.
- Online (Vercel en GitHub Pages) voegt `scripts/bundle-play.js` de scripts van
  `play.html` samen tot een paar bundels; in de repository en de tests blijven ze
  los. Een script dat een naam van een later script noemt (ook in `typeof`)
  begint vanzelf een nieuwe bundel, dus de laadvolgorde blijft zoals in `play.html`.
  Houd scripts strict (`'use strict'` bovenaan), anders laadt het los.
- `desktop/` maakt er een Windows-programma van (Electron): `npm run dist` daar,
  of de workflow *Windows program* op GitHub. Het programma bevat een eigen kopie
  van het spel; aan de game zelf hoeft daarvoor niets te veranderen.

## Testen voor een push

- `npm run test:fast` (audit en headless tests).
- De gerichte browsertests:
  `git status --short | awk '{print $2}' | node scripts/select-focused-tests.js`
  en die lijst draaien met `npx playwright test <bestanden> --project=chromium`.
- Raakt het gevecht of de beweging: ook `tests/golden-battle-v1.spec.js`,
  `tests/golden-battle-combat-v11.spec.js` en `tests/movement-coverage.spec.js`.
- Een test nooit uitschakelen of overslaan om groen te krijgen.

## Prestaties

- Het spel moet grote veldslagen (300-400 man) vloeiend draaien. Per eenheid per
  simulatiestap (60 per seconde) zo weinig mogelijk werk: geen scans over alle
  eenheden (gebruik `combatBuckets` of de ruimtelijke index), en zoek doelen niet
  vaker dan nodig (`src/systems/performance/target-search-cadence-v1.js` houdt een
  doel 0,1 s vast).
- Tekenen: plaatjes via `drawScenery`/`drawSprite` in
  `src/systems/rendering/iso-view-v1.js`, zodat de caches ze gebruiken. Geen
  `getImageData` per frame.
