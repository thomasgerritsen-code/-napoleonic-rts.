// Grass round the camera. The clumps live on a square that wraps along with the
// camera; the shader puts each on the ground and drops those on sand or tarmac.
import * as THREE from '../vendor/three.module.min.mjs';
import { GRID, SIZE, HALF, RUNWAY, VILLAGE, rng } from './world.mjs';
import { NOISE, CLOUDSHADE, SHADOW, MAP_UV } from './shade.mjs';

export function createGrass(scene, world, art, shared, { count = 16000, reach = 85 } = {}) {
  const n = GRID + 1, heights = new THREE.DataTexture(new Float32Array(world.H), n, n, THREE.RedFormat, THREE.FloatType); heights.needsUpdate = true;
  const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(count * 4), r = rng(77); for (let i = 0; i < seed.length; i++) seed[i] = r();
  // Two crossed cards per clump.
  const c = [], idx = []; for (const a of [0, 1]) { const k = c.length / 3; c.push(-1, 0, a, 1, 0, a, 1, 1, a, -1, 1, a); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, alphaToCoverage: true,
    uniforms: { ...shared, uHeights: { value: heights }, uGrass: { value: art.grass }, uGround: { value: art.ground }, uCentre: { value: new THREE.Vector3() }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
    vertexShader: `attribute vec4 seed; uniform sampler2D uHeights, uGround, uLight, uFire; uniform vec3 uCentre; uniform float uTime; varying vec2 vUv; varying vec3 vTone, vWorld; varying float vSun; ${NOISE} ${CLOUDSHADE} ${MAP_UV}
      #include <fog_pars_vertex>
      float tall(vec2 p) { vec2 g = mapUv(p) * ${GRID.toFixed(1)}; ivec2 i = ivec2(floor(g)); vec2 f = fract(g);
        float a = texelFetch(uHeights, i, 0).r, b = texelFetch(uHeights, i + ivec2(1, 0), 0).r, c = texelFetch(uHeights, i + ivec2(0, 1), 0).r, d = texelFetch(uHeights, i + ivec2(1, 1), 0).r;
        return f.x + f.y < 1.0 ? a + (b - a) * f.x + (c - a) * f.y : d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y); }
      void main(){
        float R = ${reach.toFixed(1)}; vec2 p = uCentre.xz + mod(seed.xy * 2.0 * R - uCentre.xz, 2.0 * R) - R; float y = tall(p), d = length(vec3(p.x, y, p.y) - uCentre);
        vec3 base = texture2D(uGround, mapUv(p)).rgb, fm = texture2D(uFire, mapUv(p)).rgb, lm = texture2D(uLight, mapUv(p)).rgb; float steep = abs(tall(p + vec2(3.0, 0.0)) - y) + abs(tall(p + vec2(0.0, 3.0)) - y);
        bool bare = dot(base, vec3(0.333)) > 0.36 || steep > 3.2 || y < 3.0 || fm.r > 0.15 || base.b > base.g * 0.72
          || abs(p.x - ${RUNWAY.x.toFixed(1)}) < ${(RUNWAY.len / 2 + 6).toFixed(1)} && abs(p.y - ${RUNWAY.z.toFixed(1)}) < ${(RUNWAY.wid / 2 + 2).toFixed(1)} || abs(p.x - ${(RUNWAY.x + 310).toFixed(1)}) < 125.0 && abs(p.y - ${(RUNWAY.z - 95).toFixed(1)}) < 85.0 || distance(p, vec2(${VILLAGE.x.toFixed(1)}, ${VILLAGE.z.toFixed(1)})) < 36.0;
        float grow = smoothstep(R, R * 0.6, d) * (bare ? 0.0 : 1.0) * (0.4 + 0.65 * seed.w * seed.w) * mix(0.5, 1.3, vnoise(p * 0.09)), a = seed.z * 6.2832 + position.z * 1.5708;
        vec3 w = vec3(p.x, y - 0.06, p.y) + vec3(cos(a) * position.x * 0.7, position.y * 1.05, sin(a) * position.x * 0.7) * grow; w.xz += position.y * position.y * grow * 0.16 * vec2(sin(uTime * 2.3 + p.x * 0.4), cos(uTime * 1.9 + p.y * 0.35));
        float kind = base.g > base.r * 0.96 ? 2.0 + floor(seed.w * 1.99) : floor(seed.w * 1.99) + (seed.z > 0.8 ? 2.0 : 0.0);
        vUv = vec2((kind + position.x * 0.49 + 0.5) / 4.0, 1.0 - position.y * 0.98); vTone = base; vWorld = w; vSun = mix(lm.r, lm.b, 0.6) * 2.0 * cloudShade(p);
        vec4 mvPosition = viewMatrix * vec4(w, 1.0); gl_Position = grow < 0.05 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vTone, vWorld; varying float vSun; uniform sampler2D uGrass; uniform vec3 uSunCol, uSkyCol; ${SHADOW}
      #include <fog_pars_fragment>
      void main(){ vec4 t = texture2D(uGrass, vUv); float a = clamp((t.a - 0.4) / max(fwidth(t.a), 0.001) + 0.5, 0.0, 1.0); if (a < 0.05) discard;
        vec3 c = mix(t.rgb * 0.7, vTone * 1.1, 0.55) * (uSunCol * vSun * sunShadow(vWorld) * 0.85 + uSkyCol * 0.8) * (0.55 + 0.6 * (1.0 - vUv.y));
        gl_FragColor = vec4(c, a);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = -1.5; scene.add(mesh);
  return { mesh, on: true, update(camera) { mat.uniforms.uCentre.value.copy(camera.position); const p = camera.position; mesh.visible = this.on && Math.abs(p.x) < HALF - reach && Math.abs(p.z) < SIZE / 2 - reach && p.y - world.height(p.x, p.z) < reach * 0.9; } };
}
