# De eigen nederzetting (`src/systems/economy/town-v1.js`)

Rond het hoofdkwartier groeit een nederzetting: **gehucht → dorp → marktstadje**. De rang volgt alleen uit wat er
staat: inwoners (huizen, 30 in het hoofdkwartier) en het aantal *verschillende* werken. Brandt er iets af, dan zakt
hij weer. Beide spelers en de computer hebben dezelfde regels; de getallen staan in `NRTS_CONFIG.town`.

| Werk | Wat het doet |
| --- | --- |
| Markt | ruilt 100 van de ene voorraad voor de andere; betere prijs naarmate de nederzetting groter is |
| Korenmolen | maalt graan tot brood (`docs/crafts-v1.md`) |
| Zagerij | zaagt hout tot planken |
| Smederij | smeedt erts tot staal; kazerne, stal en gieterij werken een kwart sneller |
| Kerk | eigen troepen in de omtrek krijgen moed terug |

Vanaf dorp dragen de bewoners elke minuut bij. Er zijn geen boeren voor nodig. De bewoners op straat
(`rural-life-v1.js`, `town()`) zijn alleen beeld. Tekeningen: `markethall` en `church` in `scripts/render-iso-props.py`
(uit in `iso/trades`), sneeuw met `scripts/render-iso-snow.py --only ...`.
