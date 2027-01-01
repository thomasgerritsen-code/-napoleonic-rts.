'use strict';
// ---------- Nations v1 ----------
// The simulation knows two sides, 'france' and 'britain'. Which country stands on a side is told
// here, and only the picture and the words follow it: uniforms, buildings, colours, names. The
// address says it (?land=pruisen&tegen=rusland, from the start menu); without that it is France
// against Great Britain, as ever.
// In an online battle the guest sees himself as 'france' too; his things carry `nativeSide`.
(function installNations(root) {
  if (root.__NATIONS_V1__) return;
  const N = (id, prefix, name, flag, adj, people, voice, charge, fire) => Object.freeze({ id, prefix, name, flag, adj, people, voice, charge, fire });
  const ALL = Object.freeze({
    frankrijk: N('frankrijk', 'fr', 'Frankrijk', '🇫🇷', ['Frans', 'Franse'], 'Fransen', 'fr-FR', 'En avant! À la baïonnette!', 'Joue! Feu!'),
    brittannie: N('brittannie', 'br', 'Groot-Brittannië', '🇬🇧', ['Brits', 'Britse'], 'Britten', 'en-GB', 'Charge!', 'Present! Fire!'),
    pruisen: N('pruisen', 'pr', 'Pruisen', '🦅', ['Pruisisch', 'Pruisische'], 'Pruisen', 'de-DE', 'Vorwärts! Fällt das Bajonett!', 'Legt an! Feuer!'),
    oostenrijk: N('oostenrijk', 'at', 'Oostenrijk', '🇦🇹', ['Oostenrijks', 'Oostenrijkse'], 'Oostenrijkers', 'de-AT', 'Vorwärts! Mit dem Bajonett!', 'Schlagt an! Feuer!'),
    rusland: N('rusland', 'ru', 'Rusland', '🇷🇺', ['Russisch', 'Russische'], 'Russen', 'ru-RU', 'В штыки! Ура!', 'Целься! Пли!'),
    ottomanen: N('ottomanen', 'ot', 'Ottomaanse Rijk', '🇹🇷', ['Ottomaans', 'Ottomaanse'], 'Ottomanen', 'tr-TR', 'Hücum!', 'Nişan al! Ateş!')
  });
  const query = new URLSearchParams(root.location?.search || ''), own = ALL[query.get('land')] || ALL.frankrijk;
  const asked = ALL[query.get('tegen')], foe = asked && asked !== own ? asked : own === ALL.brittannie ? ALL.frankrijk : ALL.brittannie;
  const sides = Object.freeze({ france: own, britain: foe }), usual = own === ALL.frankrijk && foe === ALL.brittannie;
  // Of a side ('france'), or of anything that has one.
  const of = o => sides[typeof o === 'string' ? o : o?.nativeSide || o?.side] || foe;
  const prefix = o => of(o).prefix;
  // The French or British picture for what was never drawn for the other countries (carts, ships):
  // each country its own if it has one, and never the same for both sides.
  const old = p => p === 'fr' || p === 'br';
  const near = o => { const p = prefix(o); if (old(p)) return p; const other = (of(o) === own ? foe : own).prefix; return other === 'fr' ? 'br' : other === 'br' ? 'fr' : of(o) === own ? 'fr' : 'br'; };

  // ---- sheets of soldiers ----
  // The four countries that came later have a line, an elite (4), a light (5), a guard (6) and a pioneer's (7) uniform, and their own
  // officer, drummer, light horse, cuirassiers (ck), lancers (cl), gun and gunners. The rest of the troop types wear the nearest of these.
  const NEAREST = { 2: '', 3: '', 8: '5', c2: 'c', cg: 'c', co: 'c', g12: 'g', gh: 'g', gl: 'g' };
  const look = (p, s = '') => old(p) ? p + s : s === 'w' && p !== 'ot' ? (p === 'at' ? 'brw' : 'frw') : p + (NEAREST[s] ?? s);

  // ---- buildings ----
  const SIDED = new Set(['barracks', 'tower', 'hospital', 'townhall', 'foundry', 'mine', 'woodyard', 'store', 'camp', 'sawmill']), HOMES = new Set(['cottage', 'farmhouse', 'church', 'barn']);
  const building = (base, o) => { const p = prefix(o); return SIDED.has(base) || HOMES.has(base) && p !== 'fr' ? base + '_' + p : base; };
  // The pictures that this battle needs from iso/nations.
  const wantsProp = kind => { const at = kind.lastIndexOf('_'), p = kind.slice(at + 1); return own.prefix === p || foe.prefix === p; };

  // ---- the flag, flat, on a canvas ----
  const flag = (g, o, x, y, w, h) => paint(g, of(o).id, x, y, w, h);
  function paint(g, land, x, y, w, h) {
    const p = ALL[land].prefix, box = (c, u0, v0, u1, v1) => { g.fillStyle = c; g.fillRect(x + u0 * w, y + v0 * h, (u1 - u0) * w, (v1 - v0) * h); };
    const lines = (c, t, pts) => { g.strokeStyle = c; g.lineWidth = t * h; g.beginPath(); for (const [a, b, e, f] of pts) { g.moveTo(x + a * w, y + b * h); g.lineTo(x + e * w, y + f * h); } g.stroke(); };
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    if (p === 'fr') ['#26376e', '#efeade', '#a82c2d'].forEach((c, i) => box(c, i / 3, 0, (i + 1) / 3 + .01, 1));
    else if (p === 'br') {
      box('#25356a', 0, 0, 1, 1); const saltire = [[0, 0, 1, 1], [1, 0, 0, 1]], cross = [[.5, 0, .5, 1], [0, .5, 1, .5]];
      lines('#ece6d8', .2, saltire); lines('#ab2b2d', .07, saltire); lines('#ece6d8', .32, cross); lines('#ab2b2d', .19, cross);
    } else if (p === 'ru') ['#efeee8', '#2a4a8c', '#b3262b'].forEach((c, i) => box(c, 0, i / 3, 1, (i + 1) / 3 + .01));
    else if (p === 'ot') {
      box('#b3262b', 0, 0, 1, 1); const X = x + w * .42, Y = y + h * .5;
      g.fillStyle = '#f4f1e8'; g.beginPath(); g.arc(X, Y, h * .29, 0, 7); g.fill(); g.fillStyle = '#b3262b'; g.beginPath(); g.arc(X + h * .1, Y, h * .235, 0, 7); g.fill();
      g.fillStyle = '#f4f1e8'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + Math.PI, r = h * (i % 2 ? .045 : .115); g.lineTo(X + h * .34 + Math.cos(a) * r, Y + Math.sin(a) * r); } g.fill();
    } else {      // the black eagle: on white between two black bands, or on yellow
      if (p === 'pr') { box('#efece2', 0, 0, 1, 1); box('#1a1a1c', 0, 0, 1, .13); box('#1a1a1c', 0, .87, 1, 1); } else box('#e2b02e', 0, 0, 1, 1);
      const E = pts => { for (const s of [-1, 1]) { g.beginPath(); for (const [a, b] of pts) g.lineTo(x + w * .5 + s * a * h, y + b * h); g.fill(); } };
      g.fillStyle = '#1a1a1c'; E([[0, .3], [.07, .36], [.07, .62], [0, .72]]); E([[.05, .4], [.18, .26], [.36, .24], [.33, .4], [.3, .54], [.22, .5], [.18, .58], [.05, .54]]); E([[0, .62], [.12, .76], [0, .74]]);
      if (p === 'at') E([[.02, .32], [.05, .22], [.13, .22], [.09, .28], [.07, .38]]); else E([[0, .33], [0, .2], [.05, .22], [.05, .34]]);
    }
    g.restore();
  }

  // What a country calls its own kinds of troops; where it says nothing the usual name stands.
  const TROOPS = {
    frankrijk: { rifle: ['Tirailleur', 'Tirailleurs'], greys: ['Dragonder', 'Dragonders'] },
    brittannie: { guard: ['Foot Guard', 'Foot Guards'], sapper: ['Royal Engineer', 'Royal Engineers'], cuirassier: ['Life Guard', 'Life Guards'], lancer: ['Dragoon', 'Dragoons'] },
    pruisen: { voltigeur: ['Fuselier', 'Fuseliers'], guard: ['Gardist te voet', 'Garde te voet'], sapper: ['Pionier', 'Pioniers'], rifle: ['Jager', 'Jagers'], lancer: ['Ulaan', 'Ulanen'], greys: ['Dragonder', 'Dragonders'] },
    oostenrijk: { voltigeur: ['Grenzer', 'Grenzers'], guard: ['Hongaarse Grenadier', 'Hongaarse Grenadiers'], sapper: ['Pionier', 'Pioniers'], rifle: ['Tiroler Jager', 'Tiroler Jagers'], lancer: ['Ulaan', 'Ulanen'], greys: ['Chevauleger', 'Chevaulegers'] },
    rusland: { voltigeur: ['Jager', 'Jagers'], guard: ['Lijfgardist', 'Lijfgarde'], sapper: ['Pionier', 'Pioniers'], rifle: ['Finse Jager', 'Finse Jagers'], lancer: ['Kozak', 'Kozakken'], greys: ['Dragonder', 'Dragonders'] },
    ottomanen: { grenadier: ['Janitsaar', 'Janitsaren'], voltigeur: ['Arnaut', 'Arnauten'], guard: ['Nizam-soldaat', 'Nizam-ı Cedid'], sapper: ['Lağımcı', 'Lağımcı’s'], rifle: ['Segban', 'Segbans'], cuirassier: ['Sipahi', 'Sipahi’s'], lancer: ['Deli', 'Deli’s'], hussar: ['Akıncı', 'Akıncı’s'], greys: ['Mammeluk', 'Mammelukken'] }
  };
  const troop = (kind, o, names) => TROOPS[of(o).id][kind] || (of(o) === ALL.brittannie ? names?.britain : null) || null;

  // ---- words ----
  // The game tells of 'de Britten' and 'je Franse linie'. With other countries in the field every
  // text on the page is put into their names as it appears; what the game itself keeps stays as it was.
  const WORD = /(🇫🇷|🇬🇧)|\b(Groot-Brittannië|Brittannië|Frankrijk|Britten|Britse|Brits|Fransen|Franse|Frans)(?![\wë])/g;
  const RAW = { '🇫🇷': s => s.france.flag, '🇬🇧': s => s.britain.flag, 'Groot-Brittannië': s => s.britain.name, 'Brittannië': s => s.britain.name, Frankrijk: s => s.france.name, Britten: s => s.britain.people,
    Britse: s => s.britain.adj[1], Brits: s => s.britain.adj[0], Fransen: s => s.france.people, Franse: s => s.france.adj[1], Frans: s => s.france.adj[0] };
  const text = t => usual || typeof t !== 'string' ? t : t.replace(WORD, w => RAW[w](sides));
  const stats = { texts: 0 };
  function watchWords(doc) {
    if (doc.body.hasAttribute('data-names')) return;      // the menu names every country itself
    const ATTR = ['title', 'aria-label', 'placeholder'];
    const words = node => { const t = node.nodeValue, to = text(t); if (to !== t && !node.parentElement?.closest('script,style,[data-names]')) { node.nodeValue = to; stats.texts++; } };
    const attrs = e => { for (const a of ATTR) { const t = e.getAttribute(a); if (t) { const to = text(t); if (to !== t) e.setAttribute(a, to); } } };
    const all = n => {
      if (n.nodeType === 3) return words(n); if (n.nodeType !== 1) return;
      attrs(n); for (const e of n.querySelectorAll('[title],[aria-label],[placeholder]')) attrs(e);
      const w = doc.createTreeWalker(n, 4); while (w.nextNode()) words(w.currentNode);
    };
    const look = new MutationObserver(list => {
      for (const m of list) if (m.type === 'childList') m.addedNodes.forEach(all); else if (m.type === 'characterData') words(m.target); else attrs(m.target);
      look.takeRecords();      // its own changes: read again they would turn once more
    });
    all(doc.body); look.observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
  }
  if (!usual && root.document && !root.__NRTS_SERVER__) { if (document.body && document.readyState !== 'loading') watchWords(document); else document.addEventListener('DOMContentLoaded', () => watchWords(document), { once: true }); }

  root.__NATIONS_V1__ = Object.freeze({ ALL, sides, usual, of, prefix, near, look, building, wantsProp, flag, paint, troop, text, stats: () => ({ ...stats }),
    // The part of an address that names the countries.
    write(url, land, tegen) { for (const [k, v, plain] of [['land', land, 'frankrijk'], ['tegen', tegen, 'brittannie']]) if (ALL[v] && v !== plain) url.searchParams.set(k, v); else url.searchParams.delete(k); return url; } });
})(typeof window !== 'undefined' ? window : globalThis);
