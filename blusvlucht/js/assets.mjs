// Pictures and models made in Blender (see ../blender), read by plain fetches:
// no loader library and no build step.
import * as THREE from '../vendor/three.module.min.mjs';

// name: [colour?, repeats?]
const FILES = {
  ground: [1, 0], light: [0, 0], detail: [0, 1], waves: [0, 1], clouds: [0, 0], trees: [1, 0], 'trees-n': [0, 0], leaves: [1, 0],
  buildings: [1, 0], runway: [1, 0], plane: [1, 0], puffs: [0, 0], flames: [1, 0], grass: [1, 0]
};
// These also exist at double size, for computers that can take it.
const FINE = ['ground', 'trees', 'trees-n', 'leaves'];

// Every texture exists at once and fills in when its file arrives; `done`
// resolves when all have been tried, so one lost file never blocks the game.
export function loadArt(progress = () => {}, fine = false) {
  const tex = {}, names = Object.keys(FILES); let n = 0;
  const done = Promise.all(names.map(name => new Promise(resolve => {
    const end = () => { progress(++n / names.length); resolve(); };
    const t = tex[name] = new THREE.TextureLoader().load(new URL(`../assets/${name}${fine && FINE.includes(name) ? '-fine' : ''}.webp`, import.meta.url).href, end, undefined, end), [colour, repeat] = FILES[name];
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.flipY = false; t.anisotropy = name === 'ground' || name === 'runway' ? fine ? 8 : 4 : name === 'detail' ? fine ? 6 : 2 : 1;
  })));
  tex.clouds.wrapS = THREE.RepeatWrapping;
  return { tex, done };
}

const bytes = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };

// The counterpart of pack() in blender/common.py.
export function mesh(m) {
  const g = new THREE.BufferGeometry(), q = new Uint16Array(bytes(m.p)), n = q.length / 4, pos = new Float32Array(n * 3), i = bytes(m.i);
  for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) pos[k * 3 + c] = m.min[c] + q[k * 4 + c] * m.step;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(m.n)), 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(m.u)), 2, true));
  if (m.c) g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(bytes(m.c)), 4, true));
  g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(i) : new Uint32Array(i), 1));
  return g;
}
