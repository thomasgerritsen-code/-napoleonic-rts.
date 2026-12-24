// The island in three.js: ground, sea, sky, trees and buildings.
// One small texture (the fire map) colours the ground and chars the trees, so
// a spreading fire costs no work per tree.
import * as THREE from '../vendor/three.module.min.mjs';
import { SIZE, HALF, GRID, STEP, CELLS, CELL, LAKE, RUNWAY, VILLAGE, clamp, mix, smooth, fbm, rng } from './world.mjs';

export const SUN = new THREE.Vector3(-0.62, 0.42, 0.66).normalize();
const HAZE = new THREE.Color('#e9c9a0'), ZENITH = new THREE.Color('#2f7fb5'), FOG = 0.000135;

// Sky colour in a direction, shared by the dome and the water's reflection.
const SKY = /* glsl */`
  uniform vec3 uSun;
  vec3 skyColor(vec3 d) {
    float up = clamp(d.y, 0.0, 1.0), s = max(dot(d, uSun), 0.0);
    vec3 c = mix(vec3(0.83, 0.62, 0.40), vec3(0.42, 0.63, 0.72), smoothstep(0.0, 0.22, up));
    c = mix(c, vec3(0.055, 0.235, 0.46), smoothstep(0.12, 0.85, up));
    c += vec3(1.0, 0.55, 0.22) * (pow(s, 6.0) * 0.28 + pow(s, 60.0) * 0.5);
    return c;
  }`;
const NOISE = /* glsl */`
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

export function createScene(world, { trees = 15000, detail = true } = {}) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(HAZE, FOG);
  const hemi = new THREE.HemisphereLight('#dfe6ea', '#8a7448', 1.9);
  const sun = new THREE.DirectionalLight('#ffd9a0', 3.2);
  scene.add(hemi, sun, sun.target);

  const time = { value: 0 };
  // r = burnt, g = heat, b = wet; one pixel per forest cell.
  const fireData = new Uint8Array(CELLS * CELLS * 4), fireMap = new THREE.DataTexture(fireData, CELLS, CELLS);
  fireMap.magFilter = fireMap.minFilter = THREE.LinearFilter; fireMap.needsUpdate = true;
  const shared = { uFire: { value: fireMap }, uTime: time };
  let seen = null, seenVersion = -1;
  function updateFire(fire) {
    if (fire === seen && fire.version === seenVersion) return;
    seen = fire; seenVersion = fire.version;
    for (let k = 0; k < CELLS * CELLS; k++) {
      fireData[k * 4] = fire.burnt[k] * 255; fireData[k * 4 + 1] = clamp(fire.heat[k], 0, 1) * 255; fireData[k * 4 + 2] = fire.wet[k] * 255;
    }
    fireMap.needsUpdate = true;
  }

  // --- sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20000, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSun: { value: SUN }, uTime: time },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform float uTime; ${SKY} ${NOISE}
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.07 + 9.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vD), c = skyColor(d);
        if (d.y > 0.02) {
          vec2 p = d.xz / (d.y + 0.14) * 1.7 + uTime * 0.004;
          float n = fbm(p), m = smoothstep(0.52, 0.8, n) * smoothstep(0.02, 0.2, d.y);
          float lit = clamp((n - fbm(p + uSun.xz * 0.16)) * 3.5 + 0.62, 0.0, 1.0);
          c = mix(c, mix(vec3(0.60, 0.56, 0.58), vec3(1.0, 0.90, 0.76), lit), m * 0.85);
        }
        float s = dot(d, uSun);
        c += vec3(1.0, 0.86, 0.6) * smoothstep(0.9992, 0.9997, s) * 3.0;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  // --- ground
  const n = GRID + 1, pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), index = [];
  const C = c => new THREE.Color(c), sand = C('#d9c08a'), dry = C('#b39a55'), grass = C('#8a8f45'), wood = C('#3a4c22'), rock = C('#9a8a78'), high = C('#b9aa97'), bed = C('#5f8f86'), field = C('#c9a94f'), t = new THREE.Color();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = i * STEP - HALF, z = j * STEP - HALF, h = world.H[k], s = world.slope(x, z), v = fbm(x / 160, z / 160, 3);
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    t.copy(dry).lerp(grass, smooth(0.35, 0.65, v));
    const c = world.cellAt(x, z), f = c >= 0 ? world.forest[c] : 0;
    t.lerp(wood, f * 0.85);
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE.r + 60 && f < 0.2) t.lerp(field, 0.5 * smooth(0.5, 0.6, v));
    t.lerp(rock, smooth(0.42, 0.85, s)); t.lerp(high, smooth(330, 460, h) * 0.8);
    const shore = h - world.waterLevel(x, z);
    t.lerp(sand, smooth(7, 2, shore)); t.lerp(bed, smooth(0, -6, shore));
    t.multiplyScalar(0.9 + v * 0.2);
    col[k * 3] = t.r; col[k * 3 + 1] = t.g; col[k * 3 + 2] = t.b;
    if (i < GRID && j < GRID) index.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
  }
  const ground = new THREE.BufferGeometry();
  ground.setAttribute('position', new THREE.BufferAttribute(pos, 3)); ground.setAttribute('color', new THREE.BufferAttribute(col, 3));
  ground.setIndex(index); ground.computeVertexNormals();
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  groundMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW; uniform sampler2D uFire; uniform float uTime; ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float g1 = vnoise(vW.xz * 0.35), g2 = vnoise(vW.xz * 0.045), g3 = vnoise(vW.xz * 1.7);
        diffuseColor.rgb *= 0.78 + 0.22 * g1 + 0.2 * g2 + ${detail ? '0.12 * g3' : '0.06'};
        vec3 fm = texture2D(uFire, (vW.xz + (vec2(g1, g2) - 0.5) * 46.0 + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)}).rgb;
        float ash = smoothstep(0.05, 0.45, fm.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.04, 0.04) + 0.09 * g3 * g1, ash * 0.93);
        diffuseColor.rgb *= 1.0 - 0.4 * fm.b * (1.0 - ash);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float flick = 0.7 + 0.3 * sin(uTime * 5.0 + g1 * 20.0);
        totalEmissiveRadiance += vec3(1.0, 0.25, 0.03) * smoothstep(0.1, 0.7, fm.g) * smoothstep(0.35, 0.8, vnoise(vW.xz * 0.16 + uTime * 0.12)) * flick * 1.6;`);
  };
  const groundMesh = new THREE.Mesh(ground, groundMat); groundMesh.receiveShadow = true; scene.add(groundMesh);

  // --- water: sea and lake share one material
  const depth = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) { const x = (k % n) * STEP - HALF, z = Math.floor(k / n) * STEP - HALF; depth[k] = clamp((world.waterLevel(x, z) - world.H[k]) / 26 * 200 + 55, 0, 255); }
  const depthMap = new THREE.DataTexture(depth, n, n, THREE.RedFormat);
  depthMap.magFilter = depthMap.minFilter = THREE.LinearFilter; depthMap.unpackAlignment = 1; depthMap.needsUpdate = true;
  const shadow = { value: new THREE.Vector4(0, 0, 0, 0) };   // x, z, heading, strength
  const waterMat = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN }, uTime: time, uDepth: { value: depthMap }, uFog: { value: HAZE }, uShadow: shadow },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform float uTime; uniform sampler2D uDepth; uniform vec3 uFog; uniform vec4 uShadow; ${SKY} ${NOISE}
      float wave(vec2 p){ return vnoise(p * 0.11 + uTime * vec2(0.35, 0.2)) + 0.5 * vnoise(p * 0.27 - uTime * vec2(0.3, 0.5)) + 0.25 * vnoise(p * 0.8 + uTime * vec2(0.9, -0.6)); }
      void main(){
        vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
        float e = 1.2, k = 1.0 / (1.0 + dist * 0.0022), w = wave(vW.xz);
        vec3 N = normalize(vec3((w - wave(vW.xz + vec2(e, 0.0))) * k, 1.6, (w - wave(vW.xz + vec2(0.0, e))) * k));
        vec2 uv = ((vW.xz + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)} * ${GRID.toFixed(1)} + 0.5) / ${n.toFixed(1)};
        float inside = step(abs(vW.x), ${HALF.toFixed(1)}) * step(abs(vW.z), ${HALF.toFixed(1)});
        float d = mix(1.0, clamp((texture2D(uDepth, uv).r * 255.0 - 55.0) / 200.0, 0.0, 1.0), inside);
        vec3 deep = mix(vec3(0.10, 0.44, 0.43), vec3(0.012, 0.13, 0.22), smoothstep(0.04, 0.75, d));
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float fres = 0.03 + 0.75 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 c = mix(deep * (0.75 + 0.35 * w), skyColor(R), fres);
        c += vec3(1.0, 0.72, 0.4) * pow(max(dot(R, uSun), 0.0), 180.0) * 2.2;
        float foam = smoothstep(0.10, 0.0, d + 0.05 * sin(uTime * 0.8 + w * 5.0)) * smoothstep(0.45, 0.95, w);
        c = mix(c, vec3(0.92, 0.90, 0.84), foam * 0.8);
        // The plane's shadow, drawn as two bars: fuselage and wing.
        vec2 q = vW.xz - uShadow.xy; float a = uShadow.z; q = vec2(q.x * cos(a) + q.y * sin(a), -q.x * sin(a) + q.y * cos(a));
        float sh = max(smoothstep(1.0, 0.7, max(abs(q.x) / 15.0, abs(q.y + 1.5) / 2.2)), smoothstep(1.0, 0.7, max(abs(q.x) / 1.8, abs(q.y) / 10.5)));
        c *= 1.0 - 0.6 * sh * uShadow.w;
        float f = 1.0 - exp(-dist * dist * ${(FOG * FOG).toExponential(6)});
        gl_FragColor = vec4(mix(c, uFog, f), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000, 24, 24).rotateX(-Math.PI / 2), waterMat); scene.add(sea);
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), waterMat);
  lake.scale.set(LAKE.a * 1.11, 1, LAKE.b * 1.11); lake.position.set(LAKE.x, LAKE.level, LAKE.z); scene.add(lake);

  // --- trees: umbrella pines, cypresses and oaks, in chunks that are culled
  const TREES = [tree([[0, 0.9, 0.5, 0.06, 0]], [[0.62, 0.0, 0.3], [0.78, 0.5, 0.13]]), tree([[0, 0.3, 0.3, 0.05, 0]], [[0.12, 0.14, 0.9]]), tree([[0, 0.5, 0.3, 0.07, 0]], [[0.32, 0.36, 0.62]])];
  const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  treeMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFire; varying float vBurn; varying float vHeat;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 at = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        vec3 fm = texture2D(uFire, (at.xz + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)}).rgb;
        vBurn = smoothstep(0.1, 0.55, fm.r); vHeat = fm.g;
        float leaf = step(0.05, length(position.xz) - 0.02);
        transformed.xz *= 1.0 - 0.72 * vBurn * leaf; transformed.y -= 0.12 * vBurn * leaf * transformed.y;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBurn; varying float vHeat;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.026, 0.025), vBurn * 0.95);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.9, 0.22, 0.03) * vHeat * 0.35;');
  };
  const SPLIT = 9, rand = rng(5), chunks = Array.from({ length: SPLIT * SPLIT * 3 }, () => []);
  let total = 0; for (const f of world.forest) total += f;
  for (let k = 0; k < CELLS * CELLS; k++) {
    const f = world.forest[k]; if (!f) continue;
    let count = f / total * trees; count = Math.floor(count) + (rand() < count % 1 ? 1 : 0);
    const c = world.cellPos(k);
    for (; count > 0; count--) {
      const x = c.x + (rand() - 0.5) * CELL * 1.1, z = c.z + (rand() - 0.5) * CELL * 1.1;
      if (world.surface(x, z).water) continue;
      const kind = rand() < 0.14 ? 1 : rand() < (world.height(x, z) < 130 ? 0.6 : 0.25) ? 0 : 2;
      chunks[(Math.floor((z + HALF) / SIZE * SPLIT) * SPLIT + Math.floor((x + HALF) / SIZE * SPLIT)) * 3 + kind].push([x, world.height(x, z) - 0.6, z, 16 + rand() * 9, rand()]);
    }
  }
  const groves = [], m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
  chunks.forEach((list, i) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(TREES[i % 3], treeMat, list.length);
    list.forEach(([x, y, z, h, r], k) => {
      mesh.setMatrixAt(k, m4.compose(P.set(x, y, z), quat.setFromAxisAngle(Y, r * 6.28), S.set(h * (0.85 + r * 0.3), h, h * (0.85 + r * 0.3))));
      mesh.setColorAt(k, t.setHSL(0.2 + r * 0.06, 0.32 + r * 0.14, 0.62 + ((r * 7.3) % 1) * 0.28));
    });
    mesh.computeBoundingSphere(); scene.add(mesh); groves.push({ mesh, all: list.length });
  });

  buildings(scene, world);

  return {
    scene, sun, shared, time, updateFire, shadow,
    // Far groves are thinned out; you cannot count trees at three kilometres.
    update(camera, plane) {
      sky.position.copy(camera.position);
      for (const g of groves) {
        const d = g.mesh.boundingSphere.center.distanceTo(camera.position);
        g.mesh.count = Math.ceil(g.all * clamp(1.25 - d / 6000, 0.35, 1));
      }
      sun.target.position.copy(plane); sun.position.copy(plane).addScaledVector(SUN, 500);
      sun.target.updateMatrixWorld();
    }
  };
}

// Trunk plus crowns; unit height. Crowns: [bottom, _, radius] or stacked domes.
function tree(trunk, crowns) {
  const parts = [];
  for (const [y, h, , r] of trunk) parts.push([new THREE.CylinderGeometry(r * 0.45, r * 0.6, h, 4, 1, true).translate(0, y + h / 2, 0), '#6b4a34']);
  if (crowns.length === 2) {                                   // umbrella pine: a flat, wide crown
    parts.push([new THREE.SphereGeometry(0.36, 7, 4).scale(1, 0.42, 1).translate(0, 0.86, 0), '#6f8a3c']);
  } else {
    const [b, r, h] = crowns[0];
    parts.push(r < 0.2 ? [new THREE.ConeGeometry(r, h, 5, 2).translate(0, b + h / 2, 0), '#4f6b34'] : [new THREE.IcosahedronGeometry(r, 0).scale(1, 0.95, 1).translate(0, b + r, 0), '#7d8f3f']);
  }
  return merge(parts);
}

// Joins geometries into one, each with its own flat colour.
export function merge(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [geo, color] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo; c.set(color);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

function roof(w, d, h) {
  const a = w / 2 + 0.7, b = d / 2 + 0.7, g = new THREE.BufferGeometry();
  const v = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b], [-a, h, 0], [a, h, 0]], f = [3, 2, 5, 3, 5, 4, 1, 0, 4, 1, 4, 5, 0, 3, 4, 2, 1, 5];
  g.setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap(i => v[i]), 3)); g.computeVertexNormals(); return g;
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

function buildings(scene, world) {
  const parts = [], walls = ['#efdcb8', '#e8c793', '#f3e6cf', '#dca878'];
  const put = (geo, color, x, y, z, rot = 0) => parts.push([geo.rotateY(rot).translate(x, y, z), color]);
  for (const h of world.houses) {
    const wall = walls[Math.floor(h.tone * 4)];
    put(box(h.w, h.h + 3, h.d, 0, -3), wall, h.x, h.y, h.z, h.rot);
    put(roof(h.w, h.d, 3.2).translate(0, h.h, 0), h.tone > 0.5 ? '#b5532f' : '#c4683c', h.x, h.y, h.z, h.rot);
    for (const s of [-1, 1]) for (const o of [-0.28, 0.28]) put(box(1.3, 1.9, 0.2, h.w * o, h.h * 0.45, s * (h.d / 2 + 0.05)), '#3d5a63', h.x, h.y, h.z, h.rot);
    put(box(1.2, 2.6, 1.2, h.w * 0.3, h.h + 1.4, h.d * 0.15), '#d9c2a0', h.x, h.y, h.z, h.rot);
  }
  // The church on the square.
  const cy = world.height(VILLAGE.x, VILLAGE.z);
  put(box(13, 13, 26, 0, -2), '#f1e3c8', VILLAGE.x, cy, VILLAGE.z, 0.3);
  put(roof(26, 13, 5).rotateY(Math.PI / 2).translate(0, 11, 0), '#a94c2c', VILLAGE.x, cy, VILLAGE.z, 0.3);
  put(box(7, 28, 7, 0, -2, -16), '#ead7b4', VILLAGE.x, cy, VILLAGE.z, 0.3);
  put(new THREE.ConeGeometry(5.6, 9, 4).rotateY(Math.PI / 4).translate(0, 30.4, -16), '#a94c2c', VILLAGE.x, cy, VILLAGE.z, 0.3);

  // Airfield: runway, markings, apron, hangar, tower, windsock pole.
  const { x, z, h, len, wid } = RUNWAY, flat = (w, d, dx, dz, up, color) => put(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), color, x + dx, h + up, z + dz);
  flat(len, wid, 0, 0, 0.12, '#55555a'); flat(190, 90, 330, -85, 0.1, '#6a6966');
  for (let i = -12; i <= 12; i++) flat(24, 1.4, i * 48, 0, 0.2, '#f2efe6');
  for (const e of [-1, 1]) { for (let i = -4; i <= 4; i++) if (i) flat(34, 2.4, e * (len / 2 - 26), i * 4.2, 0.2, '#f2efe6'); flat(len, 0.7, 0, e * (wid / 2 - 1.5), 0.2, '#f2efe6'); }
  for (const dx of [290, 372]) {
    put(box(58, 12, 40), '#d8d3c5', x + dx, h, z - 150);
    put(new THREE.CylinderGeometry(20.5, 20.5, 60, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2 + Math.PI / 2).scale(1, 0.45, 1).translate(0, 12, 0), '#c8362a', x + dx, h, z - 150);
    put(box(42, 10, 0.6, 0, 0, 20.2), '#46545c', x + dx, h, z - 150);
  }
  put(box(9, 19, 9), '#efe9da', x + 210, h, z - 120); put(box(13, 5, 13, 0, 19), '#2f5c70', x + 210, h, z - 120); put(box(14.5, 1, 14.5, 0, 24), '#c8362a', x + 210, h, z - 120);
  const mesh = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
}
