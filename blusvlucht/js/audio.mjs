// All sound is made here with Web Audio: engines, wind, water, fire, warnings.
export function createAudio(settings) {
  let ac = null, out, engine, hum, engineGain, air, airGain, airFilter, water, crackle, beepAt = 0;
  function noise(filter, freq, q = 0.7) {
    const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = buf; s.loop = true; f.type = filter; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    s.connect(f).connect(g).connect(out); s.start(); return [g, f];
  }
  const set = (p, v, t = 0.12) => p.setTargetAtTime(v, ac.currentTime, t);
  function tone(freq, at, len, vol = 0.12, type = 'square') {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.01); g.gain.setValueAtTime(vol, at + len - 0.02); g.gain.linearRampToValueAtTime(0, at + len);
    o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
  }
  return {
    unlock() {
      if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
      try { ac = new (self.AudioContext || self.webkitAudioContext)(); } catch { return; }
      out = ac.createGain(); out.gain.value = 0; out.connect(ac.destination);
      engineGain = ac.createGain(); engineGain.gain.value = 0;
      const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
      engine = [1, 1.012, 2.01].map((m, i) => { const o = ac.createOscillator(); o.type = i < 2 ? 'sawtooth' : 'triangle'; o.connect(f); o.start(); return [o, m]; });
      hum = f; f.connect(engineGain).connect(out);
      [airGain, airFilter] = noise('bandpass', 700); air = airGain;
      [water] = noise('highpass', 1300); [crackle] = noise('bandpass', 260, 0.5);
      this.level();
    },
    level(quiet = false) { if (ac) set(out.gain, settings.sound && !quiet ? 0.55 : 0, 0.08); },
    frame(g, now) {
      if (!ac) return;
      const s = g.plane, alive = s.crashed ? 0 : 1, rpm = 52 + s.throttle * 34 + s.speed * 0.12;
      for (const [o, m] of engine) set(o.frequency, rpm * m);
      set(hum.frequency, 260 + s.throttle * 520); set(engineGain.gain, alive * (0.10 + s.throttle * 0.16));
      set(air.gain, alive * Math.min(0.2, (s.speed / 100) ** 2 * 0.14)); set(airFilter.frequency, 350 + s.speed * 9);
      set(water.gain, alive * (g.dropping ? 0.3 : s.on === 'water' ? Math.min(0.28, s.speed / 180) : 0), 0.07);
      const d = g.fire.nearest(s.p[0], s.p[2]); set(crackle.gain, d ? Math.max(0, 1 - Math.hypot(d.d, s.agl) / 700) * 0.45 : 0, 0.3);
      if (alive && (s.stalled || g.pullUp) && now > beepAt) { beepAt = now + (s.stalled ? 0.28 : 0.55); tone(s.stalled ? 560 : 880, ac.currentTime, s.stalled ? 0.16 : 0.12, 0.09); }
    },
    event(e) {
      if (!ac) return; const t = ac.currentTime;
      if (e.type === 'full') { tone(660, t, 0.1, 0.12, 'triangle'); tone(990, t + 0.12, 0.18, 0.12, 'triangle'); }
      if (e.type === 'house') { tone(300, t, 0.2, 0.12); tone(220, t + 0.22, 0.3, 0.12); }
      if (e.type === 'out') [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.13, 0.22, 0.12, 'triangle'));
      if (e.type === 'crash') { const [g] = noise('lowpass', 500); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.8); }
      if (e.type === 'touch') { const [g] = noise('bandpass', e.on === 'land' ? 1800 : 600); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); }
    }
  };
}
