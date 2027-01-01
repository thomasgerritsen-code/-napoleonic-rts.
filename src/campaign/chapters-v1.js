'use strict';
// ---------- De veldtocht: the chapters, and how far the player has come ----------
// Six battles that belong together, each with its own order of battle. Read by the start menu
// (the map with the pennants, campaign-map-v1.js) and by the battle itself (campaign-v1.js).
// A chapter: where its pennant stands on the staff map (share of its width and height), the story,
// the task, what earns the two extra medals (`lost`: share of one's own men at most, `swift`: seconds),
// and either `scenario` (one of the fort scenarios) or `field` (a battle in the open):
//   map, mark: the place it is about (r: its size); look: where the view begins;
//   own / foe: troops [kind, x, y, men, troop?]; later: troops that come at a given second, going to `to`;
//   win: 'hold' (the mark is yours for `hold` s), 'last' (hold it until `until` s) or 'break' (the enemy down to `broken`);
//   foes: 'guard' (they stand by the mark and take it back) or 'attack' (the ordinary commander leads them on).
(function installCampaignChapters(root) {
  const CHAPTERS = [
    { id: 'brug', name: 'De brug', place: 'Les Grands Bois', pin: [.425, .815],
      story: 'De oorlog is uitgebroken en jij voert de voorhoede aan. De Britten houden de brug bij Les Grands Bois bezet. Zonder die brug komt het leger de rivier niet over.',
      task: 'Steek de rivier over en houd het bruggenhoofd aan de overkant.',
      tip: 'Laat je kanonnen eerst de bezetting beschieten. Iets noordelijker ligt nog een brug: wie daar oversteekt, valt ze in de flank.',
      lost: .35, swift: 420,
      field: { map: 'rivierdal', mark: { x: 2150, y: 3050, r: 190, name: 'het bruggenhoofd' }, look: [1700, 3130], win: 'hold', hold: 40, foes: 'guard',
        own: [['foot', 1480, 3250, 28], ['foot', 1400, 3400, 28], ['foot', 1560, 3420, 28], ['horse', 1300, 3560, 10], ['guns', 1690, 3260], ['guns', 1700, 3340]],
        foe: [['foot', 2180, 2870, 22], ['foot', 2190, 3230, 22], ['guns', 2210, 3050], ['foot', 2560, 3040, 20]],
        later: [{ at: 90, side: 'britain', say: 'De Britten sturen hulp naar de brug!', troops: [['foot', 3080, 3000, 22], ['horse', 3100, 3160, 8]] }] } },
    { id: 'dorp', name: 'Het dorp', place: 'Relais de la Colline', pin: [.487, .485],
      story: 'De Britten hebben gehoord dat de brug is gevallen en sturen alles wat ze in de buurt hebben. Het leger is nog onderweg. Jij staat met een paar regimenten in het dorp.',
      task: 'Houd het dorp tot het leger er is.',
      tip: 'Zet je mannen in een linie aan de oostkant, met de kanonnen ertussen. Een regiment in een huis is moeilijk weg te krijgen.',
      lost: .4, swift: 0,
      field: { map: 'rivierdal', mark: { x: 2200, y: 1970, r: 300, name: 'het dorp' }, look: [2330, 1980], win: 'last', until: 420, taken: 30, foes: 'attack',
        own: [['foot', 2450, 1630, 28], ['foot', 2470, 1990, 28], ['foot', 2450, 2350, 28], ['horse', 2060, 2240, 10], ['guns', 2460, 1810], ['guns', 2460, 2170]],
        foe: [['foot', 3420, 1900, 22], ['foot', 3440, 2060, 22]],
        later: [{ at: 120, side: 'britain', say: 'Er komen meer Britten over de heuvel, met kanonnen!', troops: [['foot', 3460, 2000, 24], ['foot', 3460, 2180, 24], ['guns', 3560, 2090]] },
          { at: 265, side: 'britain', say: 'De laatste aanval: infanterie en cavalerie tegelijk!', troops: [['foot', 3460, 1900, 26], ['foot', 3480, 2060, 26], ['foot', 3460, 2220, 22], ['horse', 3400, 2400, 9]] }] } },
    { id: 'veldslag', name: 'De veldslag', place: 'Plaine des Loups', pin: [.69, .555],
      story: 'Het hele leger is over de rivier. Op de open vlakte ten oosten van het bos wachten de Britten je op. Dit keer verstopt niemand zich: leger tegen leger.',
      task: 'Versla het Britse leger op het open veld.',
      tip: 'Houd een regiment achter de linie als reserve. Cavalerie in de flank van een linie doet meer dan een aanval van voren.',
      lost: .45, swift: 420,
      field: { map: 'rivierdal', look: [3200, 2080], win: 'break', broken: .18, foes: 'attack',
        own: [['foot', 3080, 1760, 30], ['foot', 3060, 1910, 30], ['foot', 3060, 2060, 30], ['foot', 3060, 2210, 30], ['foot', 2860, 1990, 28, 'grenadier'], ['horse', 3020, 1600, 12], ['horse', 3020, 2400, 12], ['guns', 3070, 1835], ['guns', 3070, 2135]],
        foe: [['foot', 4240, 1740, 28], ['foot', 4260, 1890, 28], ['foot', 4260, 2040, 28], ['foot', 4240, 2190, 28], ['horse', 4200, 1580, 11], ['guns', 4380, 1880], ['guns', 4380, 2080]],
        later: [{ at: 150, side: 'france', say: 'Versterking! Een vers regiment komt uit het westen.', troops: [['foot', 2500, 2080, 28]], to: [2950, 2080] },
          { at: 170, side: 'britain', say: 'De Britten brengen hun reserve in de strijd!', troops: [['foot', 4760, 1860, 28], ['foot', 4780, 2040, 28], ['horse', 4740, 2240, 10]] }] } },
    { id: 'beleg', name: 'Het beleg', place: 'Fort Napoleon', pin: [.935, .47], scenario: 'verover',
      story: 'Wat er van het Britse leger over is, heeft zich in het fort teruggetrokken. Zolang dat in hun handen is, kun je niet verder. Achter de heuvels verzamelt zich al een ontzettingsleger.',
      task: 'Schiet een bres in de muur en neem het fort in voor het ontzet komt.',
      tip: 'Laat alle kanonnen op hetzelfde muurstuk schieten, met infanterie ervoor tegen hun jagers. Storm zodra de bres open is.',
      lost: .5, swift: 360 },
    { id: 'wallen', name: 'De wallen', place: 'Fort Napoleon', pin: [.935, .69], scenario: 'verdedig',
      story: 'Het fort is van jou, maar de Britten willen het terug. Ze komen in golven, elke golf zwaarder dan de vorige. Jouw leger heeft tijd nodig om de bergen in te trekken.',
      task: 'Houd het fort tegen acht aanvalsgolven.',
      tip: 'Laat je boeren tussen de golven de muren herstellen, en zet de kanonnen achter de schietgaten van de bastions.',
      lost: .35, swift: 0 },
    { id: 'pas', name: 'De pas', place: 'Saint-Pierre-du-Col', pin: [.95, .165],
      story: 'De Britten staan met hun laatste leger in de bergen en houden de pas bij Saint-Pierre-du-Col. Wie de pas heeft, heeft het land. Dit is de slag die de oorlog beslist.',
      task: 'Verover de pas en houd hem.',
      tip: 'De weg loopt tussen twee bergen door. Breng je kanonnen voor je infanterie uitloopt, en houd je cavalerie klaar voor hun reserve.',
      lost: .5, swift: 480,
      field: { map: 'bergpas', mark: { x: 6330, y: 1870, r: 260, name: 'de pas' }, look: [5350, 1560], win: 'hold', hold: 60, foes: 'guard',
        own: [['foot', 5060, 1400, 30], ['foot', 5040, 1550, 30], ['foot', 5020, 1700, 30], ['foot', 4860, 1420, 30], ['foot', 4840, 1590, 30, 'grenadier'], ['horse', 4760, 1280, 12], ['horse', 4700, 1740, 12], ['guns', 5130, 1475], ['guns', 5230, 1550], ['guns', 5110, 1625]],
        foe: [['foot', 6120, 1510, 26], ['foot', 6090, 1870, 26], ['foot', 6120, 2230, 26], ['foot', 6420, 1690, 26], ['foot', 6430, 2050, 26, 'grenadier'], ['guns', 6120, 1690], ['guns', 6120, 2050], ['horse', 6620, 1700, 11]],
        later: [{ at: 130, side: 'britain', say: 'Over de bergweg komt Britse versterking aan!', troops: [['foot', 7060, 1700, 26], ['foot', 7080, 1850, 26], ['horse', 7120, 2000, 10]] },
          { at: 165, side: 'france', say: 'Versterking! Twee verse regimenten sluiten zich aan.', troops: [['foot', 4500, 1180, 28], ['foot', 4480, 1320, 28]], to: [5060, 1520] }] } }
  ].map(c => Object.freeze(c));

  // ---- progress: on this device ----
  // { brug: { medals, lost, seconds }, ... } — the best of every battle won.
  const KEY = 'nrts-veldtocht';
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  const write = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* a private window: this battle only */ } };
  const medalsOf = (id, all = read()) => Math.max(0, Math.min(3, all[id]?.medals | 0));
  const at = id => CHAPTERS.findIndex(c => c.id === id);
  // The first battle is open, and every one after a battle that was won.
  const open = (id, all = read()) => { const i = at(id); return i === 0 || i > 0 && medalsOf(CHAPTERS[i - 1].id, all) > 0; };
  const next = (all = read()) => CHAPTERS.find(c => !medalsOf(c.id, all)) || null;
  // Medals for a victory: one for winning, one for sparing one's men, one for being quick
  // (where there is nothing to be quick about, for losing fewer still).
  function weigh(chapter, lost, seconds) {
    const spared = lost <= chapter.lost, third = chapter.swift ? seconds <= chapter.swift : lost <= chapter.lost * .6;
    return 1 + spared + third;
  }
  const third = c => c.swift ? `Win binnen ${Math.round(c.swift / 60)} minuten` : `Verlies hoogstens ${Math.round(c.lost * 60)}% van je mannen`;
  const aims = c => [c.task, `Verlies hoogstens ${Math.round(c.lost * 100)}% van je mannen`, third(c)];
  function won(id, lost, seconds) {
    const c = CHAPTERS[at(id)], all = read(), medals = weigh(c, lost, seconds), was = all[id];
    if (!was || medals > was.medals || medals === was.medals && lost < was.lost) { all[id] = { medals, lost: Math.round(lost * 1000) / 1000, seconds: Math.round(seconds) }; write(all); }
    return medals;
  }
  // What the army brings along from the battles before this one: a victory to its name for every
  // medal (regiment-experience), and the Guard after a battle with all three.
  function carried(id, all = read()) {
    const before = CHAPTERS.slice(0, Math.max(0, at(id)));
    return { victories: before.reduce((n, c) => n + medalsOf(c.id, all), 0), guard: before.length > 0 && medalsOf(before[before.length - 1].id, all) === 3 };
  }
  function address(id, from = root.location.href) {
    const c = CHAPTERS[at(id)], here = new URL(from), url = new URL('play.html', here);
    for (const k of ['land', 'tegen', 'vijand', 'gpu', 'hd', 'licht', 'test']) if (here.searchParams.has(k)) url.searchParams.set(k, here.searchParams.get(k));
    url.searchParams.set('view', 'iso'); url.searchParams.set('mode', 'singleplayer'); url.searchParams.set('slag', id);
    if (c.scenario) url.searchParams.set('scenario', c.scenario); else if (c.field.map !== 'rivierdal') url.searchParams.set('kaart', c.field.map);
    url.searchParams.set('v', '147'); return url.href;
  }
  root.__CAMPAIGN_CHAPTERS__ = Object.freeze({ CHAPTERS, KEY, read, medalsOf, open, next, weigh, aims, won, carried, address,
    get: id => CHAPTERS[at(id)] || null, after: id => CHAPTERS[at(id) + 1] || null, forget: () => { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } },
    total: (all = read()) => CHAPTERS.reduce((n, c) => n + medalsOf(c.id, all), 0) });
})(window);
