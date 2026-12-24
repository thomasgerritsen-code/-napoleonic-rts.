// Smoke, flames, water and sparks. Fire and smoke live in the vertex shader:
// a puff's place follows from its cell, its seed and the clock.
import * as THREE from '../vendor/three.module.min.mjs';
import { clamp } from './world.mjs';

const QUAD = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);
const NOISE = /* glsl */`
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

function sprites(max, attrs, material) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('corner', new THREE.BufferAttribute(QUAD, 2)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3));
  const arr = {};
  for (const [name, size] of Object.entries(attrs)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); arr[name] = a; }
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false;
  return { mesh, g, arr, max };
}

export function createEffects(scene, time, { smoke: SMOKE = 700, flames: FLAMES = 900, pool: POOL = 900 } = {}) {
  const wind = { value: new THREE.Vector2() };
  const smoke = sprites(SMOKE, { base: 4, seed: 2 }, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uTime: time, uWind: wind },
    vertexShader: `attribute vec2 corner; attribute vec4 base; attribute vec2 seed; uniform float uTime; uniform vec2 uWind; varying vec2 vC; varying float vAge, vH, vS;
      void main(){
        float life = 20.0 + seed.y * 10.0, age = fract(uTime / life + seed.x), t = age * life;
        vec3 p = base.xyz + vec3((fract(seed.x * 57.0) - 0.5) * 44.0, 8.0, (fract(seed.y * 91.0) - 0.5) * 44.0);
        p.y += t * (11.0 - age * 4.0) * (0.6 + 0.5 * base.w);
        p.xz += uWind * t * (0.5 + 0.6 * age) + vec2(sin(t * 0.3 + seed.x * 40.0), cos(t * 0.25 + seed.y * 40.0)) * 9.0 * age;
        float size = (17.0 + 110.0 * pow(age, 0.75)) * (0.75 + 0.45 * base.w);
        vC = corner; vAge = age; vH = base.w; vS = seed.x * 17.0;
        float a = (seed.x - 0.5) * 3.0 + t * 0.03; vec2 c = mat2(cos(a), sin(a), -sin(a), cos(a)) * corner;
        vec4 v = viewMatrix * vec4(p, 1.0); v.xy += c * size; gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `varying vec2 vC; varying float vAge, vH, vS; ${NOISE}
      void main(){
        float r = length(vC); if (r > 1.0) discard;
        float n = vnoise(vC * 2.2 + vS) * 0.65 + vnoise(vC * 5.0 + vS * 2.0) * 0.35;
        float a = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.9) * smoothstep(0.0, 0.06, vAge) * pow(1.0 - vAge, 1.3) * 0.62 * min(1.0, vH * 1.6);
        vec3 c = mix(vec3(0.055, 0.045, 0.04), vec3(0.40, 0.33, 0.28), clamp(vAge * 1.5 + (n - 0.4) * 0.5 + vC.y * 0.12, 0.0, 1.0));
        c = mix(c, vec3(0.9, 0.22, 0.03), smoothstep(0.13, 0.0, vAge) * 0.7);
        gl_FragColor = vec4(c, a);
        #include <colorspace_fragment>
      }`
  }));
  const flames = sprites(FLAMES, { base: 4, seed: 2 }, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: time, uWind: wind },
    vertexShader: `attribute vec2 corner; attribute vec4 base; attribute vec2 seed; uniform float uTime; uniform vec2 uWind; varying vec2 vC; varying float vS, vH;
      void main(){
        float h = base.w * (0.65 + 0.5 * seed.y) * (0.85 + 0.15 * sin(uTime * 7.0 + seed.x * 50.0));
        vec2 size = vec2(17.0, 24.0) * h;
        vec3 p = base.xyz; float up = corner.y * 0.5 + 0.5;
        p.xz += uWind * up * up * 1.6 * h; p.y += size.y * corner.y + size.y * 0.7;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        p += right * corner.x * size.x; vC = corner; vS = seed.x * 31.0; vH = h;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `varying vec2 vC; varying float vS, vH; uniform float uTime; ${NOISE}
      void main(){
        float y = vC.y * 0.5 + 0.5, x = vC.x + (vnoise(vec2(vS, y * 3.0 - uTime * 2.2)) - 0.5) * 0.9 * y;
        float n = vnoise(vec2(x * 2.6 + vS, y * 2.4 - uTime * 2.4 + vS)) * 0.6 + vnoise(vec2(x * 6.0 - vS, y * 5.0 - uTime * 4.2)) * 0.4;
        float body = 1.0 - length(vec2(x * (1.0 + y * 1.6), (y - 0.3) * 1.45));
        float f = smoothstep(0.0, 0.55, body + (n - 0.55) * 0.9) * smoothstep(0.0, 0.3, y);
        if (f < 0.01) discard;
        vec3 c = mix(vec3(0.85, 0.13, 0.01), vec3(1.0, 0.46, 0.05), smoothstep(0.1, 0.6, f));
        c = mix(c, vec3(1.0, 0.84, 0.42), smoothstep(0.7, 1.0, f) * (1.0 - y));
        gl_FragColor = vec4(c * f * 0.72, f * 0.72);
      }`
  }));
  // Loose puffs with a life of their own: water, spray, steam, sparks.
  const pool = sprites(POOL, { base: 4, tint: 4 }, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute vec2 corner; attribute vec4 base; attribute vec4 tint; varying vec2 vC; varying vec4 vT; varying float vS;
      void main(){ vC = corner; vT = tint; vS = base.x * 0.37 + base.z * 0.11; vec4 v = viewMatrix * vec4(base.xyz, 1.0); v.xy += corner * base.w; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec2 vC; varying vec4 vT; ${NOISE}
      void main(){ float r = length(vC); if (r > 1.0) discard; float n = vnoise(vC * 3.0 + vT.a * 9.0);
        gl_FragColor = vec4(vT.rgb, vT.a * smoothstep(1.0, 0.15, r + (n - 0.5) * 0.7));
        #include <colorspace_fragment>
      }`
  }));
  smoke.mesh.renderOrder = 3; flames.mesh.renderOrder = 4; pool.mesh.renderOrder = 5;
  scene.add(smoke.mesh, flames.mesh, pool.mesh);

  const puffs = [];
  function puff(p, v, o) { if (puffs.length >= POOL) puffs.shift(); puffs.push({ x: p[0], y: p[1], z: p[2], vx: v[0], vy: v[1], vz: v[2], age: 0, life: 1.5, size: 3, grow: 6, g: 4, drag: 1, alpha: 0.6, r: 0.93, gr: 0.96, b: 1, floor: -99, ...o }); }
  const rnd = s => (Math.random() - 0.5) * s;

  let version = -1, last = null;
  const order = (a, b) => a.d - b.d;
  return {
    puff, rnd,
    setWind(w) { wind.value.set(w.x, w.z); },
    fire(fire, world, houses, eye) {
      if (last !== fire) { last = fire; version = -1; }
      if (version === fire.version) return; version = fire.version;
      const list = [];
      for (const k of fire.burning) { const p = world.cellPos(k); list.push({ k, x: p.x, z: p.z, y: world.height(p.x, p.z), h: fire.heat[k], d: Math.hypot(p.x - eye.x, p.z - eye.z) }); }
      for (const h of houses) if (!h.lost ? h.damage > 0.35 : true) list.push({ k: h.x * 7.7, x: h.x, z: h.z, y: h.y, h: h.lost ? 0.35 : h.damage * 0.6, d: 0, house: true });
      list.sort(order);
      const perS = clamp(Math.floor(SMOKE / Math.max(1, list.length)), 3, 14), perF = clamp(Math.floor(FLAMES / Math.max(1, list.length)), 3, 9);
      let i = 0, j = 0;
      const frac = v => v - Math.floor(v);
      for (const c of list) {
        for (let q = 0; q < perS && i < SMOKE; q++, i++) { smoke.arr.base.setXYZW(i, c.x, c.y, c.z, c.h); smoke.arr.seed.setXY(i, frac(c.k * 0.618 + q / perS), frac(c.k * 0.377 + q * 0.271)); }
        const spread = c.house ? 9 : 62;
        for (let q = 0; q < perF && j < FLAMES; q++, j++) {
          const a = frac(c.k * 0.618 + q * 0.7548), b = frac(c.k * 0.377 + q * 0.5698), x = c.x + (a - 0.5) * spread, z = c.z + (b - 0.5) * spread;
          flames.arr.base.setXYZW(j, x, (c.house ? c.y + 3 : world.height(x, z)), z, c.h * (c.house ? 0.55 : 1)); flames.arr.seed.setXY(j, a, b);
        }
      }
      smoke.g.instanceCount = i; flames.g.instanceCount = j;
      for (const s of [smoke, flames]) for (const a of Object.values(s.arr)) a.needsUpdate = true;
    },
    step(dt) {
      let i = 0;
      for (let k = puffs.length - 1; k >= 0; k--) {
        const o = puffs[k]; o.age += dt;
        if (o.age > o.life) { puffs[k] = puffs[puffs.length - 1]; puffs.pop(); continue; }
        const d = Math.exp(-o.drag * dt); o.vx *= d; o.vz *= d; o.vy = o.vy * d - o.g * dt;
        o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; if (o.y < o.floor) { o.y = o.floor; o.vy = 0; }
        o.size += o.grow * dt;
      }
      for (const o of puffs) {
        const f = o.age / o.life;
        pool.arr.base.setXYZW(i, o.x, o.y, o.z, o.size); pool.arr.tint.setXYZW(i, o.r, o.gr, o.b, o.alpha * Math.min(1, f * 8) * (1 - f)); i++;
      }
      pool.g.instanceCount = i; pool.arr.base.needsUpdate = pool.arr.tint.needsUpdate = true;
    },
    clear() { puffs.length = 0; version = -1; },
    water(s, dt) {                                             // the falling load
      const n = Math.ceil(dt * 170);
      for (let i = 0; i < n; i++) { const b = Math.random() * dt; puff([s.p[0] + rnd(2.4) - s.v[0] * b, s.p[1] - 2 + rnd(1), s.p[2] + rnd(2.4) - s.v[2] * b], [s.v[0] * (0.72 + Math.random() * 0.25) + rnd(7), s.v[1] - 3 - Math.random() * 6, s.v[2] * (0.72 + Math.random() * 0.25) + rnd(7)], { life: 2.4 + Math.random() * 1.6, size: 1.3, grow: 5, g: 7.5, drag: 0.55, alpha: 0.4 }); }
    },
    splash(e) {
      for (let i = 0; i < 7; i++) puff([e.x + rnd(50), e.y + 5, e.z + rnd(50)], [rnd(12), 5 + Math.random() * 9, rnd(12)], e.hit > 0
        ? { life: 5 + Math.random() * 3, size: 9, grow: 8, g: -1.2, drag: 0.7, alpha: 0.5, r: 0.95, gr: 0.93, b: 0.9 } : { life: 1.6, size: 6, grow: 9, g: 5, alpha: 0.4 });
    },
    wake(s, level) {
      const k = Math.min(1, s.speed / 45), R = [Math.cos(s.heading), Math.sin(s.heading)];
      for (const side of [-1, 1]) for (let i = 0; i < 2; i++) puff([s.p[0] + R[0] * side * 1.6 + rnd(2), level + 0.4, s.p[2] + R[1] * side * 1.6 + rnd(2)],
        [s.v[0] * 0.45 + R[0] * side * (8 + Math.random() * 9) * k, (3 + Math.random() * 6) * k, s.v[2] * 0.45 + R[1] * side * (8 + Math.random() * 9) * k], { life: 1.1 + Math.random() * 0.8, size: 0.9, grow: 4.5, g: 9, drag: 0.8, alpha: 0.6 * k, floor: level });
    },
    crash(s) {
      const wet = s.crashed === 'water';
      for (let i = 0; i < 90; i++) { const hot = !wet && i < 45; puff([s.p[0] + rnd(8), s.p[1] + 2, s.p[2] + rnd(8)], [s.v[0] * 0.25 + rnd(46), Math.random() * 34, s.v[2] * 0.25 + rnd(46)],
        wet ? { life: 2.5, size: 3, grow: 9, g: 12, alpha: 0.8 } : hot ? { life: 1.3 + Math.random(), size: 4, grow: 9, g: -2, drag: 2, alpha: 0.9, r: 1, gr: 0.5, b: 0.12 } : { life: 5 + Math.random() * 3, size: 6, grow: 7, g: -3, drag: 1.4, alpha: 0.7, r: 0.12, gr: 0.11, b: 0.11 }); }
    }
  };
}
