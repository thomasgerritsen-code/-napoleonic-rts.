# Verdedigingswerken in de tijd van Napoleon: onderzoek en updateprompt

Onderzoek van 28 december 2026 voor de fortonderdelen van het spel (`fieldworks-v1`,
`fort-posts-v1`, `siege-v1`, `fort-gates-v1`). De bronnen zijn gelezen als uittreksels uit
zoekresultaten, niet als hele boeken. Waar bronnen verschillen staan beide waarden.
**(eigen kennis)** betekent: niet in de gevonden bronnen teruggezien, dus eerst nazoeken
voordat er iets op gebaseerd wordt.

## 1. Hoe het werkte

| Onderdeel | Hoe het was | Wat het deed |
|---|---|---|
| Borstwering | Aarde, laag en dik. Torres Vedras: 8 tot 14 voet dik. Tegen musketten noemen bronnen 2,5 tot 7 voet, tegen een twaalfponder 7 tot 10 voet. | Aarde vangt kogels op; hoge dunne muren breken. |
| Vuurtrede (banket) | Opstap achter de borstwering. | Schieten over de rand, laden in dekking. |
| Droge gracht | Torres Vedras: 15 of 16 voet breed, 10 tot 12 voet diep, pal voor de borstwering. | Houdt de storm op onder vuur en levert de aarde voor de wal. |
| Redoute | Gesloten veldwerk met gracht. Torres Vedras: meestal 200 tot 300 man en 3 tot 6 kanonnen. | Steunpunt dat naar alle kanten verdedigt. |
| Flèche | Pijlvormig werk met open achterkant, zoals bij Borodino. | Vuur naar voren; reserves kunnen er van achteren in. |
| Bastion en courtine | Vijfhoek die uit de muur steekt, met twee facen en twee flanken; de muur ertussen heet courtine. | De flanken bestrijken de muur en het bastion ernaast: geen dode hoek. |
| Ravelijn | Los werk in de gracht voor de courtine, vaak voor de poort. | Beschermt de poort. |
| Glacis en bedekte weg | Flauwe helling buiten de gracht, met daarachter een beschut pad. | Aanvaller loopt open in het vuur; de muur zelf is moeilijk te raken. |
| Schietgat en geschutsbedding | Opening in de borstwering met een houten vloer van ongeveer 10 bij 14 voet; kanonnen circa 20 voet uit elkaar. | Kanon schiet uit dekking. |
| Schanskorven, takkenbossen, zandzakken | Korven met aarde, bundels rijshout. | Snel dekking voor kanonnen en graafwerk; takkenbossen vullen ook de gracht. |
| Verhakking | Bomen met gescherpte takken naar de vijand, stammen deels ingegraven. | Houdt infanterie vast onder vuur. |
| Palissade en stormpalen | Palen van 8 tot 9 voet, 3 tot 4 voet ingegraven; stormpalen liggen schuin uit de wal. | Hek in gracht of achterkant; stormpalen tegen klimmen. |
| Spaanse ruiters | Balk van 10 tot 12 voet met punten. | Sluit een weg, poort of bres. |
| Wolfskuilen | Trechters, 6 voet breed en diep, soms met een paal erin; voor de gracht. | Breekt de aanloop van infanterie en ruiterij. |

## 2. Hoe een belegering verliep

- Loopgraven kwamen in stappen dichterbij: eerste parallel op rond 600 yards, daarna een
  tweede parallel voor de bresbatterijen. Bij Ciudad Rodrigo (1812) begon de tweede in de nacht
  van 13 op 14 januari en waren er op de 19e twee bressen.
- Een bres vroeg zware kanonnen: vierentwintigponders. In Badajoz schoten er veertien acht dagen
  op 400 tot 600 yards zonder bruikbare bres. Voor Burgos (1812) had Wellington maar drie
  achttienponders, en het beleg mislukte.
- De storm: vrijwilligers voorop, zakken of takkenbossen in de gracht, ladders mee (in Badajoz
  twaalf per voorhoede van 500 man).
- De verdediger maakte de bres dicht tussen het zwijgen van de kanonnen en de storm, met
  eggen, voetangels en spaanse ruiters. In Burgos trok het garnizoen zich terug op een tweede linie.
- Boerderijen werden forten: Hougoumont kreeg schietgaten, opstapjes van meubels en stenen en
  een gebarricadeerde zuidpoort; de noordpoort bleef open voor versterking en munitie.
  Munitie was het zwakke punt.

## 3. Wat dit voor ons spel betekent

1. **Diepte in plaats van hoogte.** Een fort is een reeks: hindernis, gracht, borstwering, reserve.
   Nu is er alleen een muur.
2. **Hindernissen werken alleen onder vuur.** Ze vertragen en doden zelf niemand; wie ze
   niet bestrijkt, heeft er niets aan.
3. **Flankvuur is de kern.** Hoekwerken moeten de muur ernaast kunnen bestrijken.
4. **Aarde naast steen.** De stenen muur past bij een vesting of ommuurde hoeve. Een veldwerk
   uit deze tijd is van aarde, hout en vlechtwerk, en hoort sneller en goedkoper te zijn.
5. **Ronde schiettoren.** Losse kanontorens (Martellotorens, Napoleons modeltorens van 1811)
   bestonden **(eigen kennis)**: laag en dik, geen middeleeuwse kantelen.
6. **De bres is een gevecht,** geen gat: de verdediger moet hem kunnen versperren.
7. Afstanden in het spel zijn sterk verkort. Neem verhoudingen over, geen meters.

## 4. Updateprompt

> Verbeter de verdedigingswerken van het spel, historisch passend bij 1800-1815. Lees eerst
> `AGENTS.md`, dit document en de laatste tien commits op `main`. Pak **één** stap: de
> bovenste uit de lijst hieronder die nog open staat, en werk die helemaal af.
>
> Eisen aan elke stap:
> - **Echt nut:** het onderdeel verandert hoe je verdedigt of aanvalt, met een duidelijk
>   nadeel (prijs, bouwtijd, zwakke kant). Hindernissen vertragen; ze doden niet zelf.
> - **Beide kanten:** de Britse belegering (`siege-v1`) weet ermee om te gaan. Niemand mag
>   ingesloten raken of vastlopen; eigen troepen gebruiken poort of bres.
> - **Losse delen:** apart te bouwen, te beschadigen en te herstellen, via `addTool` in
>   `fieldworks-v1` en in een eigen module.
> - **Tekenstijl:** gerenderd met `scripts/render-iso-fieldworks.py` in dezelfde Blender-studio
>   als huizen en torens, vloeiend over heuvels. Aarde, gras, hout en vlechtwerk voor veldwerken;
>   steen voor vestingmuren. Eigen ontwerp, geen kopie van een bestaand spel.
> - **Eenvoudig:** één knop, een sleep of een tik, en een Nederlandse uitleg van één zin. Werkt
>   ook op een telefoon.
> - **Licht:** geen zoektocht over alle eenheden per man per stap; de lichte modus blijft licht.
> - **Bewezen:** eigen specs, de gevechts- en bewegingstests, en een schermafbeelding die je
>   zelf bekijkt. Daarna PR, en samenvoegen als alles groen is.
> - **Eerlijk:** controleer historische claims. Kun je iets niet nagaan, zeg dat dan.
>
> Vink de stap hieronder af in dezelfde PR en noem in het verslag wat de volgende is.

### Volgorde

De volgorde is die van de eigenaar (28 december).

- [x] Muur, poort, weergang, muurtoren, kanonplatform
- [x] Britse belegering: kanonnen, bres, bestorming
- [x] Eigen troepen lopen door de poort of een bres
- [x] Droge gracht voor de muur: vertraagt en laat de aanvaller langer in het vuur; brug bij de poort; puin van een bres vult hem
- [x] Hindernissen: verhakking (infanterie), spaanse ruiters (ruiterij; ook om een bres of weg te sluiten), palissade
- [x] **Kruitmagazijn:** vult kanonnen in de buurt bij, maar ontploft als het kapotgeschoten wordt
- [x] **Commandopost** op de binnenplaats: troepen in de buurt herstellen hun moreel sneller
- [x] **Versterken:** muren (palissade naar steen, steen naar dikker) en muurtorens in stappen, zoals de losse schiettorens
- [x] **Bastion:** hoekwerk voor meer kanonnen dat de muur ernaast bestrijkt
- [x] **Scenario "Verdedig het fort"** met aanvalsgolven die zwaarder worden
- [x] **Een Brits fort veroveren:** het omgekeerde, met een bevel om een muurstuk te beschieten
- [x] **Forten in online partijen**
- [x] **Echte vesting:** gebastioneerd fort uit één stuk, met kazematten, gracht, glacis en binnenplaats, in beide scenario's
- [x] **Bres verdedigen:** boeren en soldaten versperren de bres; reserve sluit er vanzelf achter aan (nog open: het Britse garnizoen doet dit nog niet, en online versperren alleen boeren)
- [x] **Bestorming:** ladders en takkenbossen voor de Britten, vrijwilligers voorop
- [x] **Aarden veldwerk:** goedkope borstwering met vuurtrede en schanskorven; redoute en flèche als kant-en-klaar ontwerp
- [x] **Belegeringswerk:** Britse batterij achter schanskorven, loopgraaf die in stappen nadert
- [x] **Versterkte hoeve:** een regiment bezet een dorpshuis en hakt er schietgaten in; kanonnen schieten het in brand
- [x] **Tweede linie binnen het fort:** kazerne, gouverneurshuis, kapel, smederij en magazijn zijn te bezetten; een verdreven regiment trekt zich er vanzelf in terug, het Britse garnizoen ook
- [x] **Britten bezetten dorpshuizen:** een voorpost op de weg als er regimenten over zijn, en een achterhoede die een afgebroken golf dekt (nog open: tijdens een aanval grijpen ze geen huis vlak bij het gevecht)
- [x] **Eén geheel:** muren die een ring sluiten zijn één fort (`fort-ring-v1`): aarden wal rondom, binnenplaats, wegen vanaf de poort; getekend als doorlopende vlakken in steen, baksteen en gras van de vesting (`fort-ring-art-v1`, `scripts/make-fort-skin.py`), torens en kruitmagazijn in dezelfde kleuren, geen naden meer in de vestingmuren
- [x] **Bevoorrading van het leger** (`army-supply-v1`): patronen per man, bijvullen bij het stadscentrum, eigen gebieden en kruitmagazijnen, en twee munitiekarren per kant die zelf naar het regiment rijden dat het hardst nodig heeft; een onbewaakte kar valt in vijandelijke handen
- [x] **Complete forten in één tik** (`fort-design-v1`): klein fort (vier muurtorens, vier schietgaten) en sterfort (vier bastions, acht schietgaten, kruitmagazijn), te draaien met een sleep; eerst de muren, dan torens, gracht en binnenplaats
- [x] **Bezet fort** (`fort-garrison-v1`): één knop verdeelt regimenten en kanonnen over wallen en schietgaten, de bedreigde kant eerst, met een reserve; kanonnen en achterblijvers blijven niet meer bij poort of gracht hangen

## 5. Bronnen

- Torres Vedras: [historyofwar.org](https://www.historyofwar.org/articles/lines_of_torres_vedras.html), [Wikipedia](https://en.wikipedia.org/wiki/Lines_of_Torres_Vedras), [Military Wiki](https://military-history.fandom.com/wiki/Lines_of_Torres_Vedras)
- Vestingonderdelen: [Réseau Vauban, verklarende lijst](https://sites-vauban.org/en/resources/glossary/bastion), [ravelijn](https://sites-vauban.org/en/resources/glossary/demi-lune-or-ravelin), [glacis](https://sites-vauban.org/en/resources/glossary/glacis)
- Hindernissen en onderdelen van een redoute (naar Lochee, 1783): [Army Heritage Trail](https://ahec.armywarcollege.edu/trail/Redoubt10/diagram.cfm), [Redoubts](https://revolutionarywarjournal.com/redoubts-americas-forts-during-the-revolutionary-war/), [Trou de loup](https://en.wikipedia.org/wiki/Trou_de_loup), [verklarende lijst](https://www.battlefields.org/learn/articles/civil-war-fortifications-glossary)
- Dikte van borstweringen (deels later in de 19e eeuw): [Petersburg Project](https://www.petersburgproject.org/glossary.html), [Hand-Book](http://mainecav.org/library/vieles.html)
- Belegeringen: [Oman, deel 5](https://www.gutenberg.org/cache/epub/62291/pg62291-images.html), [Swift over Ciudad Rodrigo en Badajoz](https://www.centotredicesimo.org/wp-content/uploads/2015/11/Swift-Andrew-Wellington-and-Siege-Warfare-in-the-Peninsula-libre.pdf), [Badajoz 1812](https://www.historyofwar.org/articles/siege_badajoz_3rd.html), [Ciudad Rodrigo](http://www.peninsularwar.org/ciudadrodrigo.htm), [Burgos](https://britishbattles.com/attack-on-burgos)
- Borodino: [Bagration-flèches](https://en.wikipedia.com/wiki/Bagration_fl%C3%A8ches), [veldslag](https://warfarehistorynetwork.com/article/battle-of-borodino-bloody-stalemate/)
- Hougoumont: [Wikipedia](https://en.wikipedia.org/wiki/Hougoumont), [Warfare History Network](https://warfarehistorynetwork.com/defending-hougoumont-during-the-battle-of-waterloo/)
