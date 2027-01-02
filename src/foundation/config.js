'use strict';
// Central tuning/config entry point. Migrated subsystems read their authoritative
// values here so tuning no longer requires editing solver code.
(function installFoundationConfig(global) {
  // The iso view (?view=iso, src/systems/rendering/iso-view-v1.js) plays on an open
  // map: fewer roads and villages. Without it every value below is unchanged.
  const OPEN_MAP = /(?:^|[?&])view=iso(?:&|$)/.test(global.location?.search || '');
  // Singleplayer (and the test field) simulates 30 steps a second: with large
  // armies on a phone the simulation, not the drawing, holds the frame rate, and
  // each step of every man costs the same at 30 as at 60. Everything is timed in
  // game seconds, so the battle runs at the same pace. Multiplayer keeps 60, as
  // the server does; ?simhz=60 keeps 60 in singleplayer too.
  const SEARCH = global.location?.search || '';
  const SINGLE_30 = /(?:^|[?&])mode=singleplayer(?:&|$)/.test(SEARCH) && !/(?:^|[?&])simhz=60(?:&|$)/.test(SEARCH);
  // How strong the computer plays (start menu, ?vijand=rustig|geducht; without it as before). Only what its commander
  // plans and begins with: men, muskets and morale are the same on every level, so a won fight is won fairly.
  const FOES = {
    gewoon: { army:{}, pressure:{}, outposts:{}, plan:{}, stock:0 },
    rustig: { army:{ desiredInfantryRegiments:2, desiredCavalry:4, desiredArtillery:1, mostMen:56 }, pressure:{ firstWave:420, interval:330, minRatio:.9, maxDelay:240, maxAttack:110 }, outposts:{ after:600 }, plan:{ scale:.75 }, stock:0 },
    geducht: { army:{ minWorkers:12, desiredInfantryRegiments:6, desiredCavalry:12, desiredArtillery:5 }, pressure:{ firstWave:180, interval:135, minRatio:.65, maxDelay:75, maxAttack:200 }, outposts:{ after:150, most:2 }, plan:{ scale:1.6 }, stock:600 }
  };
  const FOE_ASKED = OPEN_MAP && /(?:^|[?&])mode=singleplayer(?:&|$)/.test(SEARCH) && SEARCH.match(/[?&]vijand=(rustig|geducht)(?:&|$)/)?.[1];
  const FOE = FOES[FOE_ASKED || 'gewoon'];
  const config = Object.freeze({
    simulation: Object.freeze({
      fixedHz: SINGLE_30 ? 30 : 60,
      fixedDt: SINGLE_30 ? 1 / 30 : 1 / 60,
      easedDt: SINGLE_30 ? 1 / 20 : 0,
      maxFrameDt: SINGLE_30 ? 0.08 : 0.05,
      maxCatchUpSteps: 8
    }),
    movement: Object.freeze({
      // Open map: a road is worth a detour. A column on the chaussée marches well over half as fast again as one over the fields.
      roadMultipliers: Object.freeze(OPEN_MAP ? { chaussee: 1.65, secondary: 1.5, track: 1.35 } : { chaussee: 1.24, secondary: 1.13, track: 1.05 }),
      gunsOnRoad: OPEN_MAP ? Object.freeze({ chaussee: 51, secondary: 46, track: 42 }) : null,
      intermediateTravelFloor: Object.freeze({ road: 0.95, field: 0.92 }),
      followerHardCaps: Object.freeze({ infantry: 124, cavalry: 178 }),
      followerRoadCaps: OPEN_MAP ? Object.freeze({ infantry: 150, cavalry: 225 }) : null,
      slotArrivalDistance: 1.35,
      stuckRecovery: Object.freeze({
        sampleSeconds: 0.8,
        triggerSeconds: 2.4,
        minExpectedTravel: 8,
        replanCooldownSeconds: 2.8,
        nudgeDistance: 18,
        localAvoidance: Object.freeze({
          clearance: 7,
          cornerClearance: 13,
          waypointArrival: 7,
          directResumeClearance: 2,
          maxWaypointSeconds: 3.2
        })
      })
    }),
    formation: Object.freeze({
      roadMarch: Object.freeze({
        seekMinDistance: 300,
        minimumRoadShare: 0.22,
        deployDistance: 70,
        formalMarchOnlyOnRoad: true
      }),
      followers: Object.freeze({
        targetVelocityCaps: Object.freeze({ infantry: 92, cavalry: 150 }),
        lookAhead: Object.freeze({ road:0.075, field:0.060 }),
        smoothTime: Object.freeze({ engagement:0.105, forcedColumn:0.110, road:0.125, field:0.145 }),
        catchupAllowanceRatio: 0.72,
        catchupErrorGain: 1.45,
        roadFollowerFactor: 1.30,
        fieldFollowerFactor: 1.16
      })
    }),
    navigation: Object.freeze({
      roadIndexCell: 180,
      village: Object.freeze({
        routeMargin: Object.freeze({ infantry:15, cavalry:20, artillery:23, worker:8 }),
        unitRoofMargin: 3.5,
        routeRingBuffer: 26,
        openPointPadding: 6,
        maxOpenPointResolvePasses: 12,
        maxUnitResolvePasses: 8
      }),
      bridge: Object.freeze({
        approachClearance: 54,
        portalMargin: 14,
        centerlineTolerance: 12,
        looseWaypointTolerance: 10,
        columnFormStartClearance: 110,
        columnFormFullClearance: 12,
        columnLateralScale: 0.72,
        memberDeckClearance: 8,
        memberAdvanceStep: 28,
        memberReleasePadding: 90,
        stallSeconds: 0.70,
        stallMovementEpsilon: 0.35
      })
    }),
    rendering: Object.freeze({
      musketeerSprites: Object.freeze({
        displayHeight: 44,
        displayWidth: 32,
        frameRate: 7.5,
        idleFrame: 1,
        directions: 8,
        walkFrames: 4
      })
    }),
    world: Object.freeze({
      mapVariant: OPEN_MAP ? 'open' : 'standard',
      battlefield: Object.freeze({ width:8000, height:5000 }),
      roads: Object.freeze({
        omittedIds: Object.freeze(['chemin-de-la-crete-ouest','chemin-de-la-crete-est','voie-de-la-ferme','voie-du-verger','voie-de-la-lisiere',
          // Open map (iso view only, ?view=iso): the main chaussées and the bridge roads stay.
          ...(OPEN_MAP ? ['chemin-du-bois','chemin-des-fermes-est','chemin-des-fermes-sud','voie-du-moulin','route-de-la-vallee-ouest',
            'route-de-la-colline-sud','route-de-l-est-lointain','imperial-frontier-post','imperial-eastern-market','imperial-eastern-grain',
            'imperial-eastern-south-valley','imperial-eastern-far-post','imperial-western-northern-plateau','imperial-western-hill-lane',
            'imperial-western-south-detour','imperial-western-valley','imperial-rural-verger','imperial-rural-moulin','imperial-rural-forest'] : [])]),
        rendering: Object.freeze({ shoulderExtra:13, rutFraction:0.19, junctionApronScale:0.62, textureSpacing:34 })
      }),
      village: Object.freeze({
        structureScale: 1.22,
        yardMultipliers: Object.freeze({
          cottage:Object.freeze([2.0,2.35]), farmhouse:Object.freeze([2.15,2.65]), barn:Object.freeze([1.8,2.0]), inn:Object.freeze([2.0,2.15]), chapel:Object.freeze([1.8,2.5])
        }),
        plotGap:10,
        // Open map: fewer, smaller villages, well apart (null on the normal map).
        open: OPEN_MAP ? Object.freeze({ maxVillages:9, maxHouses:6, minSpacing:900 }) : null,
        berryExclusionPadding:70,
        baseBerryMin:10,
        baseBerryAmount:600,
        countrysideBerryAmount:600
      }),
      gameplayBuildings: Object.freeze({ scale:1.34, obstaclePadding:14 }),
      vegetation: Object.freeze({ buildingPadding:18, villageHousePadding:12, resourceGap:8, relocationStep:22, relocationRings:18, treeCanopyScale:1.18, berryRadius:19 })
    }),
    artillery: Object.freeze({ crewApproach:Object.freeze({ speedFactor:0.90, arrivalDistance:8, stagingBack:19, stagingLateral:18 }) }),
    ai: Object.freeze({ minWorkers:OPEN_MAP ? 8 : 10, desiredInfantryRegiments:4, desiredCavalry:8, desiredArtillery:3, attackStartSeconds:32, productionQueueLimit:2, ...FOE.army, level:FOE_ASKED || 'gewoon', startStock:FOE.stock,
      // Open map: attack waves on a clock (src/systems/ai/campaign-pressure-v1.js); seconds.
      pressure: OPEN_MAP ? Object.freeze({ firstWave:300, interval:180, jitter:30, minWaveUnits:12, minRatio:0.8, maxDelay:120, maxAttack:150, breakRatio:0.5, breakAfter:12, minFight:25, maxMarch:300, contactRange:420, holdShift:180, ...FOE.pressure }) : null,
      // Open map: how the attacks build up (battle-plan-v1). growth: seconds and the most men by then, times scale, but never fewer than the
      // player has; share: the most of it of each arm, on foot only once there is a stable or foundry; homeFrom: with more regiments than this one stays home. Each wave is
      // the next step: regiments it waits for and takes, how long it fights. In px and s: hold and guns out of musket shot, near ends the preparation,
      // round the flank, seconds between regiments, and when the horse and the reserve go in.
      plan: OPEN_MAP ? Object.freeze({ growth:Object.freeze([[0, 8], [180, 16], [420, 32], [720, 52], [1080, 76], [1500, 110]].map(Object.freeze)), scale:1, share:Object.freeze({ infantry:.75, cavalry:.16, artillery:.05 }), homeFrom:3,
        steps:Object.freeze([
          { label:'een verkenning', least:1, foot:1, lasts:60, raid:true, word:() => 'een klein Brits regiment komt poolshoogte nemen.' },
          { label:'een aanval', least:2, foot:2, lasts:110, horse:true, flank:true, word:n => `de Britten verzamelen zich voor een aanval${n > 1 ? ` met ${n} regimenten` : ''}.` },
          { label:'een grote aanval', least:3, foot:3, lasts:170, army:true, horse:true, guns:true, flank:true, word:(n, g, h) => `een grote Britse aanval op komst: ${n} regimenten${g ? ', kanonnen' : ''}${h ? ', ruiters' : ''}.` },
          { label:'het offensief', least:3, foot:99, lasts:220, army:true, horse:true, guns:true, flank:true, word:(n, g, h) => `het hele Britse leger trekt op: ${n} regimenten${g ? ', kanonnen' : ''}${h ? ', ruiters' : ''}.` }].map(Object.freeze)),
        offBridge:70, nearer:120, hold:350, guns:290, near:225, drawUp:28, bombard:20, round:330, roundFor:22, echelon:5, chargeAfter:7, chargeFor:14, breathe:14, ride:1000, along:420, reserveAfter:24, far:900, marches:3, ...FOE.plan }) : null,
      // Open map: British regiments in village houses (outposts-v1). Seconds before the first; regiments kept for the attack
      // besides; most outposts; muskets to begin with and to stay; distance from home, detour from the road and wall places
      // of such a house; no Frenchman nearer than `clear`; rearguard: reach of a house, enemy between close and pursuit.
      outposts: OPEN_MAP ? Object.freeze({ after:200, keep:3, most:1, men:12, least:5, near:900, far:4300, round:900, room:18, clear:600, enter:420, alarm:700,
        cover:480, close:200, pursuit:1100, small:12, quiet:700, stay:25, late:260, again:240, sound:.7, leave:.3,
        // In a fight: regiments that go on besides, how far off the house is, and how near the enemy at least and at most.
        fight:Object.freeze({ keep:2, reach:300, close:230, far:620, every:20 }), ...FOE.outposts }) : null,
      // Open map: the siege of a walled enemy (src/systems/ai/siege-v1.js). Distances in game px from the
      // wall, seconds. Guns stand beyond the wall towers (250), the infantry beyond the muskets on the rampart (300).
      siege: OPEN_MAP ? Object.freeze({ begin:900, searchAlong:260, guns:275, gunDanger:150, wait:430, lane:230, muster:320, inside:110, standoff:100, sortie:300,
        patience:45, maxBombard:150, maxSiege:300, stormSeconds:45,
        // What they dig meanwhile (siegeworks-v1): px between guns in a battery, seconds for a battery and a parallel, men
        // needed, length of a parallel, how many and how much nearer each; muster before the battery; what one
        // Frenchman throws down in a second; the most pieces, and seconds they remain after the siege.
        works:Object.freeze({ guns:104, battery:16, parallel:22, hands:6, along:180, parallels:2, step:65, muster:200, slight:4, most:44, remain:90 }) }) : null }),
    // Open map: regiment orders (src/systems/combat/regiment-orders-v1.js) - a defensive
    // stance that braces a standing line or square, and regiments up to maxInfantry men.
    regimentOrders: OPEN_MAP ? Object.freeze({ maxInfantry:36, braceSeconds:4, defendDamage:0.7, defendShock:0.55, defendReload:0.85,
      digDelay:3, digSeconds:25, trenchWidth:40, trenchDamage:0.5, trenchShock:0.45, trenchSnap:110, maxTrenches:40,
      // Musket reach on the open map (game px; the default game keeps 122), shown as a ring when selected.
      infantryRange:200,
      // Horses at a trench (cut, bank and ditch): speed factor and extra damage taken.
      cavalryTrenchSpeed:0.3, cavalryExposed:1.4,
      // Trench levels: 1 is the dug field work (trenchDamage/trenchShock); 2 and 3 are bought upgrades the men build.
      trenchLevels:Object.freeze([null,
        Object.freeze({ label:'Veldschans' }),
        Object.freeze({ label:'Bekleed', cost:Object.freeze({ wood:120 }), seconds:10, damage:0.38, shock:0.35 }),
        Object.freeze({ label:'Versterkt', cost:Object.freeze({ wood:160, iron:40 }), seconds:14, damage:0.28, shock:0.25 })]) }) : null,
    balancedStart: OPEN_MAP ? Object.freeze({ food:1100, wood:1100, iron:100,
      workers:6, infantry:0, cavalry:0 }) : null,
    mining: OPEN_MAP ? Object.freeze({ wood:250, hp:700, depositRadius:80 }) : null,
    // The general store where the peasants bring everything; from: distance to the town hall at the start.
    // Houses that grow on their plot (house-growth-v1); the British commander enlarges his from `aiFrom` houses on.
    // Mending a building (mending-v1): the share of its price for all of it, how much of it one man mends in a second, men at most and when
    // nobody was chosen, how far they are fetched from and go on to a next one; `plain` for what has no price.
    mending: OPEN_MAP ? Object.freeze({ cost:.5, rate:.02, crew:5, hands:3, reach:1800, onward:600, plain:Object.freeze({ wood:200 }),
      // The British: below which share of its strength, seconds between looks, farmers to have at least and to send, and no enemy this near.
      ai:Object.freeze({ below:.8, every:12, least:5, hands:2, clear:750 }) }) : null,
    houses: OPEN_MAP ? Object.freeze({ aiFrom:3, levels:Object.freeze([ { label:'Woning', pop:15, hp:450 }, { label:'Groot woonhuis', pop:30, hp:700, seconds:14, cost:Object.freeze({ wood:50, planks:20, stone:10 }) },
      { label:'Herenhuis', pop:50, hp:1000, seconds:22, cost:Object.freeze({ wood:40, planks:40, stone:35 }) } ].map(Object.freeze)) }) : null,
    // The villages (village-trades-v1): who makes what in a minute; `radius` px round the middle that counts as in it, seconds alone in it to
    // hold it, courage a second at rest, the least a cart leaves with, and how a village grows after seconds of peace.
    villages: OPEN_MAP ? Object.freeze({ radius:230, homeReach:1700, holdSeconds:8, rest:.8, load:24, keep:80, speed:46, capture:46, guard:110, replaceSeconds:60,
      trades:Object.freeze({ farmer:Object.freeze({ goods:'food', rate:7 }), baker:Object.freeze({ goods:'food', rate:5 }), woodcutter:Object.freeze({ goods:'wood', rate:9 }), smith:Object.freeze({ goods:'iron', rate:4 }),
        innkeeper:Object.freeze({}), priest:Object.freeze({}) }),
      levels:Object.freeze([ { label:'gehucht', yield:1, after:0 }, { label:'dorp', yield:1.3, after:240 }, { label:'marktstadje', yield:1.7, after:720 } ].map(Object.freeze)) }) : null,
    // The settlement round the town hall (town-v1): `hall` people live there, a step wants people in houses and different works; what
    // it gives a minute and the share of the worth the market pays. grain: harvest with a mill; speed: training with a smithy, in `arms`.
    town: OPEN_MAP ? Object.freeze({ hall:30, lot:100, lots:Object.freeze({ stone:50, gold:20, planks:50, steel:20, leather:20 }), worth:Object.freeze({ food:1, wood:1, iron:2, stone:2, gold:5, bread:1, planks:2, steel:5, leather:5 }), grain:1.25, speed:1.25, arms:Object.freeze(['barracks', 'stable', 'foundry']),
      church:Object.freeze({ radius:420, rest:.8 }), ai:Object.freeze({ early:110, first:Object.freeze(['sawmill', 'smithy']), little:60, from:420, every:45, spare:220, low:60, much:600, stone:260, order:Object.freeze(['sawmill', 'smithy', 'mill', 'church', 'market']) }),
      levels:Object.freeze([ { label:'gehucht', people:0, works:0, trade:.6, gift:{} }, { label:'dorp', people:75, works:2, trade:.65, gift:{ food:14, wood:10 } },
        { label:'marktstadje', people:135, works:4, trade:.75, gift:{ food:32, wood:24, iron:8 } } ].map(Object.freeze)),
      kinds:Object.freeze({
        market:Object.freeze({ label:'Markt', w:104, h:74, hp:420, cost:Object.freeze({ wood:100, planks:25, stone:15 }), title:'Ruil hier voedsel, hout en ijzer tegen elkaar.', does:'Ruil voorraad die je over hebt. Een groter dorp krijgt een betere prijs.' }),
        mill:Object.freeze({ label:'Korenmolen', w:62, h:58, hp:340, cost:Object.freeze({ wood:110, stone:30 }), title:'Maalt en bakt van 4 graan 5 broden: rantsoen voor het leger, en nodig voor betere troepen.', does:'Van 4 graan worden hier 5 broden.' }),
        sawmill:Object.freeze({ label:'Zagerij', w:78, h:56, hp:360, cost:Object.freeze({ wood:120, iron:10 }), title:'Zaagt hout tot planken: voor kanonnen, de gieterij, grote huizen en forten.', does:'Van 3 hout worden hier 2 planken.' }),
        smithy:Object.freeze({ label:'Smederij', w:66, h:54, hp:380, cost:Object.freeze({ wood:90, stone:30, iron:20 }), title:'Smeedt ijzererts tot staal voor elitetroepen en kanonnen; kazerne, stal en gieterij werken een kwart sneller.', does:'Van 3 ijzererts en 1 hout wordt hier 2 staal. Kazerne, stal en gieterij werken een kwart sneller.' }),
        church:Object.freeze({ label:'Kerk', w:104, h:76, hp:800, cost:Object.freeze({ wood:70, planks:30, stone:70, iron:20 }), title:'Troepen in de buurt krijgen hun moed terug.', does:'Eigen troepen in de omtrek krijgen hier hun moed terug.' }) }) }) : null,
    // What the works of the town make of the raw goods (crafts-v1): of `from` comes `to` every `seconds`; `keep` of the raw
    // goods stays in store for other use, and with `room` of the made goods in store (for each such work) it rests.
    // training, buildings: prices that change with it; the rest stand with the thing itself. porridge: grain eaten for a loaf that
    // is not there; low: when the player hears that a good runs out and where it is made. ai: what the enemy
    // keeps, who is always short of wood, with how much made he stops, and with how much raw goods lying idle he builds a second; from
    // ranchAt he has cattle, tended until there is `leather` in store.
    crafts: OPEN_MAP ? Object.freeze({
      mill:Object.freeze({ from:Object.freeze({ food:4 }), to:Object.freeze({ bread:5 }), seconds:1.25, keep:Object.freeze({ food:200 }), room:500 }),
      sawmill:Object.freeze({ from:Object.freeze({ wood:3 }), to:Object.freeze({ planks:2 }), seconds:4, keep:Object.freeze({ wood:200 }), room:200 }),
      smithy:Object.freeze({ from:Object.freeze({ iron:3, wood:1 }), to:Object.freeze({ steel:2 }), seconds:5, keep:Object.freeze({ iron:40, wood:100 }), room:200 }),
      ai:Object.freeze({ food:100, wood:40, iron:40, room:Object.freeze({ mill:400, sawmill:90, smithy:90 }), more:900, ranchAt:260, leather:30 }),
      // The opening supply is enough for a first regiment; from then on nobody marches without bread and a musket of steel.
      start:Object.freeze({ bread:380, planks:90, steel:20, leather:10, stone:160 }), needs:Object.freeze(['sawmill', 'smithy', 'mill']), low:Object.freeze({ bread:80, planks:20, steel:8 }), porridge:2,
      training:Object.freeze({ infantry:Object.freeze({ food:50, bread:25, wood:10, steel:1 }), officer:Object.freeze({ food:120, bread:40, wood:40, steel:2 }), drummer:Object.freeze({ food:60, bread:25, wood:20 }),
        cavalry:Object.freeze({ food:110, bread:40, wood:20, steel:2, leather:2 }), artillery:Object.freeze({ food:90, bread:30, planks:40, iron:80, steel:20 }) }),
      buildings:Object.freeze({ house:Object.freeze({ wood:90, planks:15 }), barracks:Object.freeze({ wood:220, planks:20, stone:30 }), stable:Object.freeze({ wood:230, planks:40, iron:10 }), foundry:Object.freeze({ wood:180, planks:60, stone:50, iron:60, steel:10 }),
        storehouse:Object.freeze({ wood:100, planks:20 }), harbour:Object.freeze({ wood:140, planks:40, iron:10 }), hospital:Object.freeze({ wood:130, planks:25, food:60 }) }) }) : null,
    // Regiments that follow each other over a bridge (bridge-convoy-v1): px of the last man on the deck, px between two of them,
    // and how many in a row while others wait on the far bank.
    // A regiment as one (steady-line-v1): the least courage of a man in the ranks, how far aside (rad) an enemy still stands before
    // the front, how fast it follows him (rad/s), how long a threat elsewhere must last before the line turns (longer while an enemy
    // regiment stands within reach before it), when it forgets its
    // front (s), how many fleeing men at most unsettle a regiment they run past, up to what distance (px) it keeps the enemy it
    // is fighting, and how long (s) it does before one that stands much nearer may take his place.
    steady: OPEN_MAP ? Object.freeze({ rank:26, arc:0.75, follow:0.3, patience:1.6, pinned:6, reach:240, forget:5, panic:2, keep:245, choose:3 }) : null,
    // An idle regiment helps a neighbour in a fight (come-to-aid-v1): s between two looks, s it must have stood idle, px it sees a
    // neighbour, px from the enemy it takes its place, px between two regiments, px it goes at most from where it was put,
    // rad an enemy stands aside of the front before it turns, px at which two standing lines are in a fight; for horse: px at which enemy riders beset a neighbour, and the
    // most (cos) it may come from before a line's front.
    aid: OPEN_MAP ? Object.freeze({ every:1, wait:2, see:600, apart:120, gap:16, forward:10, turnIn:.2, fire:285, berth:70, behind:130, leash:650, aside:0.8, beset:170, flank:0.4, near:260 }) : null,
    convoy: OPEN_MAP ? Object.freeze({ onDeck:-10, gap:42, most:3 }) : null,
    storehouse: OPEN_MAP ? Object.freeze({ w:112, h:74, hp:700, from:200, cost:Object.freeze({ wood:140 }) }) : null,
    // Food from hunt, river and cattle (larder-v1). A man brings `load` in `seconds` of work, at `winter` of the pace while snow lies.
    // hunt: how far from the lodge, how far he shoots, seconds to aim and to load, the share of shots that hit, meat of each.
    larder: OPEN_MAP ? Object.freeze({ reach:1100, shore:150, aiFrom:420,
      hunt:Object.freeze({ range:1100, shot:190, aim:1.6, load:7, hits:.7, small:500, meat:Object.freeze({ stag:70, hind:55, rabbit:15 }), hide:Object.freeze({ 70:10, 55:8, 15:2 }) }),
      kinds:Object.freeze({
        hunt:Object.freeze({ label:'Jachthut', folk:'jagers', w:62, h:46, hp:260, hands:3, cost:Object.freeze({ wood:70 }), title:'Drie jagers brengen vlees (klaar rantsoen) en huiden: leer voor grenadiers en ruiters.', hint:'Plaats de jachthut bij een bos: daar staan de herten.' }),
        fishery:Object.freeze({ label:'Vissershut', folk:'vissers', w:62, h:46, hp:260, hands:4, load:20, seconds:9, winter:.5, cold:'ze vissen door een gat in het ijs, half zo snel', cost:Object.freeze({ wood:60, planks:10 }), title:'Vier vissers brengen vis: klaar rantsoen voor het leger, zonder molen, het hele jaar door.', hint:'Plaats de vissershut vlak bij de rivier of een meer.' }),
        ranch:Object.freeze({ label:'Veeboerderij', folk:'veehouders', w:96, h:66, hp:420, hands:3, load:30, hide:3, seconds:11, winter:.65, cold:'het vee staat op stal en geeft minder', cost:Object.freeze({ wood:120, planks:10 }), title:'Koeien voor melk, vlees en vooral leer: zadels, laarzen en ransels voor betere troepen.', hint:'Plaats de veeboerderij op vrije grond, liefst dicht bij je opslagplaats.' }),
        quarry:Object.freeze({ label:'Steengroeve', folk:'steenhouwers', goods:'stone', site:true, w:96, h:76, hp:700, hands:4, load:20, seconds:9, winter:1, cost:Object.freeze({ wood:140, iron:10 }), title:'Steen voor muren, torens en forten: 1 steen vervangt 2 hout.', hint:'Plaats de steengroeve op een plek met steengrond.' }),
        goldmine:Object.freeze({ label:'Goudmijn', folk:'goudgravers', goods:'gold', site:true, w:96, h:76, hp:700, hands:3, load:10, seconds:12, winter:1, cost:Object.freeze({ wood:160, planks:30, iron:30 }), title:'Goud is geld: voor de markt en voor de soldij van je leger.', hint:'Plaats de goudmijn op een goudader.' }) }) }) : null,
    // Stone and gold (pits-v1). Where the places lie, px from the town hall; radius: how near one has to point. pay: gold a man a minute, and the
    // courage a second a paid army finds back. The British commander digs gold from `aiFrom` on, no further than `aiReach` from home, and stone from `aiStone` on.
    pits: OPEN_MAP ? Object.freeze({ radius:85, places:Object.freeze([{ goods:'stone', near:620, far:1500 }, { goods:'gold', near:900, far:1900 }].map(Object.freeze)), pay:Object.freeze({ each:.2, courage:.35 }), aiFrom:600, aiReach:2200, aiStone:240, aiShort:60, aiPlenty:240, aiStoneReach:1700 }) : null,
    // Tent camps (camp-v1): bread in stock and by the cart, how far men count as in camp and how near the enemy keeps them from
    // resting, courage and health a second (up to a share), the side of the redoubt round it and who digs it.
    camp: OPEN_MAP ? Object.freeze({ w:110, h:78, hp:260, pop:10, cost:Object.freeze({ wood:80 }), keep:120, load:40, speed:46, reach:75, radius:210, alarm:330, capture:46, guard:110, replaceSeconds:60,
      rest:1.2, heal:.8, healTo:.8, apart:420, fort:200, diggers:5 }) : null,
    logging: OPEN_MAP ? Object.freeze({ wood:120, hp:500, radius:420, minTrees:3 }) : null,
    // The household (household-v1, farming, logging): a field feeds as many hands as a wood does. chop = seconds per five wood,
    // grow = grain a second for a field, perFarm = hands on a field; share = how peasants divide themselves.
    economy: OPEN_MAP ? Object.freeze({ chop:1.8, grow:7, crop:400, perFarm:3, bushes:700, ironEnough:500, share:Object.freeze({ food:3, wood:2, iron:1, stone:.8, gold:.8 }) }) : null,
    territories: OPEN_MAP ? Object.freeze({ captureSeconds:15, radius:160, updateSeconds:.25, minSeparation:1700, searchRadius:240,
      sites:Object.freeze([
        Object.freeze({id:'estate', label:'Noordelijke graanpost', resource:'food', rate:3}),
        Object.freeze({id:'lumber', label:'Centraal houtdepot', resource:'wood', rate:2}),
        Object.freeze({id:'mine', label:'Zuidelijk ijzerdepot', resource:'iron', rate:1})]) }) : null,
    // Places in the open country (landmarks-v1): `x`, `y` the flag, as far from the one headquarters as from the other; the building beside
    // it (w and h its walls before the village scale of 1.6, `solid` what nobody walks through, `tall` how far up the map its picture reaches);
    // `sight` px seen from it by its owner; `care`: within `radius` px of it his men, no enemy within `alarm`, get `heal` hp a second back
    // up to the share `healTo`, and `rest` morale; `note` what the panel says of it.
    landmarks: OPEN_MAP ? Object.freeze({ sites:Object.freeze([
      Object.freeze({ id:'mill', kind:'mill', label:'De molen op de hei', x:4366, y:1552, resource:'bread', rate:1, sight:950, note:'wie hem heeft, kijkt ver over het land',
        house:Object.freeze({ x:-58, y:-100, w:46, h:44, hp:620, scale:2.1, tall:200 }) }),
      Object.freeze({ id:'abbey', kind:'abbey', label:'Het klooster', x:3330, y:3606, resource:'food', rate:1, note:'de monniken verzorgen de gewonden van wie het heeft',
        care:Object.freeze({ radius:330, alarm:380, heal:1, healTo:.95, rest:1.5 }),
        house:Object.freeze({ x:-91, y:-224, w:194, h:143, angle:-.384, hp:1500, scale:1.35, tall:190, solid:Object.freeze({ w:290, h:210 }) }) })]) }) : null,
    // Dry stone walls in the open country (field-walls-v1), nobody's own. `lines`: where a wall begins and how each piece of `step` px lies
    // (sixteenths of a full turn); each has its like at the other side of `mirror`. `depth`: so far behind it (px) a man has `cover`, his
    // share of damage and shock; `thick`: half the strip where men and horses go at the share `pace`; a line sent within `snap` px of one
    // draws up `stand` px behind it, unless it was told to face more than `askew` away. `ppm`: px a metre, for the picture.
    fieldWalls: OPEN_MAP ? Object.freeze({ step:86, thick:14, depth:56, snap:60, stand:34, askew:1, ppm:22.5, cover:Object.freeze({ damage:.6, shock:.6 }),
      pace:Object.freeze({ foot:.6, heavy:.25 }), mirror:Object.freeze({ x:7696, y:5159 }), lines:Object.freeze([
        Object.freeze({ x:5108, y:2729, ways:Object.freeze([5,5,4]) }), Object.freeze({ x:3425, y:2481, ways:Object.freeze([6,7,7]) }),
        Object.freeze({ x:3492, y:4112, ways:Object.freeze([7,7,7]) }), Object.freeze({ x:3647, y:743, ways:Object.freeze([3,3,4]) }),
        Object.freeze({ x:2193, y:528, ways:Object.freeze([7,7,6]) }), Object.freeze({ x:5723, y:2680, ways:Object.freeze([2,3,3,2]) }),
        Object.freeze({ x:2507, y:3948, ways:Object.freeze([1,0,-1]) }), Object.freeze({ x:6974, y:1117, ways:Object.freeze([5,4,5]) }),
        Object.freeze({ x:6459, y:2741, ways:Object.freeze([4,3,3]) })]) }) : null,
    // Combat honours belong to the regiment and survive reinforcement.
    regimentExperience: OPEN_MAP ? Object.freeze({ ranks:Object.freeze([
      Object.freeze({ label:'Recruut', victories:0, damage:1, shock:1 }),
      Object.freeze({ label:'Ervaren', victories:1, damage:1.1, shock:.9 }),
      Object.freeze({ label:'Veteraan', victories:3, damage:1.2, shock:.8 }),
      Object.freeze({ label:'Elite', victories:6, damage:1.3, shock:.7 })]) }) : null,
    // Flank/rear blows, shells on the works, tirailleurs, morale shown (open map only).
    battleDepth: OPEN_MAP ? Object.freeze({ flankDamage:1.25, rearDamage:1.5, flankShock:1.5, rearShock:2.0, waverAt:45,
      shellDamage:14, breachedCover:0.8, repairPerSecond:2, towerSplash:44, towerShellDamage:30, maxCraters:80,
      skirmishSpread:2.3, skirmishCover:0.72, skirmishWoodCover:0.55, skirmishVsCavalry:1.7, skirmishRange:1.15 }) : null,
    // Four visual seasons; separate from the daily lighting and weather clocks.
    seasons: OPEN_MAP ? Object.freeze({ seasonSeconds:240, transitionSeconds:45, paletteBudgetMiB:12 }) : null,
    // A visual day in ten game minutes; no change to sight, combat or AI.
    dayNight: OPEN_MAP ? Object.freeze({ cycleSeconds:600, startHour:8, nightOpacity:0.34, twilightOpacity:0.18 }) : null,
    // Changing weather and wet ground with tracks (open map only); times in game seconds.
    weather: OPEN_MAP ? Object.freeze({ start:'clear', minSpell:100, maxSpell:180, turnSeconds:15, soakSeconds:60, drySeconds:240,
      firstRainSeconds:105, cloudLeadSeconds:25, rainMinSeconds:65, rainMaxSeconds:100, dryMinSeconds:150, dryMaxSeconds:240,
      misfire:0.3, mudSlow:0.18, mudSlowGuns:0.3 }) : null,
    // One-button regiments: fill up from the nearest free men; auto-regiment at the barracks (open map only).
    // The battle writes itself down (saved-game-v1): seconds between, and not before so many seconds of play.
    savedGame: OPEN_MAP ? Object.freeze({ every:45, after:20 }) : null,
    // Notes about attacks out of sight (alarm-v1): seconds between looks, before a quiet place is told again and that a note stays;
    // one fight within near px, its enemy within reach.
    // The answers of the game below the top bar (message-line-v1): seconds on screen, and how soon the same words are not repeated.
    messageLine: Object.freeze({ least:3, most:8, perLetter:.055, again:4 }),
    alarm: Object.freeze({ every:.5, calm:22, shows:10, near:620, reach:950 }),
    // What a soldier eats from the store of his side; hungry men lose courage down to the floor (rations-v1).
    rations: OPEN_MAP ? Object.freeze({ foodPerMinute:2, grace:20, moralePerSecond:.5, floor:60 }) : null,
    // Setting fire (arson-v1): men needed and how near (px), man-seconds of work and the most hands that count; strength at the
    // start and growth a second, what rain and each bucket take off it; share of the building a second at full fire, of the corn;
    // buckets, from how far (px), and how near enemy soldiers keep them away; roofs within `leap`; trees: reach of the torch,
    // of the flames, chance a second, seconds a tree burns, most in one fire, harm a second. `proof`: stone that does not burn.
    // `beside`: how near a regiment does it unasked; what musketry does to walls; seconds a burnt field lies black.
    arson: OPEN_MAP ? Object.freeze({ least:4, reach:62, work:70, hands:14, start:.16, grow:.03, rain:.06, bucket:.014, eat:.016, corn:.02,
      crew:5, call:520, guard:230, leap:46, sparks:.012, wood:150, jump:66, see:900, catch:.05, treeSeconds:26, most:40, heat:3, beside:95, musket:.06, black:100, proof:Object.freeze(['tower']) }) : null,
    quickRegiment: OPEN_MAP ? Object.freeze({ men:18, reach:700, barracksReach:520 }) : null,
    // Gun crews (open map only): crew a cannon from loose men or a regiment, by button or by clicking the gun.
    // Drag-to-face arrow (open map only): screen px before a drag shows; world px per file and front bar limits.
    facingArrow: OPEN_MAP ? Object.freeze({ dragPx:12, filePitch:18, minFront:40, maxFront:420, fadeMs:1400, colour:'#f2d27a' }) : null,
    // Visibility answered from a per-moment grid of French watchers (open map only): smallest cell in px; sight lines sample woods per losCell px.
    visibilityCache: OPEN_MAP ? Object.freeze({ minCell:200, losCell:12 }) : null,
    // Bound phone pixel work; CSS coordinates and desktop sharpness stay unchanged.
    render: OPEN_MAP ? Object.freeze({ mobileDprCap:1.5, desktopDprCap:2, desktopMaxBackingPixels:4200000 }) : null,
    // Hand grenades (open map only): who throws, reach (px), burst radius and harm, a man's pause between throws (s).
    grenades: OPEN_MAP ? Object.freeze({ kinds:Object.freeze(['grenadier', 'guard']), minRange:45, maxRange:135, spread:16, flightMin:0.7, flightMax:1.2,
      cooldown:45, radius:30, damage:24, shock:12, maxScorches:60 }) : null,
    // Wounded, stretcher teams and the field hospital (open map only).
    medics: OPEN_MAP ? Object.freeze({ types:Object.freeze(['infantry', 'officer', 'drummer']), woundedShare:0.45, bleedOutSeconds:90, healSeconds:30,
      // Four teams; empty they hurry, laden they go steadily (px/s).
      teams:4, teamSpeed:58, carrySpeed:48, reach:1600, aiAfter:240,
      // Walking wounded at rest by the tents: how near, how many at once, share of full strength mended a second.
      care:Object.freeze({ reach:210, beds:8, rate:0.03 }),
      // With nobody left lying, a team visits resting regiments: how far from the tents, seconds since the last hit,
      // how near and how many it dresses at once, the pace, and the strength at which a dressing has done what it can.
      rounds:Object.freeze({ reach:900, calm:8, near:70, hands:3, rate:0.035, below:0.65, upTo:0.7 }),
      hospital:Object.freeze({ w:64, h:52, hp:520, cost:Object.freeze({ wood:180, food:60 }) }) }) : null,
    // Supply of the army (open map only): cartridges in a pouch and shots in a gun's chest (one weighs shotWeight cartridges);
    // below `low` men spare them, with none left they share and fire much slower. Carts: how many each side has, what is on one
    // (cartridges), pace (px/s), the share at which a regiment is helped, how near they hand out and how fast (cartridges a second and man).
    supply: OPEN_MAP ? Object.freeze({ cartridges:30, round:24, grape:10, shotWeight:6, low:0.25, lowSlow:1.25, emptySlow:2.4,
      carts:2, load:900, speed:60, askBelow:0.6, near:130, behind:75, rate:3, unloadSeconds:35, loadSeconds:5,
      homeReach:300, magazineReach:170, capture:46, guard:95, replaceSeconds:75 }) : null,
    // Wildlife roaming the open map (visual only): red deer herds by the woods, rabbits in the meadows.
    // Peasants in the war (folk-in-war-v1), px and seconds. They run from soldiers within `alarm` (builders: `builder`) to a building
    // at most `run` off and come out after `quiet` without any within `clear` (after `long` within `alarm`); an order keeps them brave for a while; `harm`: what a blow does to them more than to a soldier. A hunt
    // goes on to peasants within `chase`, not past `soldiers`. raid: British horse, first after and then every so many seconds.
    folk: OPEN_MAP ? Object.freeze({ alarm:165, builder:120, harm:2.2, clear:300, quiet:5, long:40, look:.8, scare:4, brave:8, pace:1.05, run:1100, door:30,
      open:Object.freeze(['farm']), room:Object.freeze({ towncenter:20, house:6, other:8 }), huntFor:60, chase:430, soldiers:230, aim:75,
      raid:Object.freeze({ least:3, guard:430, seconds:32, patience:110, level:Object.freeze({ rustig:Object.freeze({ after:960, every:420 }), gewoon:Object.freeze({ after:660, every:260 }), geducht:Object.freeze({ after:400, every:170 }) }) }) }) : null,
    wildlife: OPEN_MAP ? Object.freeze({ herds:6, herdMin:3, herdMax:6, stagShare:0.25, rabbits:22, homeRange:260, rabbitRange:120,
      breed:70, deerWalk:16, deerRun:95, rabbitHop:34, rabbitRun:80, deerShy:170, rabbitShy:80, gunfireShy:320, calmAfter:6 }) : null,
    gunCrew: OPEN_MAP ? Object.freeze({ reach:600, keepInRegiment:6, clickRadius:26 }) : null,
    // Troop kinds, each with a strength and a weakness (open map only). Multipliers on the base type.
    // Period troops (open map only): each with a strength and a weakness.
    // sides: who fields it (France trains, Britain's AI recruits by britishShare);
    // names: the British name for a kind both armies field.
    troops: OPEN_MAP ? Object.freeze({ fillReach:700, britishShare:Object.freeze({ grenadier:0.15, voltigeur:0.15, rifle:0.15, greys:0.45, hussar:0.55, heavy12:0.3, howitzer:0.2, horseart:0.2, mounted:0.35 }), kinds:Object.freeze({
      grenadier: Object.freeze({ base:'infantry', label:'Grenadier', plural:'Grenadiers', sides:['france', 'britain'], extra:Object.freeze({ bread:20, steel:1, leather:1 }), time:1.4,
        hp:1.4, melee:1.3, shock:0.7, speed:0.85, pro:'stormtroep: gooit granaten, wint met de bajonet en ramt poorten; 40% meer leven', con:'15% trager, duurder en door zijn lengte een makkelijk doel' }),
      voltigeur: Object.freeze({ base:'infantry', label:'Voltigeur', plural:'Voltigeurs', sides:['france', 'britain'], names:Object.freeze({ britain:['Light Company', 'Light Companies'] }),
        extra:Object.freeze({ bread:12 }), time:1.1,
        hp:0.75, melee:0.7, range:1.25, speed:1.15, pro:'verspreid en ongrijpbaar: kogels missen vaak; schiet 25% verder naar believen, 15% sneller', con:'prooi voor ruiters: zijn carré houdt slecht; zwak van dichtbij' }),
      guard: Object.freeze({ base:'infantry', label:'Oude Garde', plural:'Oude Garde', sides:['france'], extra:Object.freeze({ bread:50, steel:4, leather:2, gold:3 }), time:1.8, max:24,
        hp:1.6, melee:1.5, ranged:1.15, shock:0.35, speed:0.9, pro:'iedereen in de buurt houdt moed; 60% meer leven, 50% sterker met de bajonet, wijkt bijna nooit', con:'wijkt de Garde toch, dan schrikt het hele leger; heel duur, hooguit 24 man' }),
      sapper: Object.freeze({ base:'infantry', label:'Sapeur', plural:'Sapeurs', sides:['france'], extra:Object.freeze({ bread:12, planks:2, steel:1 }), time:1.2,
        hp:1.1, melee:1.25, ranged:0.8, work:2, pro:'hakt met de bijl een vijandelijke muur of poort open; graaft, versterkt en herstelt 3x zo snel', con:'20% zwakker vuur en kwetsbaar voor ruiters' }),
      rifle: Object.freeze({ base:'infantry', label:'95th Rifleman', plural:'95th Rifles', sides:['britain'], extra:Object.freeze({ bread:20, steel:2 }), time:1.3,
        hp:0.9, range:1.6, ranged:1.25, reload:1.6, vision:1.25, pro:'scherpschutter: kiest officieren, tamboers en kanonniers als doel; 60% verder en 25% treffender', con:'laadt 60% trager; verloren in een handgemeen en tegen ruiters' }),
      sharpshooter: Object.freeze({ base:'infantry', label:'Scherpschutter', plural:'Scherpschutters', sides:['france', 'britain'], loose:true, max:12, extra:Object.freeze({ bread:30, steel:5, leather:2 }), time:1.6,
        hp:0.8, melee:0.5, range:1.75, ranged:2.6, reload:2.1, vision:1.45, speed:1.1, pro:'werkt los van de regimenten: getrokken geweer, 75% verder en veel zuiverder; kiest officieren, tamboers en kanonniers; in dekking onzichtbaar tot hij schiet', con:'laadt twee keer zo traag en schiet niet onder het lopen; van dichtbij verloren, hooguit 12 man' }),
      cuirassier: Object.freeze({ base:'cavalry', label:'Kurassier', plural:'Kurassiers', sides:['france'], extra:Object.freeze({ bread:30, steel:8, leather:4 }), time:1.4,
        hp:1.5, armour:0.3, charge:1.3, speed:0.85, pro:'kuras houdt 30% van de kogels en 25% van de sabelslagen tegen; wint van andere ruiters; zware charge', con:'15% trager en na een charge buiten adem; kost veel staal en leer' }),
      lancer: Object.freeze({ base:'cavalry', label:'Poolse Lansier', plural:'Poolse Lansiers', sides:['france'], extra:Object.freeze({ bread:20, planks:2, leather:3 }), time:1.2,
        charge:1.2, vsInfantry:1.5, vsCavalry:0.75, speed:1.05, pro:'zijn lans reikt over de bajonetten: het gevaarlijkst voor een carré en voor vluchtenden', con:'verliest van dichtbij van andere ruiters' }),
      hussar: Object.freeze({ base:'cavalry', label:'Huzaar', plural:'Huzaren', sides:['france', 'britain'], names:Object.freeze({ britain:['Light Dragoon', 'Light Dragoons'] }), extra:Object.freeze({ leather:2 }), time:0.9,
        hp:0.75, charge:0.8, speed:1.25, vision:1.4, reload:0.8, pro:'jager: rijdt vluchtenden en kanonniers neer; 25% sneller, 40% verder zicht', con:'stuit af op infanterie die vast in linie staat; 25% minder leven' }),
      greys: Object.freeze({ base:'cavalry', label:'Scots Grey', plural:'Scots Greys', sides:['britain'], extra:Object.freeze({ bread:30, steel:3, leather:4 }), time:1.4,
        hp:1.35, charge:1.4, speed:0.9, pro:'zijn charge jaagt schrik aan: 60% meer moraalverlies en 40% zwaarder', con:'na de charge 10 seconden losgeslagen: dan 40% meer schade; 10% trager' }),
      // Guns from the foundry (the plain gun is the 6-pounder).
      heavy12: Object.freeze({ base:'artillery', label:'12-ponder', plural:'12-ponders', sides:['france', 'britain'], extra:Object.freeze({ planks:25, steel:50 }), time:1.4,
        hp:1.2, ranged:1.35, range:1.2, speed:0.7, reload:1.2, pro:'zware kogel rolt door naar de rijen erachter; 35% meer schade, 20% verder', con:'5 seconden nodig om op te stellen; 30% trager, laadt traag, kost veel staal' }),
      howitzer: Object.freeze({ base:'artillery', label:'Houwitser', plural:'Houwitsers', sides:['france', 'britain'], extra:Object.freeze({ planks:10, steel:35 }), time:1.2,
        ranged:0.85, reload:1.15, lobbed:true, works:2.5, pro:'granaten in een boog over dekking heen; 2,5x schade aan loopgraven en torens', con:'kan niet dichtbij schieten: wie onder de boog komt, is veilig' }),
      horseart: Object.freeze({ base:'artillery', label:'Rijdende artillerie', plural:'Rijdende artillerie', sides:['france', 'britain'], names:Object.freeze({ britain:['Royal Horse Artillery', 'Royal Horse Artillery'] }),
        extra:Object.freeze({ planks:15, leather:12 }), time:1.0,
        hp:0.85, ranged:0.8, speed:1.7, reload:0.85, pro:'rijdt voor, schiet bijna meteen en is weer weg: 70% sneller, laadt 15% sneller', con:'20% minder schade en een onbeschermde bediening' }),
      // An officer on horseback, from the stable.
      mounted: Object.freeze({ base:'officer', building:'stable', label:'Officier te paard', plural:'Officieren te paard', sides:['france', 'britain'], extra:Object.freeze({ bread:30, leather:4 }), time:1.2,
        hp:1.3, speed:1.7, vision:1.3, steady:0.85, pro:'70% sneller, ziet 30% verder, zijn regiment verliest 15% minder moraal', con:'te paard een duidelijk doel voor scherpschutters' })
    }) }) : null,
    // Sharpshooters (sharpshooter-v1), distances in px, seconds: how far he looks for the edge of a wood, how near one must
    // come to see him lying still in the open or in a wood, how long a shot betrays him, and the British commander's own.
    sharpshooter: OPEN_MAP ? Object.freeze({ kind:'sharpshooter', seek:70, seen:130, seenInWood:85, betray:4, settle:2,
      ai:Object.freeze({ after:300, every:150, most:6, reach:1500, flee:150 }) }) : null,
    // What only this kind of soldier can do, and its undoing (troop-traits-v1). Factors on damage unless
    // noted; 'vs' by what it strikes, 'takes' by what strikes it.
    troopTraits: OPEN_MAP ? Object.freeze({ kinds:Object.freeze({
      infantry: Object.freeze({ good:['ruiters (in carré)', 'een vuurgevecht in linie'], bad:['grenadiers en Garde van dichtbij', 'kartets'], volley:0.88, square:1.08, label:'Linie-infanterie', pro:'staat vast: laadt in linie 12% sneller en maakt een hecht carré tegen ruiters', con:'verliest van dichtbij van elitetroepen en schiet niet verder dan een ander' }),
      grenadier: Object.freeze({ good:['voetvolk van dichtbij', 'poorten', 'loopgraven'], bad:['musketvuur op afstand', 'artillerie', 'snelle ruiters'], vs:{ foot:1.25 }, hews:{ gate:1.2 }, takes:{ ball:1.2 } }),
      voltigeur: Object.freeze({ good:['linies op afstand', 'artillerie'], bad:['alle ruiters', 'grenadiers van dichtbij'], takes:{ ball:0.65, horse:1.7 }, square:0.45 }),
      guard: Object.freeze({ good:['voetvolk van dichtbij', 'ruiters'], bad:['artillerie', 'scherpschutters', 'eigen verliezen'], vs:{ cavalry:1.25 }, aura:{ reach:420, shock:0.7, breaks:0.5, dismay:28 } }),
      sapper: Object.freeze({ good:['muren en poorten', 'bouwen en graven'], bad:['ruiters', 'een vuurgevecht'], hews:{ wall:2.2, gate:3 }, takes:{ horse:1.25 } }),
      rifle: Object.freeze({ good:['officieren en tamboers', 'kanonniers', 'langzame troepen'], bad:['alle ruiters', 'de bajonet'], picks:true, takes:{ horse:1.6, melee:1.5 }, square:0.4 }),
      sharpshooter: Object.freeze({ good:['officieren en tamboers', 'kanonniers', 'op de loer liggen'], bad:['alle ruiters', 'wie dichtbij komt'], picks:true, takes:{ ball:0.55, horse:1.7, melee:1.6 }, square:0.4 }),
      cavalry: Object.freeze({ good:['vluchtenden', 'losse schutters'], bad:['carrés', 'zware ruiters'], vs:{ routing:1.2 }, label:'Lichte cavalerie', pro:'snel ter plaatse; 20% harder tegen vluchtenden', con:'loopt stuk op een carré en verliest van zware ruiters' }),
      cuirassier: Object.freeze({ good:['andere ruiters', 'musketvuur'], bad:['carrés', 'een tegenaanval na de charge'], vs:{ cavalry:1.35 }, takes:{ melee:0.75 }, spent:{ seconds:6, takes:1, stamina:45 } }),
      lancer: Object.freeze({ good:['carrés', 'vluchtenden', 'voetvolk'], bad:['andere ruiters'], vs:{ routing:1.25 }, reach:0.5, takes:{ horse:1.35 } }),
      hussar: Object.freeze({ good:['vluchtenden', 'kanonnen', 'losse schutters'], bad:['een vaste linie', 'zware ruiters'], vs:{ routing:1.7, guns:1.5, steady:0.65 } }),
      greys: Object.freeze({ good:['wankelende regimenten', 'voetvolk in colonne'], bad:['een tegenaanval na de charge', 'carrés'], terror:1.6, spent:{ seconds:10, takes:1.4, stamina:35 } }),
      artillery: Object.freeze({ good:['dichte rijen', 'gebouwen'], bad:['ruiters in de flank', 'wie dichtbij komt'], setUp:2, label:'Veldgeschut', pro:'schiet het verst; laadt van dichtbij vanzelf kartets tegen dichte rijen', con:'2 seconden nodig om op te stellen; weerloos als de vijand bij het kanon komt' }),
      heavy12: Object.freeze({ good:['diepe colonnes', 'muren', 'dichte rijen'], bad:['ruiters', 'snel verplaatsen'], bowls:0.45, setUp:5, takes:{ horse:1.3 } }),
      howitzer: Object.freeze({ good:['loopgraven en torens', 'troepen achter dekking'], bad:['wie dichtbij staat', 'snelle ruiters'], dead:110, setUp:3 }),
      horseart: Object.freeze({ good:['verrassen in de flank', 'trage troepen'], bad:['musketvuur', 'zwaar geschut'], setUp:0.5, takes:{ ball:1.4 } }),
      mounted: Object.freeze({ good:['een regiment bijhouden', 'ver vooruit kijken'], bad:['scherpschutters', 'musketvuur'], takes:{ ball:1.5 } })
    }) }) : null,
    // (good and bad: whom to send them against and whom to keep them from, on the card of troop-card-v1.)
    // Weight and momentum (troop-physics-v1): seconds to full speed, speed lost in a turn, px/s thrown by a
    // shell of this much damage, the odds to be felled by it or to stagger from a ball.
    troopPhysics: OPEN_MAP ? Object.freeze({ start:Object.freeze({ infantry:0.45, officer:0.45, drummer:0.45, cavalry:1.1 }), least:0.3, turnLoss:0.6, steps:30,
      mass:Object.freeze({ cavalry:2.2, cuirassier:2.9, greys:2.7, hussar:1.8, lancer:2, grenadier:1.15, guard:1.2, voltigeur:0.9 }),
      fullBlast:60, throwSpeed:70, fell:0.6, stagger:0.45 }) : null,
    // Grouped, context-sensitive bottom menu (open map only).
    actionMenu: OPEN_MAP ? Object.freeze({ version:1 }) : null,
    // Fort parts (open map only, fieldworks-v1): walls in short pieces and gates; distances in game px.
    fieldworks: OPEN_MAP ? Object.freeze({ pieceLength:30, thickness:9, snap:26, gateReach:40, maxPieces:160, repairReach:500,
      wall:Object.freeze({ label:'Muur', cost:Object.freeze({ wood:12, mason:true }), hp:300 }),
      gate:Object.freeze({ label:'Poort', cost:Object.freeze({ wood:35, planks:15, iron:10, mason:true }), hp:420 }),
      // Behind the wall (fort-posts-v1): a raised walkway, a platform for one gun, a wall tower.
      // Nests for the sharpshooters (sniper-nest-v1): reach against their own, how far they look out and from how near they are
      // seen up there (px); hand on it, last step up (px); the fall when it is shot down. room: men; cover: share of the damage;
      // height of the floor (m); inside: one does not see him. corner: the sentry boxes of a fortress, how far in he stands.
      nests:Object.freeze({ range:1.3, vision:480, seen:40, grip:30, climb:22, fall:45,
        lookout:Object.freeze({ label:'Uitkijktoren', name:'de uitkijktoren', cost:Object.freeze({ wood:70 }), hp:260, size:40, room:2, most:4, height:2.6, cover:0.5, shell:20 }),
        guerite:Object.freeze({ label:'Hoektorentje', name:'het hoektorentje', cost:Object.freeze({ wood:30, iron:15, mason:true }), hp:420, size:32, room:1, most:6, height:1.5, cover:0.3, inside:true }),
        corner:Object.freeze({ label:'Hoektorentje', name:'het hoektorentje', room:1, height:0.4, cover:0.3, inside:true, back:16, out:9 }) }),
      // Dragging troops to a place in a fort (fort-place-v1): how near a fort, the hand on a man (screen px), before it is a drag, how near a wall.
      place:Object.freeze({ reach:900, grip:24, dragPx:12, snap:46 }),
      walk:Object.freeze({ label:'Weergang', cost:Object.freeze({ planks:5 }), hp:220, depth:36, offset:24, height:0.65, range:1.5, most:1.55 }),
      battery:Object.freeze({ label:'Kanonplatform', cost:Object.freeze({ wood:40, planks:20, iron:10, mason:true }), hp:400, depth:58, offset:35, height:0.5, range:1.3 }),
      tower:Object.freeze({ label:'Muurtoren', cost:Object.freeze({ wood:80, planks:20, iron:30, mason:true }), hp:950, size:52, spacing:90, range:250, reload:2.6, shots:3, damage:18, vision:380 }),
      // Dry ditch before the wall (fort-ditch-v1): from and to (px out from the wall), depth in metres, digging
      // speed against building, bridge width, and the pace of foot soldiers and of horses and guns in it.
      ditch:Object.freeze({ label:'Droge gracht', cost:Object.freeze({ wood:5 }), hp:200, from:17, to:53, depth:0.62, pace:0.45, bridge:46, foot:0.3, heavy:0.12 }),
      // Obstacles and the palisade (fort-obstacles-v1). Pace of enemy foot and of horses and guns, of own men;
      // clearing: strength one enemy takes away in a second. palisade.pace: raised so much sooner than stone.
      palisade:Object.freeze({ label:'Palissade', cost:Object.freeze({ wood:6 }), hp:130, pace:2, cover:Object.freeze({ damage:0.65, shock:0.6 }) }),
      obstacles:Object.freeze({ max:80, own:0.6, clearing:3,
        abatis:Object.freeze({ label:'Verhakking', cost:Object.freeze({ wood:14 }), hp:320, length:44, depth:32, foot:0.25, heavy:0.08 }),
        cheval:Object.freeze({ label:'Spaanse ruiters', cost:Object.freeze({ wood:12 }), hp:180, length:44, depth:24, foot:0.5, heavy:0.05 }) }),
      // A breach held (fort-hold-v1). The barricade: per piece of wall, cost and pace as for an obstacle. hold: how near a
      // tap must fall and a regiment be for the button; the barricade lies so far in (behind a rampart), the first line so
      // far behind it and each reserve again; share of its strength and morale at which a regiment is relieved; one man's
      // work a second while no enemy is within `quiet`; what soldiers throw up has `rough` of the strength.
      barricade:Object.freeze({ label:'Versperring', cost:Object.freeze({ wood:8 }), hp:170, depth:20, foot:0.3, heavy:0.06, clearing:8, cover:Object.freeze({ damage:0.6, shock:0.6 }) }),
      hold:Object.freeze({ tap:30, call:700, offset:5, offsetDeep:22, stand:44, behind:85, spent:0.5, nerve:32, near:90, quiet:190, pause:2, work:0.0045, rough:0.6, wreck:25 }),
      // Of earth (fort-earth-v1): cheap and soon dug, it swallows round shot (soak: share that does harm) but is easily
      // climbed (climb: pace of the enemy on it; step: of the besieger over his own; dig: speed against building). Side of a redoubt with its way in at
      // the back, and faces of a flèche with the angle between them.
      earth:Object.freeze({ label:'Aarden wal', cost:Object.freeze({ wood:4 }), hp:260, soak:0.45, climb:0.3, step:0.75, dig:1.7, cover:Object.freeze({ damage:0.5, shock:0.45 }), redoubt:120, entry:44, face:120, angle:1.75 }),
      // The storm on a wall that stands (fort-storm-v1): brushwood into the ditch, ladders against the wall. How many of
      // each a regiment brings, from how far out they are thrown and set up (more before a rampart), bundles for 30 px of
      // ditch, seconds to raise a ladder, half its width in use and the pace on it; what one defender within `grip` of its
      // top takes from it in a second, what a fall costs so many climbers; how far aside the second attack goes in.
      // How far along the wall a man goes to a ladder, how many held up at it send for them, seconds until the next party.
      storm:Object.freeze({ along:200, call:4, again:14, ladders:3, bundles:6, apart:28, throwAt:62, throwDeep:88, setAt:24, setDeep:34, fill:2, raise:2.5, half:15, pace:0.4, grip:54, push:5, fall:34, falls:3, steady:70,
        aside:Object.freeze([120, 300]), regiments:3, stay:70,
        ladder:Object.freeze({ label:'Stormladder', cost:Object.freeze({ wood:8 }), hp:60 }), fascine:Object.freeze({ label:'Takkenbossen', cost:Object.freeze({ wood:4 }), hp:90 }) }),
      // Inside the fort (fort-yard-v1). The magazine gives every gun in reach a round each so many seconds, and
      // blows up when shot to pieces; the post restores so much morale a second. shell: how near a ball must fall.
      yard:Object.freeze({
        magazine:Object.freeze({ label:'Kruitmagazijn', cost:Object.freeze({ wood:60, iron:30 }), hp:170, size:64, max:2, reach:320, seconds:4, shell:46, radius:135, damage:190, shock:60, works:380 }),
        post:Object.freeze({ label:'Commandopost', cost:Object.freeze({ wood:80, iron:10 }), hp:420, size:64, max:2, reach:260, morale:1.6 }) }),
      // Strengthening in steps (fort-strength-v1): stakes to stone, stone to a heavy wall, the wall tower twice.
      strength:Object.freeze({ reach:34,
        stone:Object.freeze({ label:'Stenen muur', cost:Object.freeze({ wood:9, mason:true }), hp:300, seconds:14 }),
        wall:Object.freeze([null, Object.freeze({ label:'Muur', hp:300 }),
          Object.freeze({ label:'Zware muur', cost:Object.freeze({ wood:12, steel:2, mason:true }), hp:540, seconds:20, cover:Object.freeze({ damage:0.36, shock:0.36 }) })]),
        tower:Object.freeze([null, Object.freeze({ label:'Muurtoren', hp:950, range:250, reload:2.6, shots:3, damage:18, vision:380 }),
          Object.freeze({ label:'Versterkte muurtoren', cost:Object.freeze({ wood:60, planks:15, steel:15, mason:true }), seconds:25, hp:1350, range:270, reload:2.5, shots:4, damage:20, vision:410 }),
          Object.freeze({ label:'Zware muurtoren', cost:Object.freeze({ wood:80, planks:25, steel:35, mason:true }), seconds:35, hp:1800, range:290, reload:2.4, shots:5, damage:22, vision:440 })]) }),
      // An arrowhead before a corner (fort-bastion-v1): how far it takes up the walls, how long its flanks are and
      // how far its point lies out (px); the corners it fits (radians between the walls).
      bastion:Object.freeze({ label:'Bastion', cost:Object.freeze({ wood:380, iron:40, mason:true }), reach:60, gorge:112, flank:60, point:150, sharpest:1.05, bluntest:2.45 }),
      // Walls that close into a ring are one fort (fort-ring-v1): how near ends must lie to join, and how small and large
      // a ring may be (px squared) to have a yard and a rampart.
      // Nobody through a wall (solid-walls-v1): seconds between looks for a way, seconds against a wall without one before he climbs, px that are a leap and no step.
      solid:Object.freeze({ look:.6, patience:30, leap:46, over:6, shift:34, stride:12 }),
      ring:Object.freeze({ join:14, least:6000, most:600000 }),
      // A complete fort in one go (fortress-v1): strength of 60 px of its rampart and of its gate, and how many a side may have.
      fortress:Object.freeze({ label:'Vesting', cost:Object.freeze({ wood:900, planks:150, steel:80, mason:true }), hp:640, gateHp:640, sight:430, max:1, slide:1500 }),
      // Whole forts of ordinary walls in one go (fort-design-v1): half the side of the square; of the star also how far its
      // bastions take up the walls, how long their flanks are and how far their points lie out (px).
      designs:Object.freeze({
        fort:Object.freeze({ label:'Klein fort', cost:Object.freeze({ wood:460, planks:60, iron:80, mason:true }), half:150, slide:600 }),
        starfort:Object.freeze({ label:'Sterfort', cost:Object.freeze({ wood:700, planks:80, iron:120, mason:true }), half:180, gorge:90, flank:60, point:82, slide:1300 }) }),
      // Manning a fort in one order (fort-garrison-v1): how far the button works and enemies are looked for, room per man
      // along the parapet, the widest gap in one stretch of it, and from how many regiments of foot one stays behind as a reserve.
      garrison:Object.freeze({ call:900, watch:1100, slot:15, gap:76, reserveFrom:4 }),
      // The garrison mans the walls by itself (fort-watch-v1): how near the enemy comes to the walls, seconds without him
      // before they stand down, and how much harder a shot from the rampart strikes a man below.
      watch:Object.freeze({ reach:620, calm:15, down:1.25 }),
      // The player's guns on a chosen piece of enemy wall (fort-breach-v1): how near a tap must fall, where the gun
      // stands (share of its range), and how near an enemy draws its fire instead.
      breach:Object.freeze({ tap:26, stand:0.9, danger:130 }),
      coverRaised:Object.freeze({ damage:0.35, shock:0.3 }),
      // Behind his own wall a man takes this share of a shot that must cross it; an enemy on top takes more.
      coverDepth:56, cover:Object.freeze({ damage:0.45, shock:0.45 }), exposed:1.3,
      // Pace while climbing over: own men, the enemy, horses and guns.
      pace:Object.freeze({ own:0.35, enemy:0.04, heavy:0.03 }),
      // Own troops go through an opening (fort-gates-v1): points before it and round corners, the longest way
      // round worth it, clearance from the wall, seconds between looks, and how near a gun comes to a point.
      gates:Object.freeze({ before:46, corner:58, ditchBefore:74, ditchCorner:98, clear:20, detour:1400, look:0.4, gun:24 }),
      shellDamage:45, shellReach:30 }) : null,
    // Sound (soundscape-v1): loudness of the whole and its parts, most sounds at once, and in which picture of each job the tool comes down.
    sound: Object.freeze({ master:1.5, battle:.95, land:1.05, landPhone:1.7, ui:.55, voices:30, voicesLight:20, volley:7, blow:Object.freeze({ work:2, mine:2, farm:2, build:1 }) }),
    // Scenario "Verdedig het fort" (fort-scenario-v1): where, half its size, the garrison, and the waves (regiments
    // of foot with so many men, of horse, and guns; `from`: direction in radians, 0 is east). Seconds, game px.
    fortScenario: OPEN_MAP ? Object.freeze({ at:Object.freeze({ x:4900, y:2350 }), half:Object.freeze({ x:402, y:282 }),
      workers:8, garrison:28, regiments:4, guns:4, relief:24, charted:1000,
      // Turf instead of fields before the gate (fort-glacis-v1), in px from the middle of the fort: where it lies, and where clean grass is taken from.
      glacis:Object.freeze({ x:-190, y:760, rx:590, ry:380, high:240, tuft:95, from:Object.freeze([ 285, 520, 230, 330 ]),
        track:Object.freeze([ [-1150, 522], [-1010, 540], [-850, 660], [-600, 745], [-330, 745], [-110, 690], [0, 580], [0, 455] ]) }), wood:700, iron:200, prepare:75, pause:50, longest:420, distance:1500, broken:0.15, spent:0.45, idle:30, gone:1150, yardMen:5, yardSeconds:10,
      supply:Object.freeze({ wood:260, iron:80 }),
      // "Verover het fort" (fort-assault-v1): regiments of the attacker and of the garrison,
      // seconds until relief, and the least morale of a man over the wall (of all,
      // once they are so many times stronger); how often they bar a breach, and with how many men at least.
      assault:Object.freeze({ distance:1130, sight:760, foot:7, men:30, battery:5, garrison:24, guns:2, reserve:2, relief:540, again:240, nerve:45, beaten:3.5, bars:4, barMen:8, reliefFoot:2, wood:500, iron:100 }),
      waves:Object.freeze([ { foot:2, men:16 }, { foot:2, men:20, guns:1, from:-0.6 }, { foot:3, men:20, horse:1, from:0.6 }, { foot:3, men:24, guns:2 },
        { foot:4, men:24, horse:1, guns:2, from:-0.7 }, { foot:5, men:24, guns:3, from:0.7 }, { foot:5, men:28, horse:2, guns:3 }, { foot:7, men:30, horse:2, guns:4 } ].map(Object.freeze)) }) : null,
    // A village house held by foot (strongpoint-v1): its strength, how much larger it is drawn than its plan, px of
    // wall per man, the most men in it, enemies in the yard of a fort that make its garrison fall back (up to `driven` s after it lost its post), seconds between two men at the door, seconds to cut loopholes, what a shell does to it, what its
    // fall does to each man in it, morale a second inside, the share of a hit that reaches the officer in the middle,
    // the most one hit shakes a man, seconds a ruin burns, `danger` px within which a gun told to fire at a house looks
    // to itself first, breaking the door in (px from the walls, least men, man-seconds, morale of the stormers and from how far, what it does to the garrison), and the cover before and after the loopholes.
    strongpoint: OPEN_MAP ? Object.freeze({ hp:480, scale:1.6, spacing:11, most:36, intruders:6, driven:90, danger:90, force:Object.freeze({ reach:46, least:6, work:600, steady:76, from:560, hurt:30, shock:30 }), enter:0.35, cutSeconds:20, shell:40, collapse:35, steady:2.6, tall:78, call:420,
      // Barred doors and boarded windows: seconds to put up and to clear, how much longer the door then holds, the share of a hit that still comes in, and what one shell knocks off it.
      barricade:Object.freeze({ seconds:14, clear:5, work:3, damage:0.85, shell:0.12 }), middle:0.4, shockMost:3, burn:90,
      cover:Object.freeze({ damage:0.5, shock:0.5 }), loopholes:Object.freeze({ damage:0.32, shock:0.35 }) }) : null,
    // Buildable musketry tower (open map only): range and vision in game px.
    towers: OPEN_MAP ? Object.freeze({ cost:Object.freeze({ wood:140, planks:20, stone:30 }), hp:1100, range:240, reload:2.6, shots:2, damage:18,
      vision:420, aiAfter:300, aiMax:2, aiStone:1,
      levels:Object.freeze([null,
        Object.freeze({ label:'Basistoren', hp:1100, range:240, reload:2.6, shots:2, damage:18, vision:420 }),
        Object.freeze({ label:'Versterkte toren', cost:Object.freeze({ wood:120, planks:30, iron:40, mason:true }), seconds:20,
          hp:1600, range:270, reload:2.4, shots:3, damage:18, vision:450 }),
        Object.freeze({ label:'Zwaar versterkte toren', cost:Object.freeze({ wood:160, planks:45, steel:40, mason:true }), seconds:30,
          hp:2200, range:300, reload:2.2, shots:3, damage:22, vision:480 })]) }) : null,
    architecture: Object.freeze({
      version:'2.1', serviceGeneration:21, allowNewVersionPatchFiles:false, legacyBaseline:'0.7.1', legacyBaselineCommit:'29b038d3655d05be968bff6a80cb8f3162f1c8e8', migrationStrategy:'strangler-by-subsystem'
    })
  });

  global.NRTS_CONFIG = config;
  global.NRTS?.subsystems.register('config', config, { phase:'foundation', responsibility:'central immutable tuning and architecture policy' });
})(window);
