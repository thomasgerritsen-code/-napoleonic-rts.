'use strict';
// ---------- Sound bank v1 ----------
// Every sound of the game as plain samples, worked out from noise, tones and filters: no files to fetch and
// nobody else's recordings. `make(name, v)` gives { rate, data, loop }; `v` picks one of the `count(name)`
// variants. Knows nothing of the browser's audio (soundscape-v1 plays them), so tests and scripts can use it.
// In the game it runs as a worker: working it all out takes a second or more on a phone, and no picture waits for it.
(function installSoundBankV1(root) {
  const R = 32000, TAU = Math.PI * 2;
  let seed = 1; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }, wide = () => rnd() * 2 - 1;
  const buf = s => new Float32Array(Math.round(s * R));
  // Add `gain` x noise through a low pass that slides from f0 to f1 (time constant `slide`), dying away in `tau`, from `at` seconds. `high` cuts what is below it.
  function blast(out, at, gain, tau, f0, f1, slide, high = 0, attack = .0006) {
    const i0 = Math.round(at * R), n = Math.min(out.length - i0, Math.round(tau * 7 * R)); let a = 0, b = 0, h = 0;
    for (let i = 0; i < n; i++) { const t = i / R, k = 1 - Math.exp(-TAU * (f1 + (f0 - f1) * Math.exp(-t / slide)) / R); a += k * (wide() - a); b += k * (a - b); let y = b; if (high) { h += (1 - Math.exp(-TAU * high / R)) * (b - h); y = b - h; }
      out[i0 + i] += y * gain * Math.min(1, t / attack) * Math.exp(-t / tau); }
  }
  // A tone falling from f0 to f1.
  function tone(out, at, gain, tau, f0, f1 = f0, slide = .05, attack = .001) {
    const i0 = Math.round(at * R), n = Math.min(out.length - i0, Math.round(tau * 7 * R)); let p = 0;
    for (let i = 0; i < n; i++) { const t = i / R; p += TAU * (f1 + (f0 - f1) * Math.exp(-t / slide)) / R; out[i0 + i] += Math.sin(p) * gain * Math.min(1, t / attack) * Math.exp(-t / tau); }
  }
  // A resonance struck or blown: second order band pass over `src`, added to `out`.
  function ring(src, out, gain, f, q) {
    const w = TAU * f / R, al = Math.sin(w) / (2 * q), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < src.length; i++) { const x = src[i], y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] += y * gain; }
  }
  function low(d, f) { const k = 1 - Math.exp(-TAU * f / R); let a = 0; for (let i = 0; i < d.length; i++) d[i] = a += k * (d[i] - a); return d; }
  // The land gives it back: some late, dull copies.
  function echo(d, list, f) { const dull = low(low(low(d.slice(), f), f), f * 1.5); for (const [at, g] of list) { const k = Math.round(at * R); for (let i = d.length - 1; i >= k; i--) d[i] += dull[i - k] * g; } return d; }
  function room(d, gain, tau) { const src = low(d.slice(), 3200); for (const [s, g] of [[.029, 1], [.037, .9], [.053, .8], [.071, .7]]) { const k = Math.round(s * R), line = src.slice(), f = Math.exp(-s / tau); for (let i = k; i < line.length; i++) { line[i] += line[i - k] * f; d[i] += line[i - k] * gain * g; } } return d; }
  function done(d, peak = .9, drive = 0) {
    let m = 1e-6; if (drive) { for (const x of d) m = Math.max(m, Math.abs(x)); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] / m * drive); m = 1e-6; }
    for (const x of d) m = Math.max(m, Math.abs(x)); const n = d.length, e = Math.min(n, Math.round(.02 * R)); for (let i = 0; i < n; i++) d[i] *= peak / m * Math.min(1, (n - i) / e); return { rate: R, data: d, loop: false };
  }
  // Let the end run into the beginning, so that it can go round without a click.
  function round(d, over, peak) {
    const k = Math.round(over * R), n = d.length - k, o = d.slice(0, n); for (let i = 0; i < k; i++) { const u = i / k; o[i] = d[i] * Math.sqrt(u) + d[n + i] * Math.sqrt(1 - u); }
    let m = 1e-6; for (const x of o) m = Math.max(m, Math.abs(x)); for (let i = 0; i < n; i++) o[i] *= peak / m; return { rate: R, data: o, loop: true };
  }
  // A blow on something that rings: [frequency, strength, time to die].
  function struck(d, at, gain, parts, click = .5, bright = 5000) { for (const [f, g, t] of parts) tone(d, at, gain * g, t, f * (.985 + rnd() * .03), f, .02, .0004); if (click) blast(d, at, gain * click, .006, bright, bright * .4, .01); }
  function snare(d, at, v) { tone(d, at, .8 * v, .055, 215, 165, .02); tone(d, at, .3 * v, .035, 330, 290, .02); blast(d, at, .9 * v, .06 + .03 * v, 7500, 4200, .05, 900); blast(d, at, .6 * v, .004, 9000, 5000, .01); }
  // Brass: harmonics that brighten as the note swells.
  function brass(d, at, f, len, gain, dark = .42) {
    const i0 = Math.round(at * R), n = Math.min(d.length - i0, Math.round((len + .09) * R)), K = Math.min(16, Math.floor(R * .42 / f)); let p = rnd() * 6;
    for (let i = 0; i < n; i++) {
      const t = i / R, e = Math.min(1, t / .035) * (t > len ? Math.max(0, 1 - (t - len) / .09) : 1) * (.82 + .18 * Math.exp(-t / .12)), lip = 1 - .025 * Math.exp(-t / .018) + .0035 * Math.sin(TAU * 5.3 * t) * Math.min(1, t / .35); p += TAU * f * lip / R;
      const c = Math.exp(-dark / (.25 + .75 * e)); let g = 1, y = 0; for (let k = 1; k <= K; k++) { y += g * Math.sin(p * k + k * k * .4); g *= c; } d[i0 + i] += y * e * gain + wide() * .006 * e * gain;
    }
  }
  function call(notes, total, dark) { const d = buf(total); for (const [at, f, len, g = 1] of notes) { brass(d, at, f, len, .2 * g, dark); brass(d, at + .012, f * 1.004, len, .12 * g, dark); } return d; }
  // Voices: a buzzing throat through the hollows of the mouth, which move from one vowel to the next.
  function voice(d, at, gain, f0, len, vowels, breath) {
    const n = Math.round(len * R), i0 = Math.round(at * R), st = [[0, 0], [0, 0], [0, 0]]; let p = rnd(), jitter = 0;
    const q = [7, 9, 10], amp = [1, .62, .3];
    for (let i = 0; i < n && i0 + i < d.length; i++) {
      const t = i / n, s = t * (vowels.length - 1), a = vowels[Math.min(vowels.length - 1, Math.floor(s))], b = vowels[Math.min(vowels.length - 1, Math.floor(s) + 1)], u = s % 1, mix = u * u * (3 - 2 * u); jitter += (wide() * .02 - jitter) * .002;
      p += f0 * (.86 + .24 * Math.sin(Math.PI * Math.min(1, t * 1.25)) + jitter) / R; if (p > 1) p -= 1;
      const x = (p < .6 ? .5 - p / .6 : -.5 + (p - .6) / .4) + wide() * breath, e = Math.min(1, t / .1) * Math.min(1, (1 - t) / .3);
      let y = 0; for (let k = 0; k < 3; k++) { const f = a[k] + (b[k] - a[k]) * mix, w = TAU * f / R, r = Math.exp(-w / (2 * q[k])), z = st[k], v = x * (1 - r) * 2 + 2 * r * Math.cos(w) * z[0] - r * r * z[1]; z[1] = z[0]; z[0] = v; y += v * amp[k]; }
      d[i0 + i] += y * e * gain;
    }
  }
  const OO = [330, 760, 2300], AH = [760, 1250, 2550], AW = [560, 900, 2400], EH = [520, 1750, 2500];
  function whistle(d, at, f0, f1, len, gain, warble = 0) { const i0 = Math.round(at * R), n = Math.round(len * R); let p = 0; for (let i = 0; i < n && i0 + i < d.length; i++) { const t = i / n; p += TAU * (f0 + (f1 - f0) * t + warble * Math.sin(TAU * 28 * i / R)) / R; d[i0 + i] += (Math.sin(p) + .12 * Math.sin(p * 2)) * gain * Math.sin(Math.PI * t) ** .6; } }
  function pops(d, n, gain, f0, f1, tau, when = rnd) { for (let i = 0; i < n; i++) { const f = f0 + (f1 - f0) * rnd(); blast(d, when() * (d.length / R - .1), gain * (.2 + .8 * rnd() ** 2), tau * (.5 + rnd()), f, f * .6, .01, f * .35); } }

  const SOUNDS = {
    musket: [5, v => { const d = buf(1.25), p = 1 - v * .05; blast(d, 0, 1.3, .004, 13000, 7000, .01, 1400, .0002); blast(d, .001, 2.2, .045 + v * .006, 7000 * p, 650, .035); tone(d, 0, .55, .05, 190 * p, 75, .03); blast(d, .01, .5, .2, 1500, 420, .15); return done(echo(d, [[.085 + v * .013, .16], [.19 + v * .02, .1], [.34, .06]], 1100), .9, 2.2); }],
    cannon: [3, v => { const d = buf(3.4), p = 1 - v * .07; blast(d, 0, 1.2, .006, 11000, 4000, .01, 700, .0003); blast(d, .002, 3, .13, 4200 * p, 260, .07); tone(d, 0, 1.3, .3, 130 * p, 42, .09); tone(d, 0, .5, .16, 250 * p, 95, .06); blast(d, .05, 1.6, .75, 420, 150, .5); return done(echo(d, [[.27 + v * .05, .3], [.61 + v * .04, .2], [1.15, .13]], 330), .95, 2.6); }],
    thud: [3, v => { const d = buf(.9); blast(d, 0, 2, .06, 1400, 260, .03); tone(d, 0, .9, .09, 110, 46, .05); pops(d, 26 + v * 8, .35, 700, 2600, .008, () => .08 + rnd() ** 1.6 * .8); return done(d, .8, 1.5); }],
    crash: [2, v => { const d = buf(2.4); blast(d, 0, 1.6, .5, 700, 180, .5); pops(d, 90 + v * 30, 1.5, 260, 1500, .03, () => rnd() ** 1.9); pops(d, 120, .5, 1200, 4500, .012, () => rnd() ** 1.4); for (let i = 0; i < 9; i++) struck(d, rnd() ** 1.6 * 1.4, .4, [[280 + rnd() * 300, 1, .03], [640 + rnd() * 400, .5, .02]], .6, 2500); return done(d, .9, 1.7); }],
    steel: [5, v => { const d = buf(.55), f = [2350, 2900, 2050, 3300, 2600][v], g = v % 2 ? .11 : .07; struck(d, 0, .5, [[f, 1, g], [f * 1.47, .7, g * .8], [f * 2.09, .5, g * .55], [f * 2.56, .3, g * .4], [f * .53, .4, .03]], 1.1, 8000); if (v > 2) struck(d, .07, .22, [[f * 1.1, 1, .05], [f * 1.7, .5, .04]], 1, 8000); return done(d, .6); }],
    drum: [3, v => { const d = buf(.4); snare(d, 0, [.75, 1, .45][v]); return done(d, [.62, .85, .36][v]); }],
    roll: [1, () => { const d = buf(.75); for (let i = 0; i < 13; i++) snare(d, i * .036 + rnd() * .004, .35 + i * .04); return done(d, .7); }],
    gallop: [1, () => { const T = 1.44, d = buf(T + .3); for (let h = 0; h < 7; h++) { const o = rnd() * .48, s = .5 + rnd() * .5; for (let k = 0; k < 3; k++) for (const [b, g] of [[0, .7], [.1, .8], [.205, 1]]) { const at = (o + k * .48 + b + rnd() * .012) % T; blast(d, at, s * g, .018, 1500, 300, .01); tone(d, at, .4 * s * g, .03, 120, 70, .02); } } return wrap(d, T, .7); }],
    steps: [1, () => { const T = 1.04, d = buf(T + .3); for (let m = 0; m < 26; m++) for (let k = 0; k < 2; k++) { const at = (.06 + k * T / 2 + (rnd() + rnd() + rnd() - 1.5) * .034 + T) % T, s = .4 + rnd() * .6; blast(d, at, s, .02, 2600, 700, .02, 180); tone(d, at, s * .22, .025, 110, 70, .02); } return wrap(d, T, .55); }],
    charge: [1, () => { const G = 392, C = 523.25, E = 659.25, H = 784, n = []; let t = 0; for (const [f, l] of [[G, .11], [G, .11], [C, .2], [G, .11], [C, .11], [E, .2], [C, .11], [E, .11], [H, .24], [E, .11], [H, .62]]) { n.push([t, f, l - .02]); t += l + .015; } return done(room(call(n, 3.1, .36), .13, .5), .62); }],
    victory: [1, () => { const C = 261.63, n = []; for (const [at, k, l] of [[0, 2, .13], [.17, 2, .13], [.34, 2, .13], [.51, 2, .4], [.95, 2.5, .17], [1.15, 3, .4], [1.6, 2.5, .15], [1.78, 3, .15], [1.96, 4, 1.15]]) n.push([at, C * k, l], [at, C * k * (k === 2.5 ? .8 : .75), l, .6]); const d = call(n, 4.2, .4); for (let i = 0; i < 24; i++) snare(d, 1.96 + i * .045, .05 + .004 * i); for (const at of [0, .17, .34, .51, .95, 1.15]) snare(d, at, .13); return done(room(d, .14, .7), .7); }],
    defeat: [1, () => { const d = call([[.0, 196, .85], [1, 174.61, .85], [2, 155.56, .6], [2.7, 130.81, 1.5]], 5, .75); for (const at of [0, .75, 1, 2, 2.45, 2.7, 3.7]) { tone(d, at, .3, .16, 105, 72, .05); blast(d, at, .1, .05, 900, 400, .03); } return done(room(d, .16, .9), .6); }],
    shout: [2, v => { const d = buf(2.1); for (let i = 0; i < 20; i++) voice(d, .02 + rnd() * .22, .5 + rnd() * .5, 125 + rnd() * 95 + v * 12, 1.15 + rnd() * .5, v ? [OO, AW, AH, AH, AH] : [OO, OO, AH, AH, AH, AW], .1); return done(room(d, .12, .4), .7, 1.2); }],
    bell: [1, () => { const d = buf(5), f = 392; for (const [k, g, t] of [[.5, .5, 1.5], [1, .8, 1.1], [1.19, .5, .8], [1.5, .25, .6], [2, .7, .7], [2.51, .25, .4], [3.01, .2, .3], [4.1, .14, .2]]) tone(d, 0, g, t, f * k, f * k, 1, .002); blast(d, 0, .4, .01, 5000, 2500, .01); return done(d, .6); }],
    axe: [3, v => { const d = buf(.3), p = 1 + v * .08; struck(d, 0, 1, [[390 * p, 1, .03], [720 * p, .7, .022], [1180 * p, .5, .015]], 1.6, 4200); pops(d, 5, .3, 1500, 3500, .006); return done(d, .7); }],
    pick: [3, v => { const d = buf(.35), p = 1 + v * .07; struck(d, 0, .6, [[2700 * p, .8, .05], [4300 * p, .5, .035], [900 * p, .5, .012]], 1.8, 7000); pops(d, 9, .25, 1800, 4500, .006, () => .1 + rnd() * .9); return done(d, .6); }],
    hammer: [3, v => { const d = buf(.25), p = 1 + v * .09; struck(d, 0, 1, [[250 * p, .9, .035], [560 * p, .8, .025], [1020 * p, .5, .016], [2900 * p, .22, .03]], 1.1, 5000); return done(d, .6); }],
    hoe: [2, () => { const d = buf(.35); blast(d, 0, 1, .035, 2400, 700, .03, 200, .006); pops(d, 8, .3, 800, 2600, .007, () => .15 + rnd() * .8); return done(d, .4); }],
    tick: [1, () => { const d = buf(.09); struck(d, 0, 1, [[820, .8, .012], [1600, .4, .008]], .5, 3000); return done(d, .4); }],
    order: [1, () => { const d = buf(.45); snare(d, 0, .22); snare(d, .035, .8); snare(d, .17, .5); return done(d, .55); }],
    built: [1, () => { const d = buf(.9); for (const [at, g] of [[0, .7], [.16, .7], [.32, 1]]) struck(d, at, g, [[260, .9, .04], [590, .7, .03], [1050, .4, .02]], 1, 4500); tone(d, .46, .35, .14, 1046, 1046); tone(d, .46, .2, .1, 1568, 1568); return done(d, .6); }],
    wind: [1, () => { const T = 11, d = buf(T + 1.5); let a = 0, b = 0, h = 0; for (let i = 0; i < d.length; i++) { const t = i / R, g = .5 + .28 * Math.sin(TAU * t / 5.5) + .2 * Math.sin(TAU * t / 3.67 + 2), k = 1 - Math.exp(-TAU * (220 + 430 * g) / R); a += k * (wide() - a); b += k * (a - b); h += .012 * (b - h); d[i] = (b - h) * (.45 + .8 * g); } return round(d, 1.5, .6); }],
    rain: [1, () => { const d = buf(6.5); blast(d, 0, .5, 1e3, 7500, 7500, 1, 1100, .01); pops(d, 900, .9, 1800, 6500, .004); return round(d, .5, .6); }],
    river: [1, () => { const T = 7, d = buf(T + 1); blast(d, 0, .5, 1e3, 1100, 1100, 1, 250, .01); for (let i = 0; i < 330; i++) { const f = 420 + rnd() * 900, at = rnd() * (T + .9); tone(d, at, .05 + .09 * rnd() ** 2, .012 + rnd() * .018, f, f * (1.2 + rnd() * .5), .03, .004); } return round(d, 1, .5); }],
    sea: [1, () => { const T = 13, d = buf(T + 1.5), src = buf(T + 1.5); blast(src, 0, 1, 1e3, 2600, 2600, 1, 140, .01); const roar = low(src.slice(), 500); for (let i = 0; i < d.length; i++) { const t = i / R, w = (q, o) => { const s = ((t / q + o) % 1 + 1) % 1; return s < .28 ? (s / .28) ** 2 : Math.exp(-(s - .28) * 4.2); }, a = w(6.5, 0), b = w(4.333, .4); d[i] = src[i] * (.1 + .55 * a * a + .3 * b * b) + roar[i] * (.5 + .6 * a); } return round(d, 1.5, .6); }],
    fire: [1, () => { const d = buf(5.5); blast(d, 0, 1, 1e3, 320, 320, 1, 40, .01); pops(d, 130, .8, 1500, 6000, .004); pops(d, 24, 1.3, 700, 2600, .012); return round(d, .5, .6); }],
    crickets: [1, () => { const T = 4.2, d = buf(T + .3); for (const [f, every, g, o] of [[4350, .7, 1, 0], [4620, .84, .6, .3], [4080, .6, .45, .15]]) for (let t = o; t < T; t += every) for (let k = 0; k < 4; k++) whistle(d, t + k * .034, f, f * .99, .026, g * .3); return wrap(d, T, .3); }],
    bird: [6, v => {
      const d = buf([1.9, 1.7, 1.1, 2.4, 1.3, 1][v]), g = .4;
      if (v === 0) for (const [at, a, b, l] of [[0, 2000, 2350, .2], [.24, 2500, 2050, .22], [.5, 1900, 1950, .14], [.68, 2600, 2900, .18]]) whistle(d, at, a, b, l, g); if (v === 0) for (let i = 0; i < 9; i++) whistle(d, .95 + i * .05, 4200 - i * 90, 3500, .04, g * .35);       // blackbird
      if (v === 1) { for (let i = 0; i < 11; i++) { const at = .9 * (1 - (1 - i / 11) ** .75) * 1.25; whistle(d, at, 4600 - i * 160, 3300 - i * 110, .07, g * .7); } whistle(d, 1.3, 2400, 3900, .1, g); whistle(d, 1.41, 3900, 2300, .14, g); }   // finch
      if (v === 2) { whistle(d, 0, 690, 665, .24, .5); whistle(d, .4, 560, 540, .34, .5); }                                     // cuckoo
      if (v === 3) for (let t = 0; t < 2.2; t += .055 + rnd() * .035) { const f = 3200 + 1300 * Math.sin(t * 9) + rnd() * 700; whistle(d, t, f, f + wide() * 900, .05, g * .55); }   // lark
      if (v === 4) for (const at of [0, .2, .4, .75]) { whistle(d, at, 5200, 3900, .07, g * .7); whistle(d, at + .08, 3700, 4100, .07, g * .6); }    // tit
      if (v === 5) for (const at of [0, .13, .25, .5, .61]) whistle(d, at, 3300 + rnd() * 500, 2600, .08, g * .7, 260);      // sparrow
      return done(echo(d, [[.06, .2], [.13, .12]], 2500), .5);
    }],
    owl: [1, () => { const d = buf(2.6); whistle(d, 0, 395, 375, .5, .5); for (const [at, l] of [[1.15, .14], [1.35, .14], [1.55, .75]]) whistle(d, at, 400, 372, l, .5, 7); return done(echo(d, [[.16, .25], [.33, .14]], 700), .4); }],
    crow: [2, v => { const d = buf(1.3), n = v ? 2 : 3; for (let i = 0; i < n; i++) voice(d, i * .4, 1, 270 + wide() * 20, .28, [EH, AH, AW].map(a => a.map(f => f * 1.45)), .7); return done(echo(d, [[.11, .2]], 1500), .4, 2); }]
  };
  // What runs over the end of the bar sounds at its beginning.
  function wrap(d, T, peak) { const n = Math.round(T * R), o = d.slice(0, n); for (let i = n; i < d.length; i++) o[i - n] += d[i]; let m = 1e-6; for (const x of o) m = Math.max(m, Math.abs(x)); for (let i = 0; i < n; i++) o[i] *= peak / m; return { rate: R, data: o, loop: true }; }
  function make(name, v = 0) { const s = SOUNDS[name]; if (!s) return null; seed = 7919 * (v + 1) + name.charCodeAt(0) * 104729 + name.length * 31; for (let i = 0; i < 5; i++) rnd(); return s[1](v % s[0]); }
  const api = Object.freeze({ version: '1.0', rate: R, names: Object.freeze(Object.keys(SOUNDS)), count: n => SOUNDS[n]?.[0] || 0, make });
  root.__SOUND_BANK_V1__ = api;
  if (typeof importScripts === 'function') root.onmessage = e => { for (const name of e.data) for (let v = 0; v < api.count(name); v++) { const s = make(name, v); root.postMessage({ name, v, ...s }, [s.data.buffer]); } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
