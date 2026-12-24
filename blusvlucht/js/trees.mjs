// The woods. Far trees are pictures of a Blender tree from 24 sides, lit here;
// near ones are meshes. Both swap at the same distance, tree by tree.
import * as THREE from '../vendor/three.module.min.mjs';
import { SIZE, HALF } from './world.mjs';
import { plant, DEAD, SHRUB, KINDS } from './foliage.mjs';
import { mesh } from './assets.mjs';
import COARSE from '../assets/trees.mjs';
import { NOISE, CLOUDSHADE, SHADOW } from './shade.mjs';

const SPLIT = 10, BUCKET = 90, NB = Math.ceil(SIZE / BUCKET);
const COMMON = /* glsl */`
  uniform sampler2D uFire, uLight; uniform vec4 uNear; uniform float uTime;
  uniform vec3 uSun, uSunCol, uSkyCol, uGroundCol;
  // No two trees are quite the same green.
  vec3 leafTint(float r) { return (0.68 + 0.46 * fract(r * 5.3)) * mix(vec3(1.16, 1.02, 0.84), vec3(0.80, 0.96, 1.05), fract(r * 9.7)); }
  ${NOISE} ${CLOUDSHADE}
  // The fire at a tree: how scorched it is, and how much of its crown stands in flames.
  vec2 blaze(vec4 fm, float r) { float past = (fm.a - 0.5) * 120.0 + (fract(r * 29.3) - 0.5) * 12.0, wood = smoothstep(0.0, 0.05, max(fm.r, fm.g)); return wood * vec2(smoothstep(-14.0, 2.0, past), smoothstep(-2.0, 5.0, past) * smoothstep(42.0, 18.0, past) * smoothstep(0.1, 0.4, fm.g)); }
  // Every tree has its own width, and half of them are mirrored.
  vec3 build(float r) { float w = 0.84 + 0.32 * fract(r * 41.3); return vec3(fract(r * 7.9) > 0.5 ? w : -w, 1.0, w); }
  vec2 mapUv(vec2 p) { return (p + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)}; }`;
const LIGHT = /* glsl */`
  varying vec3 vSpot;   // sun here, heat, burnt
  varying vec3 vTint;
  varying vec2 vBlaze;
  vec3 scorch(vec3 c) { return mix(c, vec3(0.17, 0.085, 0.03) * (0.5 + dot(c, vec3(4.0))), vBlaze.x * 0.8); }
  // Fire that licks through the crown.
  vec3 lick(vec2 p) { float f = vnoise(p * 1.1 - vec2(0.0, uTime * 3.2)) * 0.65 + vnoise(p * 2.9 - vec2(0.0, uTime * 5.5)) * 0.35; return vBlaze.y * smoothstep(0.42, 0.75, f) * mix(vec3(1.0, 0.20, 0.02), vec3(1.0, 0.60, 0.16), smoothstep(0.55, 0.85, f)) * 2.6; }
  vec3 shade(vec3 albedo, vec3 n, vec3 toEye, float open) {
    float wrap = clamp((dot(n, uSun) + 0.25) / 1.25, 0.0, 1.0), through = pow(max(dot(-toEye, uSun), 0.0), 3.0) * 0.5;
    vec3 c = albedo * (uSunCol * (wrap * 1.25 + through) * min(1.0, vSpot.x * 2.6) * open + mix(uGroundCol, uSkyCol, n.y * 0.5 + 0.5));
    return c + vec3(1.0, 0.24, 0.03) * vSpot.y * (0.12 + 0.3 * clamp(-n.y + 0.3, 0.0, 1.0));
  }`;
const FOG = '#include <fog_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>';

export function createTrees(scene, world, art, shared, { share = 1, near = 300, fine = false, models = COARSE, smooth = true } = {}) {
  const all = plant(world), list = all.slice(0, Math.floor(all.length * share)), group = new THREE.Group(); scene.add(group);
  const uNear = shared.uNear, PX = fine ? '256.0' : '128.0', EDGE = smooth ? '0.06' : '0.5';
  const uniforms = { ...shared, uTrees: { value: art.trees }, uNormals: { value: art['trees-n'] }, uLeaves: { value: art.leaves }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) };

  // --- far: one camera-facing quad per tree
  const far = new THREE.ShaderMaterial({
    fog: true, alphaToCoverage: smooth, uniforms,
    vertexShader: `attribute vec2 corner; attribute vec4 at; attribute vec2 kind; varying float vFlip; varying vec2 vUv, vCell; varying vec3 vRight, vUp, vEye; varying float vTurn; varying vec3 vSpot; varying vec3 vTint; varying vec2 vBlaze;
      ${COMMON}
      #include <fog_pars_vertex>
      void main(){
        float h = at.w, r = kind.x, k = kind.y, turn = r * 6.2832;
        vec4 fm = texture2D(uFire, mapUv(at.xz)); vec3 lm = texture2D(uLight, mapUv(at.xz)).rgb;
        float burnt = smoothstep(0.12, 0.3, fm.r - fract(r * 13.7) * 0.3);
        vec3 mid = at.xyz + vec3(0.0, h * 0.5, 0.0), eye = normalize(cameraPosition - mid);
        bool gone = distance(at.xyz, uNear.xyz) < uNear.w - fract(r * 31.7) * 40.0;
        if (k > ${SHRUB - 0.5}) h *= 1.0 - 0.75 * burnt; else if (burnt > 0.5) k = ${DEAD}.0;
        vec3 own = build(r); float az = (atan(eye.x, eye.z) - turn) * sign(own.x) / 6.2832 * 8.0 + (fract(r * 17.3) - 0.5) * 0.9, el = degrees(asin(clamp(eye.y, -1.0, 1.0))) + (fract(r * 23.9) - 0.5) * 9.0;
        vec2 cell = vec2(mod(floor(az + 0.5), 8.0) + mod(k, 2.0) * 8.0, floor(k * 0.5 + 0.01) * 3.0 + (el < 20.0 ? 0.0 : el < 47.0 ? 1.0 : 2.0));
        vRight = normalize(cross(vec3(0.0, 1.0, 0.0), eye) + vec3(1e-5, 0.0, 0.0)); vUp = cross(eye, vRight); vEye = eye;
        vec3 p = mid + (vRight * corner.x * own.z + vUp * corner.y) * h * 0.62;
        vUv = vec2(corner.x * sign(own.x), -corner.y) * 0.5 + 0.5; vFlip = sign(own.x); vCell = cell; vTurn = turn;
        vSpot = vec3(lm.b * cloudShade(at.xz), fm.g, burnt); vTint = leafTint(r); vBlaze = blaze(fm, r);
        vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `varying float vFlip; varying vec2 vUv, vCell; varying vec3 vRight, vUp, vEye; varying float vTurn; uniform sampler2D uTrees, uNormals;
      ${COMMON} ${LIGHT}
      #include <fog_pars_fragment>
      void main(){
        vec2 px = fwidth(vUv) * ${PX}; float lod = clamp(log2(max(px.x, px.y)) - 0.4, 0.0, ${fine ? '5.0' : '4.0'}), m = 0.5 * exp2(lod) / ${PX};
        vec2 uv = (vCell + clamp(vUv, m, 1.0 - m)) / vec2(16.0, 9.0); vec4 t = textureLod(uTrees, uv, lod);
        float cover = t.a * (1.0 + lod * 0.32); cover = clamp((cover - 0.5) / max(fwidth(cover), 0.05) + 0.5, 0.0, 1.0); if (cover < ${EDGE}) discard;
        vec3 b = textureLod(uNormals, uv, lod).rgb * 2.0 - 1.0, n = vec3(b.x * vFlip, b.z, -b.y); float c = cos(vTurn), s = sin(vTurn);
        n = normalize(vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c));
        vec3 a = scorch(t.rgb * vTint); a = mix(a, vec3(0.03, 0.027, 0.025), vSpot.z * 0.9);
        gl_FragColor = vec4(shade(a, n, vEye, 1.0) + lick(vUv * vec2(9.0, -9.0) + vTurn * 7.0), cover);
        ${FOG}
      }`
  });
  const quad = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), cells = Array.from({ length: SPLIT * SPLIT }, () => []), buckets = Array.from({ length: NB * NB }, () => []);
  for (const t of list) {
    cells[Math.floor((t[2] + HALF) / SIZE * SPLIT) * SPLIT + Math.floor((t[0] + HALF) / SIZE * SPLIT)]?.push(t);
    buckets[Math.floor((t[2] + HALF) / BUCKET) * NB + Math.floor((t[0] + HALF) / BUCKET)]?.push(t);
  }
  const chunks = [];
  for (const c of cells) {
    if (!c.length) continue;
    const g = new THREE.InstancedBufferGeometry(), at = new Float32Array(c.length * 4), kind = new Float32Array(c.length * 2), box = new THREE.Box3();
    c.forEach((t, i) => { at.set(t.slice(0, 4), i * 4); kind.set([t[4], t[5]], i * 2); box.expandByPoint(new THREE.Vector3(t[0], t[1] + 10, t[2])); });
    g.setAttribute('corner', new THREE.BufferAttribute(quad, 2)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 2));
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 25; g.instanceCount = c.length;
    const m = new THREE.Mesh(g, far); group.add(m); chunks.push({ g, m, n: c.length, s: g.boundingSphere });
  }

  // --- near: meshes, gathered again whenever the camera has moved a bit
  const close = new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, alphaToCoverage: smooth, uniforms,
    vertexShader: `attribute vec4 at; attribute float turn; attribute vec4 color; varying vec3 vAt; varying vec2 vUv; varying vec3 vN, vEye; varying vec4 vC; varying vec3 vSpot; varying vec3 vTint; varying vec2 vBlaze;
      ${COMMON}
      #include <fog_pars_vertex>
      void main(){
        float a = turn * 6.2832, c = cos(a), s = sin(a); mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
        vec4 fm = texture2D(uFire, mapUv(at.xz)); vec3 lm = texture2D(uLight, mapUv(at.xz)).rgb; float burnt = smoothstep(0.12, 0.3, fm.r - fract(turn * 13.7) * 0.3);
        vec3 own = build(turn), p = at.xyz + R * (position * own) * at.w; float sway = position.y * position.y * at.w * 0.012; p.xz += sway * vec2(sin(uTime * 1.7 + at.x), cos(uTime * 1.3 + at.z));
        vAt = p; vN = R * (normal * vec3(sign(own.x), 1.0, 1.0)); vUv = uv; vC = color; vEye = normalize(cameraPosition - p); vSpot = vec3(lm.b * cloudShade(at.xz), fm.g, burnt); vTint = leafTint(turn); vBlaze = blaze(fm, turn);
        vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vEye, vAt; varying vec4 vC; uniform sampler2D uLeaves;
      ${COMMON} ${LIGHT} ${SHADOW}
      #include <fog_pars_fragment>
      void main(){
        vec3 a = vC.rgb; float cover = 1.0; if (vC.a > 0.5) { vec4 t = texture2D(uLeaves, vUv); cover = clamp((t.a - 0.42) / max(fwidth(t.a), 0.05) + 0.5, 0.0, 1.0); if (cover < ${EDGE}) discard; a = t.rgb * vC.rgb * vTint * mix(0.62, 1.75, smoothstep(0.02, 0.17, dot(t.rgb, vec3(0.333)))); a = scorch(a); }
        else { float bark = vnoise(vec2(vUv.x * 17.0, vUv.y * 62.0)) * 0.55 + vnoise(vec2(vUv.x * 41.0, vUv.y * 190.0)) * 0.45; a *= mix(0.34, 1.08, smoothstep(0.28, 0.66, bark)); }
        a = mix(a, vec3(0.03, 0.027, 0.025), vSpot.z * 0.9);
        gl_FragColor = vec4(shade(a, normalize(vN), vEye, mix(vC.a > 0.5 ? 0.48 : 0.12, 1.0, sunShadow(vAt))) + lick(vec2(vAt.x + vAt.z, vAt.y) * 0.55), cover);
        ${FOG}
      }`
  });
  // The same trees as the sun sees them.
  const cast = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms,
    vertexShader: `attribute vec4 at; attribute float turn; attribute vec4 color; varying vec2 vUv; varying float vLeaf; ${COMMON}
      void main(){ float a = turn * 6.2832, c = cos(a), s = sin(a); vec3 p = at.xyz + mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c) * (position * build(turn)) * at.w; float sway = position.y * position.y * at.w * 0.012; p.xz += sway * vec2(sin(uTime * 1.7 + at.x), cos(uTime * 1.3 + at.z));
        vUv = uv; vLeaf = color.a; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vUv; varying float vLeaf; uniform sampler2D uLeaves;
      #include <packing>
      void main(){ if (vLeaf > 0.5 && texture2D(uLeaves, vUv).a < 0.45) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }`
  });
  const MAX = 1800, meshes = KINDS.map(k => {
    const base = mesh(models[k]), g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const a of ['position', 'normal', 'uv', 'color']) g.setAttribute(a, base.attributes[a]);
    const at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), turn = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); at.setUsage(THREE.DynamicDrawUsage); turn.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('at', at); g.setAttribute('turn', turn); g.instanceCount = 0;
    const m = new THREE.Mesh(g, close); m.frustumCulled = false; m.renderOrder = -2; m.castShadow = shared.uOwn.value > 0; m.customDepthMaterial = cast; group.add(m); return { g, at, turn, m, n: 0 };
  });
  let version = -1; const spot = new THREE.Vector3(0, 1e6, 0);
  function gather(p, fire) {
    if (p.distanceTo(spot) < 12 && version === (fire?.version ?? 0)) return;
    spot.copy(p); version = fire?.version ?? 0; uNear.value.set(p.x, p.y, p.z, near); for (const m of meshes) m.n = 0;
    const a = v => Math.max(0, Math.min(NB - 1, Math.floor((v + HALF) / BUCKET)));
    for (let j = a(p.z - near); j <= a(p.z + near); j++) for (let i = a(p.x - near); i <= a(p.x + near); i++) for (const t of buckets[j * NB + i]) {
      if (Math.hypot(t[0] - p.x, t[1] - p.y, t[2] - p.z) >= near - (t[4] * 31.7 % 1) * 40) continue;
      const k = world.cellAt(t[0], t[2]), b = k >= 0 && fire ? fire.burnt[k] - (t[4] * 13.7 % 1) * 0.3 : 0, m = meshes[b > 0.21 && t[5] !== SHRUB ? DEAD : t[5]];
      if (m.n < MAX) { m.at.setXYZW(m.n, t[0], t[1], t[2], t[3] * (t[5] === SHRUB && b > 0.21 ? 0.3 : 1)); m.turn.setX(m.n++, t[4]); }
    }
    for (const m of meshes) { m.g.instanceCount = m.n; m.m.visible = m.n > 0; m.at.needsUpdate = m.turn.needsUpdate = true; }
  }
  let part = 1, wasOwn = shared.uOwn.value;
  return {
    // A device that cannot keep up draws fewer far trees; false when it is at the minimum.
    thin() { if (part < 0.35) return false; part *= 0.7; return true; },
    update(camera, fire) {
      if (wasOwn !== shared.uOwn.value) { wasOwn = shared.uOwn.value; for (const m of meshes) m.m.castShadow = wasOwn > 0; }
      gather(camera.position, fire);
      // Nearest chunks first, so that they hide what need not be drawn behind them.
      // Far woods are thinned out; you cannot count trees at four kilometres.
      for (const c of chunks) { const d = c.s.center.distanceTo(camera.position) - c.s.radius; c.m.renderOrder = -1 + d * 1e-5; c.g.instanceCount = Math.ceil(c.n * part * Math.max(0.4, Math.min(1, 1.3 - d / 6000))); }
    }
  };
}
