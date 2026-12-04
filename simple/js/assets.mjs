// The Blender sprites of the graphics lab, at half size: soldiers, horse and
// guns in eight directions, trees and houses as props.
const BASE = '../graphics-lab/assets/';
export const DIRS = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
// Atlas and prop pictures are rendered at this many pixels per metre (full size).
export const SPRITE_PPM = 128 / 3.1;

import { sheetsOf } from './scenarios.mjs';
// Sheets every battle needs, per side: officer, drummer, ensign, gunner.
const ROLES = { officer: ['o', 'iso_officer'], drummer: ['d', 'iso_drummer'], ensign: ['e', 'iso_ensign'], gunner: ['a', 'iso_gunner'] };
const PROPS = ['oak', 'beech', 'birch', 'pine', 'spruce', 'poplar', 'willow', 'bush', 'hazel', 'hawthorn', 'fern',
  'cottage', 'farmhouse', 'barn', 'well', 'haystack', 'fence'];

function image(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Kon niet laden: ' + url));
    img.src = url;
  });
}
async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Kon niet laden: ' + url);
  return r.json();
}

// Smaller copies of a picture (half, quarter, eighth), made once: drawing a
// large picture much smaller every frame costs far more than drawing a copy
// of about the right size. levels[i] is the picture at 1 / 2^i.
export function mipmaps(img, count = 3) {
  const levels = [img];
  let src = img, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  for (let i = 0; i < count && w > 16 && h > 16; i++) {
    w = Math.ceil(w / 2); h = Math.ceil(h / 2);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
    levels.push(c); src = c;
  }
  return levels;
}

// One atlas: its half-size picture and, per animation (state_dir), the frames
// as source rectangles in that picture, with the pivot (where the feet stand).
async function atlas(name) {
  const dir = BASE + 'sprites/iso/';
  const meta = await json(dir + name + '.json');
  const half = meta.meta.half;
  const img = await image(dir + (half ? half.image : meta.meta.image));
  const k = half ? half.scale : 1;
  const anims = {};
  for (const [key, names] of Object.entries(meta.animations)) {
    anims[key] = names.map(n => {
      const f = meta.frames[n];
      return { x: f.frame.x * k, y: f.frame.y * k, w: f.frame.w * k, h: f.frame.h * k,
        px: f.anchor.x * f.frame.w * k, py: f.anchor.y * f.frame.h * k };
    });
  }
  const muzzle = meta.meta.muzzle ? { state: meta.meta.muzzle.state, px: meta.meta.muzzle.px, k,
    pivot: meta.meta.pivot } : null;
  return { img, levels: mipmaps(img), anims, scale: k, muzzle };
}

// The roles and props now; each troop type's sheets when a battle needs them
// (assets.need), kept once loaded: assets.sets['fr:light'] = { inf, combat, ... }.
export async function loadAssets(progress = () => {}) {
  const jobs = [];
  const out = { fr: {}, br: {}, props: {}, sets: {} };
  const cache = new Map();
  const sheet = name => { if (!cache.has(name)) cache.set(name, atlas(name)); return cache.get(name); };
  out.need = async (pairs, onProgress = () => {}) => {
    const todo = [];
    for (const [side, type] of pairs) {
      const key = side + ':' + type;
      if (out.sets[key]) continue;
      const set = out.sets[key] = {};
      for (const [k, name] of Object.entries(sheetsOf(side, type))) todo.push(sheet(name).then(a => { set[k] = a; }));
    }
    let n = 0;
    await Promise.all(todo.map(j => j.then(() => onProgress(++n, todo.length))));
  };
  for (const side of ['fr', 'br']) {
    for (const [key, [letter, suffix]] of Object.entries(ROLES)) jobs.push(atlas(`${side}${letter}_${suffix}_atlas`).then(a => { out[side][key] = a; }));
  }
  const propMeta = await json(BASE + 'iso/props/props.json');
  for (const name of PROPS) {
    const p = propMeta.props[name];
    if (!p || !p.pivot) continue;
    jobs.push(image(BASE + 'iso/props/' + p.image).then(img => {
      out.props[name] = { img, levels: mipmaps(img, 4), w: p.w, h: p.h, px: p.pivot.x, py: p.pivot.y, ppm: propMeta.pxPerM };
    }));
  }
  let done = 0;
  await Promise.all(jobs.map(j => j.then(() => progress(++done, jobs.length))));
  return out;
}
