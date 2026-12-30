# Steengroeve en goudmijn (`src/systems/economy/pits-v1.js`)

- Op elke kaart liggen vaste vindplaatsen: per hoofdkwartier één steengrond en één goudader, en één goudader in het midden om om te vechten. Alleen daar kan een steengroeve of goudmijn staan. De server kiest de plekken en stuurt ze online mee.
- Het werk loopt via `larder-v1.js` (vaste handen per gebouw, `goods` in de instellingen).
- **Steen** betaalt mee aan metselwerk (`cost.mason` in de instellingen): 1 steen vervangt 2 hout. Zonder steen kosten muren gewoon hout.
- **Goud** is geld: op de markt koopt en verkoopt het alles, en het betaalt de soldij (`pits.pay`). Betaalde troepen vinden sneller hun moed terug.
- Tekeningen: `scripts/iso_town_buildings.py` (`PITS`), gerenderd met `render-iso-props.py --out .../iso/trades`, sneeuw met `render-iso-snow.py`.
