// Sound, made in the browser (no sound files): the crackle of a volley, the
// boom of a gun and the thud of its ball, the clash of a charge, a drum while
// your battalions march, a fanfare at the end. Louder near the middle of the
// screen. Browsers allow sound only after a tap or click, so it starts then.
export function makeAudio() {
  let ac = null, master = null, noise = null, muted = false;
  let drumClock = 0;
  const unlock = () => {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(ac.destination);
    // Two seconds of white noise, the raw stuff of every shot.
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  };
  addEventListener('pointerdown', unlock, { capture: true });
  addEventListener('keydown', unlock, { capture: true });

  function burst(at, length, freq, q, gain, type = 'bandpass') {
    const src = ac.createBufferSource(); src.buffer = noise;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, at + length);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(at, Math.random() * 1.5, length + 0.05);
  }
  function tone(at, freq, length, gain, type = 'sine', slide = 0) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, at + length);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, at + length);
    o.connect(g); g.connect(master); o.start(at); o.stop(at + length + 0.05);
  }

  // How loud a sound at (x, y) is: full in the view's middle, fading away from it.
  function near(cam, W, H, x, y) {
    const span = Math.max(W, H * 2) / cam.zoom;
    const d = Math.hypot(x - cam.x, (y - cam.y) * 0.8);
    return Math.max(0, 1 - d / (span * 1.1)) ** 1.5 * Math.min(1, 0.45 + cam.zoom / 12);
  }

  function play(game, cam, W, H, ownSide) {
    const list = game.sounds; game.sounds = [];
    if (!ac || muted || ac.state !== 'running') return;
    const now = ac.currentTime;
    let budget = 6;                                    // at most a few new sounds a frame
    for (const s of list) {
      const v = s.global ? 1 : near(cam, W, H, s.x, s.y);
      if (v < 0.02 || budget <= 0) continue;
      budget--;
      const at = now + (s.delay || 0);
      if (s.kind === 'volley') {
        // A ragged volley: many sharp cracks within a quarter second.
        const n = Math.min(14, Math.max(4, Math.round((s.n || 10) / 2)));
        for (let i = 0; i < n; i++) burst(at + Math.random() * 0.25, 0.18 + Math.random() * 0.12, 900 + Math.random() * 900, 0.7, 0.32 * v);
        burst(at + 0.05, 0.9, 260, 0.5, 0.25 * v, 'lowpass');
      } else if (s.kind === 'cannon') {
        tone(at, 62, 1.1, 0.7 * v, 'sine', 0.55);
        burst(at, 1.4, 180, 0.6, 0.6 * v, 'lowpass');
        burst(at, 0.25, 1400, 0.8, 0.25 * v);
      } else if (s.kind === 'impact') {
        tone(at, 90, 0.35, 0.35 * v, 'sine', 0.5);
        burst(at, 0.4, 500, 0.6, 0.3 * v, 'lowpass');
      } else if (s.kind === 'clash') {
        for (let i = 0; i < 6; i++) tone(at + i * 0.07 + Math.random() * 0.05, 1800 + Math.random() * 1600, 0.12, 0.08 * v, 'triangle');
        burst(at, 0.6, 700, 0.6, 0.2 * v);
      } else if (s.kind === 'victory' || s.kind === 'defeat') {
        const notes = s.kind === 'victory' ? [523, 659, 784, 1047] : [440, 415, 392, 330];
        notes.forEach((f, i) => tone(at + i * 0.22, f, i === 3 ? 1.2 : 0.28, 0.22, 'triangle'));
      }
    }
    // While any of your battalions marches near the middle: a drum beat.
    drumClock -= 1 / 60;
    if (drumClock <= 0) {
      drumClock = 0.5;
      let v = 0;
      for (const r of game.regs) if (r.side === ownSide && r.kind === 'inf' && r.moving && !r.routing) v = Math.max(v, near(cam, W, H, r.x, r.y));
      if (v > 0.05) { burst(now, 0.09, 200, 1.2, 0.35 * v); tone(now, 110, 0.08, 0.15 * v, 'triangle'); }
    }
  }
  return {
    play, unlock,
    get muted() { return muted; },
    setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.55; },
    stats: () => ({ ready: !!ac, state: ac?.state || 'none', muted }),
  };
}
