'use strict';
// ---------- Leer spelen (play.html?leer=1) ----------
// The first battle of a new player: one thing at a time, each learned by doing it. The land is
// the ordinary one, but the enemy keeps still, nobody wins or loses, and the regiment and the
// foe the lesson needs appear when their turn has come. A paper card says what to do in the
// words of the device; what has to be pressed glows, a place to go to has a pennant.
(function installTutorialV1(root) {
  if (!new URLSearchParams(location.search).has('leer') || root.__TUTORIAL_V1__) return;
  if (document.readyState !== 'complete') { addEventListener('load', () => setTimeout(() => installTutorialV1(root), 60), { once: true }); return; }
  const phone = document.body.classList.contains('phone-ui'), say = (tap, click) => phone ? tap : click;
  try { localStorage.setItem('nrts-geleerd', '1'); } catch { /* a private window */ }

  // The enemy waits: no orders, no work, no end.
  checkVictory = function lessonNoVictory() {};
  aiMilitaryOrder = function lessonNoOrders() {}; aiCommanderMilitaryOrderV1 = aiMilitaryOrder; aiOrderReg = function lessonNoOrder() {};
  v05PeaceMode = true;
  Object.assign(economies.france, { food: 1500, wood: 1500 });

  const home = () => buildings.find(b => !b.dead && b.side === 'france' && b.type === 'towncenter');
  const mid = reg => centroid(regimentMembers(reg).filter(u => !u.dead));
  const look = (x, y) => { camera.x = x; camera.y = y; clampCamera(); };
  let mine = null, foe = null, flag = null, start = null;
  // Open ground near the village for the lesson: a straight lane of 620 m without water, wood or
  // house. The regiment starts at one end; the pennant and later the foe stand further along.
  const LANE = 620, MARCH = 230, GAP = 320;
  function lane() {
    const h = home(), open = (x, y) => x > 200 && y > 200 && x < WORLD.width - 200 && y < WORLD.height - 200 && validBuildingSpot('house', x, y) && !TERRAIN_WOODS.some(w => x > w.x - 30 && x < w.x + w.w + 30 && y > w.y - 30 && y < w.y + w.h + 30);
    let best = null;
    for (let x = h.x - 1400; x <= h.x + 1400; x += 100) for (let y = h.y - 1400; y <= h.y + 1400; y += 100) {
      const far = Math.hypot(x - h.x, y - h.y); if (far < 330 || far > 1400) continue;
      for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const dx = Math.cos(a), dy = Math.sin(a); let free = 0;
        for (let k = 0; k <= LANE; k += 62) for (const q of [-70, 0, 70]) if (open(x + dx * k - dy * q, y + dy * k + dx * q)) free += q ? 1 : 3;
        // Not against the edge of the map: there the camera stops, and the card would lie over it.
        const score = free * 100 - far * .2 - Math.max(0, 760 - Math.min(x, x + dx * LANE)) * 6; if (!best || score > best.score) best = { x, y, dx, dy, a, score };
      }
    }
    return best;
  }
  const ground = lane();
  const along = k => ({ x: ground.x + ground.dx * k, y: ground.y + ground.dy * k });
  function company(side, at, men, a) {
    const c = Math.cos(a), n = Math.sin(a), us = [], put = (type, back, over) => us.push(createUnit(side, type, at.x - c * back - n * over, at.y - n * back + c * over));
    for (let i = 0; i < men; i++) put('infantry', (i / (men / 2) | 0) * 16, (i % (men / 2) - men / 4) * 13);
    put('officer', 34, 0); put('drummer', 34, 16);
    const reg = createRegiment(side, us); if (reg) { reg.facing = a; for (const u of us) u.facing = a; }
    return reg;
  }
  // The lesson's ground lies in sight, whoever stands there.
  let watch = null;
  const baseSources = frenchVisionSources, baseRadius = visionRadius;
  frenchVisionSources = function lessonSources() { const list = baseSources.apply(this, arguments); if (watch) list.unshift(watch); return list; };
  visionRadius = function lessonRadius(e) { return e === watch && e ? 560 : baseRadius.apply(this, arguments); };
  // Shows a place where the card and the bar leave it free.
  function aim(p, zoom) {
    if (zoom) camera.zoom = zoom; look(p.x, p.y); if (!phone) return;
    const flat = innerWidth > innerHeight, w = screenToWorld(innerWidth * (flat ? .28 : .5), innerHeight * (flat ? .56 : .5)), m = screenToWorld(innerWidth / 2, innerHeight / 2); look(p.x + w.x - m.x, p.y + w.y - m.y);
  }
  // A free place for a house beside the village.
  function plot() {
    // South of the road the land lies open; behind the village stand trees.
    const h = home(), round = [3, 2, 4, 5, 1, 6, 7, 8, 0, -1, -2, -3, -4, -5, -6, -7];
    for (const part of [round.slice(0, 8), round]) for (let r = 300; r < 900; r += 40) for (const a of part) { const x = h.x + Math.cos(a / 8 * Math.PI) * r, y = h.y + Math.sin(a / 8 * Math.PI) * r; if (x > 480 && y > 150 && validBuildingSpot('house', x, y)) return { x, y }; }
    return h;
  }
  const STEPS = [
    { title: 'Kijk rond', text: say('Veeg met één vinger over het land om de kaart te verschuiven.', 'Verschuif de kaart met de pijltjestoetsen of met W, A, S en D.'),
      begin() { start = { x: camera.x, y: camera.y }; }, done: () => Math.hypot(camera.x - start.x, camera.y - start.y) > 260 },
    { title: 'Dichterbij en verder weg', text: say('Zet twee vingers op het scherm en beweeg ze uit elkaar of naar elkaar toe.', 'Draai aan het muiswiel om in en uit te zoomen.'),
      begin() { start = { zoom: camera.zoom }; }, done: () => Math.abs(Math.log(camera.zoom / start.zoom)) > .12 },
    { title: 'Boeren aan het werk', text: say('Je boeren doen nog niets. Tik onderaan op Boeren en dan op Aan het werk. Ze halen dan voedsel en hout.', 'Je boeren doen nog niets. Klik op de knop met boeren zonder werk en zet ze aan het werk. Ze halen dan voedsel en hout.'),
      begin() { const h = home(); look(h.x, h.y); }, glow: () => phone ? ['[data-phone-page="work"]', '[data-go="boeren"]'] : ['#householdPanel [data-do="employ"]', '#idleWorkers'],
      done: () => !root.__HOUSEHOLD_V1__ || !root.__HOUSEHOLD_V1__.idle().length },
    { title: 'Bouw een woning', text: say('In een woning passen meer mensen. Tik op Bouwen, kies Woning en tik bij het vaantje op de grond. Is het huis groen? Tik dan op Bouw hier.', 'In een woning passen meer mensen. Klik een boer aan, kies Woning en klik bij het vaantje op de grond. Groen betekent: hier kan het.'),
      begin() { start = { houses: count() }; document.querySelector('#householdPanel:not([hidden]) [data-do="close"]')?.click(); flag = plot(); aim(flag, phone ? .7 : .8); }, tick() { if (buildMode && !start.shown) { start.shown = true; aim(flag); } }, point: () => buildMode && flag, glow: () => buildMode ? [] : ['[data-action="build-house"]', '[data-go="bouwen"]'], done: () => count() > start.houses },
    { title: 'Kies je regiment', text: say('Daar staat je eerste regiment. Tik op de soldaten om het te kiezen.', 'Daar staat je eerste regiment. Klik op een soldaat: het hele regiment is dan gekozen.'),
      begin() { buildMode = null; buildHintEl.classList.add('hidden'); clearChoice(); watch = { kind: 'lesson', side: 'france', ...along(LANE / 2) }; root.__VISION_EPOCH__ = (root.__VISION_EPOCH__ || 0) + 1; mine = company('france', along(0), 24, ground.a); aim(along(MARCH / 2), .8); },
      point: () => mid(mine), glow: () => ['[data-go="leger"]'], done: () => selectedRegiments().includes(mine) },
    { title: 'Mars!', text: say('Sleep van je soldaten naar het vaantje. Tikken op de plek mag ook.', 'Klik met de rechtermuisknop bij het vaantje. Je soldaten marcheren erheen.'),
      begin() { flag = along(MARCH); keep(); aim(along(MARCH / 2)); }, point: () => flag, done: () => { const c = mid(mine); return Math.hypot(c.x - flag.x, c.y - flag.y) < 90; } },
    { title: 'Een andere opstelling', text: say('In een carré houden soldaten ruiters tegen. Tik op Opstelling en dan op Carré.', 'In een carré houden soldaten ruiters tegen. Klik op Carré, of druk op 3.'),
      begin() { flag = null; keep(); }, glow: () => ['[data-formation="square"]', '[data-phone-page="formatie"]'], done: () => mine.formation === 'square' },
    { title: 'Terug in linie', text: say('In linie schieten de meeste geweren tegelijk. Kies weer Linie.', 'In linie schieten de meeste geweren tegelijk. Klik op Linie, of druk op 1.'),
      begin: keep, glow: () => ['[data-formation="line"]', '[data-phone-page="formatie"]'], done: () => mine.formation === 'line' },
    { title: 'Val aan', text: say('Een kleine vijandelijke troep! Tik op de vijand, of sleep je soldaten erheen. Ze schieten vanzelf als ze dichtbij genoeg zijn.', 'Een kleine vijandelijke troep! Klik met de rechtermuisknop op de vijand. Je soldaten schieten vanzelf als ze dichtbij genoeg zijn.'),
      begin() {
foe = company('britain', along(MARCH + GAP), 12, ground.a + Math.PI);
        for (const u of regimentMembers(foe)) { u.hp = Math.max(1, u.hp * .5); u.damage = (u.damage || 0) * .3; } aim(along(MARCH + GAP / 2), .8); keep();
      }, point: () => mid(foe), done: () => {
        // Beaten: few men left, or driven from their place.
        const left = regimentMembers(foe).filter(u => !u.dead && !u.routing), p = along(MARCH + GAP); if (left.length < 8) return true;
        const c = centroid(left); return Math.hypot(c.x - p.x, c.y - p.y) > 140; } },
    { title: 'Je kunt spelen!', text: 'Laat boeren werken, bouw een kazerne, leid een regiment op en versla de vijand. Je wint als al zijn gebouwen en soldaten weg zijn.\n\n• Wie stilstaat, staat schrap: hij verliest minder en laadt sneller.\n• Val een linie van opzij aan, dat werkt het best. Ruiters nooit op een carré.\n• Een molen maakt brood, een zagerij planken en een smederij staal. Daarmee leid je betere soldaten op.', begin() {}, done: () => false, last: true }
  ];
  const count = () => buildings.filter(b => !b.dead && b.side === 'france' && b.type === 'house').length;
  function clearChoice() { selectedUnits.clear(); selectedBuilding = null; actionSignature = ''; updateHud(true); }
  function keep() { if (selectedRegiments().includes(mine)) return; selectedUnits.clear(); selectedBuilding = null; for (const u of regimentMembers(mine)) if (!u.dead) selectedUnits.add(u); actionSignature = ''; updateHud(true); }

  // ---- the card, the glow and the pennant ----
  const style = document.createElement('style');
  style.textContent = `#lesson{position:fixed;z-index:40;box-sizing:border-box;left:50%;transform:translateX(-50%);top:calc(max(4px,env(safe-area-inset-top)) + 62px);width:min(430px,calc(100vw - 20px));padding:11px 14px 10px;color:#3a2c18;background:linear-gradient(#f3e8c9,#e4d3a8);border:1px solid #7d5f2c;box-shadow:0 0 0 3px #eadbb5,0 0 0 4px #7d5f2c,0 6px 20px rgba(0,0,0,.45);font:1rem/1.35 "Palatino Linotype",Palatino,Georgia,serif}
    #lesson h2{margin:0 0 3px;font-size:1.12rem;line-height:1.2;color:#5a1f18}#lesson p{margin:0;white-space:pre-line}#lesson .lesson-foot{display:flex;align-items:center;gap:8px;margin-top:8px}#lesson .lesson-count{margin-right:auto;font-size:.86rem;color:#6d5532}
    #lesson button{min-height:44px;padding:0 14px;border:1px solid #8d6c33;border-radius:6px;background:transparent;color:#4b3719;font:600 .92rem/1 Georgia,serif;cursor:pointer}#lesson button.go{background:linear-gradient(180deg,#a5473a,#7a2a1f);color:#fff;border-color:#5b1d15}
    #lesson.well{background:linear-gradient(#e6ecc6,#cfdba4)}#lesson.well h2{color:#37561f}
    @media (max-height:520px){#lesson{left:max(8px,env(safe-area-inset-left));transform:none;width:min(330px,46vw);padding:8px 12px;font-size:.92rem;line-height:1.28}#lesson h2{font-size:1rem}#lesson .lesson-foot{margin-top:4px}}
    .lesson-glow{animation:lesson-glow 1.1s ease-in-out infinite alternate!important;position:relative;z-index:1}@keyframes lesson-glow{from{box-shadow:0 0 0 2px #ffd65a,0 0 4px 1px #ffd65a}to{box-shadow:0 0 0 4px #ffd65a,0 0 18px 6px #ffd65a}}
    #lesson-mark{position:fixed;left:0;top:0;z-index:4;pointer-events:none;width:44px;height:70px;margin:-66px 0 0 -10px;will-change:transform}#lesson-mark svg{animation:lesson-bob .8s ease-in-out infinite alternate}@keyframes lesson-bob{from{transform:translateY(0)}to{transform:translateY(-6px)}}
    body.lesson .hud.help,body.lesson .hud.objective,body.lesson #buildHint{display:none!important}@media (prefers-reduced-motion:reduce){.lesson-glow,#lesson-mark svg{animation:none!important}}`;
  document.head.append(style); document.body.classList.add('lesson');
  const card = document.createElement('section'); card.id = 'lesson'; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
  card.innerHTML = '<h2></h2><p></p><div class="lesson-foot"><span class="lesson-count"></span><button type="button" data-do="skip"></button><button type="button" class="go" data-do="play" hidden>Begin een rustige veldslag</button></div>';
  const mark = document.createElement('div'); mark.id = 'lesson-mark'; mark.hidden = true;
  mark.innerHTML = '<svg viewBox="0 0 44 70" width="44" height="70"><ellipse cx="10" cy="66" rx="9" ry="3.5" fill="rgba(0,0,0,.35)"/><path d="M10 66V6" stroke="#4a3216" stroke-width="3.4" stroke-linecap="round"/><path d="M11 7q9-4 16 0t15 1l-7 8 7 9q-8 2-15-1t-16 0z" fill="#ffd65a" stroke="#6b4a12" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  document.body.append(mark, card);
  const [title, text, foot, skip, play] = ['h2', 'p', '.lesson-count', '[data-do="skip"]', '[data-do="play"]'].map(q => card.querySelector(q));
  let at = -1, waiting = 0, over = false;
  function show(i) {
    at = i; const s = STEPS[i]; card.classList.remove('well'); title.textContent = s.title; text.textContent = s.text;
    foot.textContent = s.last ? '' : `${i + 1} van ${STEPS.length - 1}`; skip.textContent = s.last ? 'Hier blijven oefenen' : 'Overslaan'; play.hidden = !s.last; s.begin();
  }
  // Skipping a step still leaves what the next one needs.
  let praise = 0;
  skip.addEventListener('click', () => { clearTimeout(praise); waiting = 0; if (STEPS[at].last) return end(); show(at + 1); });
  play.addEventListener('click', () => { const u = new URL(location.href); u.searchParams.delete('leer'); u.searchParams.set('vijand', 'rustig'); location.href = u.href; });
  function end() { over = true; card.remove(); mark.remove(); glow([]); document.body.classList.remove('lesson'); }
  function glow(list) {
    const el = list.map(q => document.querySelector(q)).find(e => e?.checkVisibility?.({ visibilityProperty: true }) && e.getBoundingClientRect().width);
    for (const e of document.querySelectorAll('.lesson-glow')) if (e !== el) e.classList.remove('lesson-glow');
    el?.classList.add('lesson-glow');
  }
  function check() {
    if (over) return; const s = STEPS[at];
    economies.britain.food = economies.britain.wood = 0; if ('iron' in economies.britain) economies.britain.iron = 0;
    if (waiting) { glow([]); return; }
    s.tick?.(); glow(s.glow?.() || []);
    if (s.done()) { waiting = 1; card.classList.add('well'); title.textContent = 'Goed zo!'; text.textContent = ''; praise = setTimeout(() => { waiting = 0; if (!over) show(at + 1); }, 1100); }
  }
  setInterval(check, 200);
  (function follow() {
    if (over) return; const p = !waiting && STEPS[at]?.point?.(); mark.hidden = !p || !Number.isFinite(p.x);
    if (!mark.hidden) { const s = worldToScreen(p.x, p.y); mark.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`; }
    requestAnimationFrame(follow);
  })();
  root.__TUTORIAL_V1__ = Object.freeze({ version: '1.0', state: () => ({ step: at, steps: STEPS.length, title: STEPS[at].title, waiting: !!waiting, over, flag, mine: mine?.id, foe: foe?.id }) });
  show(0);
})(window);
