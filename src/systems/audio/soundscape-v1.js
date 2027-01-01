'use strict';
// ---------- Soundscape v1 ----------
// What one hears over the field: shots, guns, steel, drums, hooves and shouting where they happen, and the
// land itself (wind, rain, water, birds, crickets, fire, work, the church bell). Listens only: it reads the
// battle and changes nothing. Everything sounds from its own place: left or right, and further off softer and
// duller. Silent until the player allows it (topdown-sound-v265 holds the button). Sounds: sound-bank-v1.
(function installSoundscapeV1(root) {
  const AC = root.AudioContext || root.webkitAudioContext, cfg = root.NRTS_CONFIG.sound, BANK = 'src/systems/audio/sound-bank-v1.js?build=geluid1';
  const buffers = new Map(), stats = { played: {}, dropped: 0, ready: 0, voices: 0, peak: 0 }, loops = new Map(), last = new Map(), clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  let ctx = null, on = false, bus = null, voices = 0, asked = false, viewed = false; const taste = { all: 1, battle: 1, land: 1 };
  const small = root.matchMedia?.('(pointer: coarse)').matches ? cfg.landPhone : 1;     // a phone's own loudspeaker loses the wind and the river
  const FIRST = ['musket', 'cannon', 'tick', 'order', 'steps', 'drum', 'roll', 'gallop', 'steel', 'shout', 'charge', 'wind', 'bird'];
  const REST = ['thud', 'crash', 'axe', 'hammer', 'pick', 'hoe', 'built', 'rain', 'river', 'fire', 'crickets', 'owl', 'crow', 'bell', 'victory', 'defeat', 'sea'];

  // ---- the instrument ----
  function init() {
    if (ctx || !AC) return !!ctx;
    ctx = new AC(); const press = ctx.createDynamicsCompressor(); press.threshold.value = -16; press.knee.value = 12; press.ratio.value = 5; press.attack.value = .004; press.release.value = .22; press.connect(ctx.destination);
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }; const master = gain(0, press);
    bus = { master, battle: gain(cfg.battle * taste.battle, master), land: gain(cfg.land * small * taste.land, master), ui: gain(cfg.ui, master) };
    return true;
  }
  function keep(m) { const b = ctx.createBuffer(1, m.data.length, m.rate); b.getChannelData(0).set(m.data); if (!buffers.has(m.name)) buffers.set(m.name, []); buffers.get(m.name)[m.v] = b; stats.ready++; }
  function fetchBank() {
    if (asked) return; asked = true; const names = [...FIRST, ...REST];
    // No worker to be had: then here, one sound at a time between the frames.
    const here = () => { const s = document.createElement('script'); s.src = BANK; s.onload = () => { const B = root.__SOUND_BANK_V1__, list = names.flatMap(name => Array.from({ length: B.count(name) }, (_, v) => [name, v])), one = () => { const q = list.shift(); if (!q) return; keep({ name: q[0], v: q[1], ...B.make(...q) }); setTimeout(one, 40); }; one(); }; document.head.appendChild(s); };
    try { const w = new Worker(BANK); let got = 0; w.onmessage = e => { got++; keep(e.data); if (e.data.name === 'sea') w.terminate(); }; w.onerror = () => { w.terminate(); if (!got) here(); }; w.postMessage(names); } catch (_) { here(); }
  }
  // Where a place on the map lies for the ear: pan, loudness, and how much of the brightness is left.
  function place(x, y) {
    const z = camera.zoom || 1, dx = (x - camera.x) * z / (innerWidth / 2), dy = (y - camera.y) * z * .5 / (innerHeight / 2), off = Math.max(0, Math.hypot(dx, dy) - .7), near = clamp(.3 + .75 * z, .4, 1.15);
    return { pan: clamp(dx * .7, -.85, .85), gain: near / (1 + off * off * 1.6), cut: clamp(15000 * (.25 + .75 * Math.min(1, z)) / (1 + off * 2.2), 700, 15000), off };
  }
  function play(name, { x, y, gain = 1, rate = 1, to = 'battle', delay = 0, gap = 0, v, keepOut = .03 } = {}) {
    if (!on || !ctx || ctx.state !== 'running') return false;
    const list = buffers.get(name); if (!list?.length) return false;
    const now = ctx.currentTime; if (gap && now - (last.get(name) ?? -9) < gap) return false;
    const at = x === undefined ? null : place(x, y), loud = gain * (at ? at.gain : 1); if (loud < keepOut) return false;
    // When all speak at once the small things give way: a gun, a shout or a bugle is always heard.
    if (voices >= (root.__LIGHT_MODE__?.on ? cfg.voicesLight : cfg.voices) + (/^(musket|steel|drum|bird|axe|hoe|pick|hammer)$/.test(name) ? 0 : 10) && to !== 'ui') { stats.dropped++; return false; }
    last.set(name, now);
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = list[v ?? Math.floor(Math.random() * list.length)] || list[0]; s.playbackRate.value = rate; g.gain.value = loud; let end = s;
    if (at && at.cut < 12000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = .3; f.frequency.value = at.cut; end.connect(f); end = f; }
    end.connect(g); end = g; if (at && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = at.pan; end.connect(p); end = p; } end.connect(bus[to]);
    voices++; stats.peak = Math.max(stats.peak, voices); s.onended = () => { voices--; end.disconnect(); };
    // Far off one sees the smoke first and hears the shot after it.
    s.start(now + delay + (at ? Math.min(.35, at.off * .12) : 0)); stats.played[name] = (stats.played[name] || 0) + 1; return true;
  }
  // A sound that goes on and on and only grows and fades.
  function loop(name, level, pan = 0, to = 'land', rate = 1) {
    let l = loops.get(name);
    if (!l) { if (level < .01) return; const b = buffers.get(name)?.[0]; if (!b) return; const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner?.(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); if (p) { g.connect(p); p.connect(bus[to]); } else g.connect(bus[to]); s.start(0, Math.random() * b.duration); loops.set(name, l = { s, g, p, level: 0, quiet: 0 }); stats.played[name] = (stats.played[name] || 0) + 1; }
    const t = ctx.currentTime; l.level = level; l.g.gain.setTargetAtTime(level, t, .35); l.p?.pan.setTargetAtTime(pan, t, .3); l.s.playbackRate.setTargetAtTime(rate, t, .3);
    if (level >= .01) l.quiet = 0; else if (++l.quiet > 40) { l.s.stop(); l.s.disconnect(); l.g.disconnect(); l.p?.disconnect(); loops.delete(name); }
  }

  // ---- what the view tells ----
  const steel = u => play('steel', { x: u.x, y: u.y, gain: .38, rate: .9 + Math.random() * .25, gap: .07 });
  // One man or gun that fired or struck. `fromView`: the iso view sees every shot, online too; then the battle's own report (topdown-effects) is not wanted as well.
  // A volley is one frame of the game: a handful of its muskets are heard, run out over a moment as men's fingers do.
  const volley = [];
  function musket(u) {
    if (!ctx) return; const now = ctx.currentTime; while (volley.length && now - volley[0] > .12) volley.shift(); if (volley.length >= cfg.volley) return; volley.push(now);
    play('musket', { x: u.x, y: u.y, gain: .36 + Math.random() * .24, rate: .86 + Math.random() * .3, delay: volley.length > 1 ? Math.random() * .03 * volley.length : 0 });
  }
  function shot(u, kind, fromView) {
    if (fromView) viewed = true; else if (viewed) return;
    if (kind === 'cannon') play('cannon', { x: u.x, y: u.y, gain: .95, rate: .92 + Math.random() * .14, gap: .05 });
    else if (kind === 'steel') steel(u); else musket(u);
  }
  // A worker's tool comes down when its picture does.
  const blows = new Map(), TOOLS = { build: 'hammer', mine: 'pick', work: 'axe', farm: 'hoe' };
  function work(u, job, frame) { const was = blows.get(u.id); if (was === frame) return; blows.set(u.id, frame); if (was === undefined || frame !== cfg.blow[job] || !on || camera.zoom < .45) return; play(TOOLS[job], { x: u.x, y: u.y, gain: .3, rate: .92 + Math.random() * .16, to: 'land', gap: .06 }); }

  // ---- what the ear finds for itself, ten times a second ----
  let at = 0, slow = 0, beat = 0, beatAt = 0, bird = 0, far = 0, hour = null, over = false; const houses = new Map(), ships = new Map(), charging = new Map(); let balls = new Map();
  const seen = u => u.side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance(u);
  // The drummer's march, in eighths: 1 a tap, 2 an accent, 3 a roll, 4 a soft tap.
  const MARCH = [2, 0, 4, 4, 1, 0, 1, 4, 2, 0, 4, 4, 1, 1, 1, 0, 2, 0, 4, 4, 1, 0, 1, 4, 3, 0, 0, 2, 0, 1, 2, 0];
  function drums(now) {
    if (now < beatAt) return; let best = null, loud = .1;
    for (const r of regiments) { if (r.destroyed || !r.marchV063?.v064 || r.movementPhaseV063 === 'bridge-waiting' || groupKindV06(r) !== 'infantry') continue; const d = regimentMembers(r).find(u => u.type === 'drummer' && !u.dead && !u.routing); if (!d || !seen(d)) continue; const g = place(d.x, d.y).gain; if (g > loud) { loud = g; best = d; } }
    if (!best) { beat = 0; beatAt = now + .2; return; }
    beatAt = (beatAt < now - .3 ? now : beatAt) + .26; const k = MARCH[beat++ % MARCH.length]; if (k) play(k === 3 ? 'roll' : 'drum', { x: best.x, y: best.y, gain: .42, v: k === 3 ? 0 : k === 4 ? 2 : k - 1 });
  }
  function bodies(info) {
    const sum = { foot: 0, fx: 0, horse: 0, hx: 0 }; let shouted = null, blown = null;
    for (const u of units) {
      if (u.dead) continue; const charge = u.chargeTimer > 0; if (charge !== charging.has(u.id)) { if (charge) { charging.set(u.id, 1); if (seen(u)) u.type === 'cavalry' ? blown ||= u : shouted ||= u; } else charging.delete(u.id); }
      const m = info?.get(u.id); if (!m?.moving || u.type === 'worker') continue; const X = (u.x - camera.x) * camera.zoom / (innerWidth / 2), Y = (u.y - camera.y) * camera.zoom * .5 / (innerHeight / 2); if (Math.abs(X) > 1.6 || Math.abs(Y) > 1.6 || !seen(u)) continue;
      const w = 1 / (1 + Math.max(0, Math.hypot(X, Y) - .7) * 3); if (u.type === 'cavalry') { if (m.speed > 3) { sum.horse += w; sum.hx += X * w; } } else if (u.type !== 'artillery') { sum.foot += w; sum.fx += X * w; }
    }
    const near = clamp(camera.zoom * .9, .25, 1), side = (x, n) => n ? clamp(x / n * .7, -.8, .8) : 0;
    loop('steps', Math.sqrt(Math.min(1, sum.foot / 90)) * .5 * near, side(sum.fx, sum.foot), 'battle'); loop('gallop', Math.sqrt(Math.min(1, sum.horse / 24)) * .6 * near, side(sum.hx, sum.horse), 'battle');
    if (shouted) play('shout', { x: shouted.x, y: shouted.y, gain: .6, gap: 3.5, rate: .95 + Math.random() * .1 }); if (blown) play('charge', { x: blown.x, y: blown.y, gain: .5, gap: 7 });
  }
  function blowsAndBalls() {
    const alive = new Set();
    for (const b of buildings) {
      alive.add(b.id); const was = houses.get(b.id), known = b.side === 'france' || typeof isVisibleToFrance !== 'function' || isVisibleToFrance(b); if (!was) { houses.set(b.id, { hp: b.hp, done: b.complete !== false, dead: b.dead, x: b.x, y: b.y }); continue; }
      if (!was.dead && known) { if (b.dead) play('crash', { x: b.x, y: b.y, gain: .9, gap: .2 }); else if (was.hp - b.hp > 20) { play('thud', { x: b.x, y: b.y, gain: .7, gap: .08 }); if (was.hp - b.hp > 45) play('crash', { x: b.x, y: b.y, gain: .35, rate: 1.3, gap: .6 }); } }
      if (!was.done && b.complete !== false && b.side === 'france') play('built', { x: b.x, y: b.y, gain: .7, to: 'land', gap: .5 });
      was.hp = b.hp; was.dead = b.dead; was.done = b.complete !== false; was.x = b.x; was.y = b.y; was.known = known;
    }
    for (const [id, was] of houses) if (!alive.has(id)) { if (!was.dead && was.known) play('crash', { x: was.x, y: was.y, gain: .9, gap: .2 }); houses.delete(id); }
    const now = new Map(); for (const p of projectiles) if (p.artillery && !p.dead) now.set(p, [p.x, p.y]); for (const [p, q] of balls) if (!now.has(p)) play('thud', { x: p.target?.x ?? q[0], y: p.target?.y ?? q[1], gain: .6, gap: .07 }); balls = now;
    for (const s of root.__SHIPS_V1__?.ships() || []) { const was = ships.get(s.id); ships.set(s.id, s.reload); if (was !== undefined && s.reload > was + 1 && seen(s)) for (let i = 0; i < 4; i++) play('cannon', { x: s.x, y: s.y, gain: .6, rate: .95 + Math.random() * .15, delay: i * .11 + Math.random() * .05 }); }
  }
  function land(now) {
    const w = root.__WEATHER_V1__?.state(), season = root.__SEASONS_V1__?.state(), snow = season?.snow || 0, day = root.__DAY_NIGHT_V1__?.state(), night = day?.night || 0, rain = snow > .4 ? 0 : w?.rain || 0, z = camera.zoom, close = clamp(z * 1.1, .3, 1);
    loop('wind', .16 + .1 * (1 - Math.min(1, z)) + .14 * rain + .1 * snow + .05 * night); loop('rain', rain * .5);
    // Water: how near the nearest bank is to the middle of the view.
    const ice = (root.__RIVER_ICE_V1__?.cover?.() || 0) > .5, S = root.__SEA_V1__; let river = Infinity, sea = 0, sx = 0;
    for (const [i, j] of [[0, 0], [-.7, 0], [.7, 0], [0, -.7], [0, .7]]) { const x = camera.x + i * innerWidth / 2 / z, y = camera.y + j * innerHeight / z; if (S) { if (S.wet(x, y)) { sea += .2; sx += i * .5; } } else { const d = riverHitV067(x, y)?.distance ?? Infinity; if (d < river) { river = d; sx = clamp((riverCenterXAtYV067(y) - camera.x) * z / (innerWidth / 2), -.7, .7) || 0; } } }
    loop('river', S || ice ? 0 : .34 * close / (1 + (river / 190) ** 2), Number.isFinite(sx) ? sx : 0); loop('sea', S ? .1 + .4 * sea : 0, clamp(sx, -.6, .6));
    let fire = 0, fx = 0; for (const b of root.__ARSON_V1__?.burning() || []) { const p = place(b.x, b.y), g = p.gain * (.4 + b.burning); fire += g; fx += p.pan * g; } loop('fire', Math.min(.75, fire * .5), fire ? fx / fire : 0);
    const mild = ['spring', 'summer'].includes(season?.key), loud = now - far < 6; loop('crickets', mild && night > .6 && rain < .2 && !loud ? .13 * close : 0, .3);
    // Birds sing by daylight and hush when the guns speak; in winter there are only crows, at night an owl.
    if (now > bird && !loud && rain < .3) {
      const pan = Math.random() * 1.6 - .8, o = { x: camera.x + pan * innerWidth / 2 / z, y: camera.y + (Math.random() * 1.6 - .8) * innerHeight / 2 / z, to: 'land', rate: .93 + Math.random() * .14 };
      if (night > .6) play('owl', { ...o, gain: .22 }); else if (snow > .4 || season?.key === 'autumn' && Math.random() < .5) play('crow', { ...o, gain: .2 });
      else { const song = [0, 1, 3, 4, 5, ...(season?.key === 'spring' ? [2, 0] : [])], v = song[Math.floor(Math.random() * song.length)]; for (let i = 0, n = v === 2 ? 3 : 1 + Math.floor(Math.random() * 2); i < n; i++) play('bird', { ...o, v, gain: .12 + Math.random() * .1, delay: i * (v === 2 ? 1.15 : 2.1) }); }
      bird = now + (night > .6 ? 14 : snow > .4 ? 11 : day?.phase === 'morning' ? 2.2 : 4) * (.5 + Math.random());
    }
    // The church strikes the hour at six, noon and six.
    const h = Math.floor(day?.hour ?? -1); if (hour !== null && h !== hour && [6, 12, 18].includes(h)) { const c = buildings.find(b => b.type === 'church' && !b.dead && b.complete !== false && b.side === 'france'); if (c) for (let i = 0; i < 4; i++) play('bell', { x: c.x, y: c.y, gain: .5, to: 'land', delay: i * 1.5, keepOut: .01 }); } hour = h;
  }
  let gameBefore = null;
  function tick(now, info) {
    if (!on || !ctx || ctx.state !== 'running') return; drums(now); if (now - at < .1 && now >= at) return; at = now;
    if (elapsed < (gameBefore ?? 0) - 1) { houses.clear(); ships.clear(); balls = new Map(); charging.clear(); blows.clear(); over = false; } gameBefore = elapsed;
    if (projectiles.length) far = now;
    bodies(info); blowsAndBalls(); if (now - slow > .5 || now < slow) { slow = now; land(now); if (blows.size > 400) blows.clear(); }
    if (gameOver && !over) { const won = /OVERWINNING|VEROVERD|HOUDT STAND/i.test(document.querySelector('.battle-result-title')?.textContent || ''); play(won ? 'victory' : 'defeat', { to: 'ui', gain: .8 }); } over = gameOver;
  }

  // ---- buttons and orders ----
  document.addEventListener('click', e => { if (on && e.target.closest?.('button')) play('tick', { to: 'ui', gain: .35, gap: .05 }); }, true);
  const baseMove = issueMove; issueMove = Object.assign(function issueMoveHeard(...args) { const r = baseMove.apply(this, args); if (on && [...selectedUnits].some(u => u.side === 'france' && u.type !== 'worker')) play('order', { to: 'ui', gain: .3, gap: .4 }); return r; }, baseMove);

  // An iPhone plays web sound like a ring tone: with the switch on its side at "silent" nothing is heard.
  // As playback (like music or a film) it is. Older ones learn it from a silent recording that plays along.
  let hush = null;
  function asPlayback(v) {
    const nav = root.navigator; try { if (nav.audioSession) { nav.audioSession.type = v ? 'playback' : 'auto'; return; } } catch (_) { return; }
    if (!/iP(hone|ad|od)/.test(nav.userAgent) && !(nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)) return;
    if (!hush) { const n = 4000, d = new DataView(new ArrayBuffer(44 + n)), t = (o, x) => [...x].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0))); t(0, 'RIFF'); d.setUint32(4, 36 + n, true); t(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); t(36, 'data'); d.setUint32(40, n, true); for (let i = 0; i < n; i++) d.setUint8(44 + i, 128);
      hush = new Audio(URL.createObjectURL(new Blob([d.buffer], { type: 'audio/wav' }))); hush.loop = true; hush.setAttribute('playsinline', ''); }
    if (v) hush.play()?.catch?.(() => { /* next touch */ }); else hush.pause();
  }
  // `on` is what the player wants; whether the browser lets it through is ctx.state. A phone stops the sound
  // for a call or another app and only a touch brings it back (wake, from topdown-sound-v265).
  const loud = () => on && ctx?.state === 'running';
  function wake() {
    if (!on || !init()) return; asPlayback(true); if (ctx.state === 'running') return;
    const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start(0); ctx.resume()?.catch?.(() => { /* next touch */ });
  }
  async function setOn(v) {
    if (!v) { on = false; asPlayback(false); if (bus) bus.master.gain.setTargetAtTime(0, ctx.currentTime, .05); for (const l of loops.values()) l.s.stop(); loops.clear(); const c = ctx; setTimeout(() => { if (!on) c?.suspend(); }, 300); return false; }
    if (!init()) return false; on = true; fetchBank(); wake(); bus.master.gain.setTargetAtTime(cfg.master * taste.all, ctx.currentTime, .2);
    // A touch the browser does not count leaves resume() waiting for ever: look, do not wait.
    for (let i = 0; i < 20 && on && ctx.state !== 'running'; i++) await new Promise(r => setTimeout(r, 50));
    return loud();
  }
  // The player's own taste over the mix: { all, battle, land }, 1 as it was mixed.
  function volume(v) { Object.assign(taste, v); if (!bus) return; const t = ctx.currentTime; if (on) bus.master.gain.setTargetAtTime(cfg.master * taste.all, t, .05); bus.battle.gain.setTargetAtTime(cfg.battle * taste.battle, t, .05); bus.land.gain.setTargetAtTime(cfg.land * small * taste.land, t, .05); }
  // Out of sight is out of earshot.
  document.addEventListener('visibilitychange', () => { if (!ctx || !on) return; if (document.hidden) { hush?.pause(); ctx.suspend(); } else wake(); });
  root.__SOUNDSCAPE_V1__ = Object.freeze({ version: '1.0', supported: !!AC, setOn, wake, volume, isOn: () => on, loud, play, shot, work, tick, place, stats: () => ({ ...stats, played: { ...stats.played }, voices, on, loops: Object.fromEntries([...loops].map(([k, l]) => [k, +l.level.toFixed(3)])) }), tap: () => bus && { ctx, out: bus.master, bus } });
})(window);
