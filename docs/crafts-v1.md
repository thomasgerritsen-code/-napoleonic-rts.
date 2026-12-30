# Ambachten: van grondstof naar product (`src/systems/economy/crafts-v1.js`)

Zonder de ketens komt een leger niet verder dan zijn eerste regiment. De getallen staan in `NRTS_CONFIG.crafts`,
de prijzen van elitetroepen in `troops`, die van de werken bij het werk zelf.

| Werk | Van | Naar | Nodig voor |
| --- | --- | --- | --- |
| Korenmolen | 4 graan | 5 brood | elke soldaat, en het rantsoen |
| Smederij | 3 ijzererts + 1 hout | 2 staal | elk musket, elite, kanonnen, zware muren (en opleiden gaat een kwart sneller) |
| Zagerij | 3 hout | 2 planken | kanonnen, kazerne, stal, gieterij, huizen, kerk, forten |
| Vissershut | vis | brood | rantsoen zonder molen |
| Jachthut | wild | brood en leer | rantsoen en leer |
| Veeboerderij | vee | voedsel en leer | ruiters, grenadiers, garde |

- De werken draaien vanzelf met de dorpelingen. Ze rusten als hun voorraad vol is (`room`), als er te weinig
  grondstof over is (`keep`) of als de speler ze stillegt (knop `craft-pause`, ook online).
- `start` is de beginvoorraad. Alleen houthakkerskamp, akker, ijzermijn en zagerij vragen niets wat gemaakt moet
  worden: daarmee kan iedereen altijd opnieuw beginnen. Op de markt is alles voor goud te koop.
- Het leger eet eerst brood. Is dat op, dan kookt het graan tot pap, en daar gaat twee keer zoveel van op (`porridge`).
- `goodsText`, `canAfford` en `pay` (`src/economy.js`) kennen alle goederen; schrijf prijzen nooit met de hand uit.
- De computer volgt dezelfde regels. Na zijn eerste kazerne gaan zagerij, smederij en molen voor (`needs`), daarna
  steengroeve en vee; hij houdt minder grondstof achter dan de speler (`ai`).
