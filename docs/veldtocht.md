# De veldtocht

Zes slagen die bij elkaar horen: De brug, Het dorp, De veldslag, Het beleg, De wallen, De pas.
In het menu staat een stafkaart met een vlag per slag; een slag gaat open als de slag ervoor is gewonnen.

- `src/campaign/chapters-v1.js`: de hoofdstukken (legers, doel, verhaal, versterkingen) en de voortgang
  (`localStorage` `nrts-veldtocht`). Een nieuwe slag is een nieuw hoofdstuk hier, met een plek (`pin`) op de stafkaart.
- `src/systems/scenario/campaign-v1.js`: de slag zelf, via `play.html?slag=<id>`. Zet de legers neer, voert de vijand
  aan (`guard`: posten houden; `attack`: de gewone commandant), bepaalt de uitslag en toont opdracht en rapport.
  De twee hoofdstukken in het fort lopen op `fort-scenario-v1.js` (`scenario=verover|verdedig`).
- `src/menu/campaign-map.js` en `src/campaign/campaign.css`: de kaart in het menu en het uiterlijk.

Medailles: een voor winnen, een voor weinig verlies, een voor snel winnen (of voor nog minder verlies). Elke medaille
geeft een regiment in de volgende slagen een overwinning aan ervaring; na drie medailles in de slag ervoor sluit de Garde aan.
Land, tegenstander en sterkte zijn die van het menu. De sterkte bepaalt hoeveel mannen de vijand heeft,
ook in de slagen om het fort. Wie van zijn regiment wegloopt tot ver buiten het veld telt niet meer mee als strijder.
