// The island in three.js: ground, sea, sky, woods and buildings. Colour, light
// and shade of the ground come from Blender. One small texture (the fire map)
// chars the ground and the trees, so a spreading fire costs no work per tree.
import * as THREE from '../vendor/three.module.min.mjs';
import { SIZE, HALF, GRID, STEP, CELLS, LAKE, RUNWAY, VILLAGE, clamp } from './world.mjs';
import { mesh } from './assets.mjs';
import { createTrees } from './trees.mjs';
import BUILDINGS from '../assets/buildings.mjs';

export const SUN = new THREE.Vector3(-0.62, 0.42, 0.66).normalize();
const HAZE = new THREE.Color(0.80, 0.60, 0.41), FOG = 0.000125;
const SUNLIGHT = new THREE.Color('#ffe0b4'), SUNPOWER = 5.2, SKYLIGHT = new THREE.Color('#bcd2e4'), BOUNCE = new THREE.Color('#80755c'), SKYPOWER = 2.3;
const lit = (c, power) => { const v = c.clone().multiplyScalar(power / Math.PI); return new THREE.Vector3(v.r, v.g, v.b); };

// Sky colour in a direction, shared by the dome and the water's reflection.
// The clouds are a Blender render of a real volume, wrapped round the horizon.
const SKY = /* glsl */`
  uniform vec3 uSun; uniform sampler2D uClouds;
  vec3 skyColor(vec3 d) {
    float up = clamp(d.y, 0.0, 1.0), s = max(dot(d, uSun), 0.0);
    vec3 c = mix(vec3(0.80, 0.60, 0.41), vec3(0.40, 0.60, 0.72), smoothstep(0.0, 0.20, up));
    c = mix(c, vec3(0.045, 0.205, 0.44), smoothstep(0.10, 0.80, up));
    return c + vec3(1.0, 0.55, 0.22) * (pow(s, 6.0) * 0.26 + pow(s, 60.0) * 0.5);
  }
  vec3 cloudy(vec3 d, float lod) {
    vec3 c = skyColor(d); float el = asin(clamp(d.y, 0.0, 1.0)) / 1.0821;
    vec4 t = textureLod(uClouds, vec2(0.5 + atan(d.x, -d.z) / 6.2831853, 1.0 - el), lod);
    float s = max(dot(d, uSun), 0.0);
    vec3 body = vec3(1.22, 1.0, 0.76) * t.r * t.r * (1.0 + 0.8 * pow(s, 8.0)) + vec3(0.30, 0.36, 0.45) * (0.35 + 0.75 * t.g * t.g);
    body = mix(body, c, 0.75 * smoothstep(0.30, 0.0, el));
    return mix(c, body, t.a * smoothstep(1.0, 0.86, el) * smoothstep(0.0, 0.06, el));
  }`;
const NOISE = /* glsl */`
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;
const GLSL = v => v.toFixed(1);

export function createScene(world, art, { share = 1, detail = true } = {}) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(HAZE, FOG);
  const hemi = new THREE.HemisphereLight(SKYLIGHT, BOUNCE, SKYPOWER);
  const sun = new THREE.DirectionalLight(SUNLIGHT, SUNPOWER);
  scene.add(hemi, sun, sun.target);

  const time = { value: 0 };
  // r = burnt, g = heat, b = wet; one pixel per forest cell.
  const fireData = new Uint8Array(CELLS * CELLS * 4), fireMap = new THREE.DataTexture(fireData, CELLS, CELLS);
  fireMap.magFilter = fireMap.minFilter = THREE.LinearFilter; fireMap.needsUpdate = true;
  const shared = { uFire: { value: fireMap }, uTime: time, uLight: { value: art.light }, uSun: { value: SUN }, uSunCol: { value: lit(SUNLIGHT, SUNPOWER) }, uSkyCol: { value: lit(SKYLIGHT, SKYPOWER) }, uGroundCol: { value: lit(BOUNCE, SKYPOWER) } };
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
  const skyUniforms = { uSun: { value: SUN }, uClouds: { value: art.clouds } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(20000, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; ${SKY}
      void main(){
        vec3 d = normalize(vD), c = cloudy(d, 0.0); float s = dot(d, uSun);
        c += vec3(1.0, 0.86, 0.6) * smoothstep(0.9992, 0.9997, s) * 3.0;
        // Below the horizon only the reflections on the plane see this: sunlit land.
        c = mix(c, vec3(0.20, 0.17, 0.11), smoothstep(-0.02, -0.25, d.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.frustumCulled = false; sky.renderOrder = 3; scene.add(sky);   // behind everything, so drawn last: only the pixels still empty

  // --- ground
  const n = GRID + 1, pos = new Float32Array(n * n * 3), index = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    pos[k * 3] = i * STEP - HALF; pos[k * 3 + 1] = world.H[k]; pos[k * 3 + 2] = j * STEP - HALF;
    if (i < GRID && j < GRID) index.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
  }
  const ground = new THREE.BufferGeometry();
  ground.setAttribute('position', new THREE.BufferAttribute(pos, 3)); ground.setIndex(index); ground.computeVertexNormals();
  const groundMat = new THREE.MeshLambertMaterial();
  groundMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, { uGround: { value: art.ground }, uDetail: { value: art.detail } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vWn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW, vWn; uniform sampler2D uFire, uGround, uLight, uDetail; uniform float uTime; uniform vec3 uSun; ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 at = (vW.xz + ${GLSL(HALF)}) / ${GLSL(SIZE)}; vec3 lightHere = texture2D(uLight, at).rgb, base = texture2D(uGround, at).rgb;
        float far = distance(cameraPosition, vW), g1 = vnoise(vW.xz * 0.35), g2 = vnoise(vW.xz * 0.045), g3 = vnoise(vW.xz * 1.7), steep = 1.0 - normalize(vWn).y;
        // Close-up grain at three sizes: grass and litter, rock on the slopes, sand by the water.
        vec2 q = vW.xz, side = vec2(abs(vWn.x) > abs(vWn.z) ? vW.z : vW.x, vW.y);
        float grass = texture2D(uDetail, q / 9.0).r${detail ? ' * 0.5 + texture2D(uDetail, q.yx / 41.0).r * 0.5' : ''};
        float crag = mix(texture2D(uDetail, q / 74.0).g, texture2D(uDetail, side / 74.0).g, smoothstep(0.12, 0.3, steep))${detail ? ' * 0.6 + texture2D(uDetail, side / 17.0).g * 0.4' : ''};
        float pale = smoothstep(0.42, 0.62, dot(base, vec3(0.333))) * smoothstep(0.1, 0.03, steep);
        float stone = smoothstep(0.07, 0.2, steep), grain = mix(mix(grass, crag, stone), mix(0.5, texture2D(uDetail, q / 23.0).b, 0.4), pale);
        diffuseColor.rgb = base * (0.45 + 1.1 * mix(0.5, grain, mix(1.15, 0.6, smoothstep(200.0, 2200.0, far)) * (1.0 + 0.55 * stone))) * (0.9 + 0.2 * g2);
        vec3 fm = texture2D(uFire, at + (vec2(g1, g2) - 0.5) * 46.0 / ${GLSL(SIZE)}).rgb;
        float ash = smoothstep(0.05, 0.45, fm.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.032, 0.029, 0.029) + 0.11 * grain * g3 * g1 + 0.05 * smoothstep(0.55, 0.8, g2), ash * 0.93);
        diffuseColor.rgb *= 1.0 - 0.4 * fm.b * (1.0 - ash);
        float sunHere = mix(lightHere.r, lightHere.b, ash * 0.7), skyHere = mix(lightHere.g, 1.0, ash * 0.6);`)
      // The slope is already in the baked light: aim the surface at the sun and
      // let three.js only add the shadow of the plane.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= sunHere * 1.9; reflectedLight.indirectDiffuse *= skyHere * skyHere * 0.85;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float flick = 0.7 + 0.3 * sin(uTime * 5.0 + g1 * 20.0), embers = smoothstep(0.45, 0.8, vnoise(vW.xz * 0.16 + uTime * 0.12)) + 0.8 * smoothstep(0.62, 0.8, grass) * g3;
        totalEmissiveRadiance += vec3(1.0, 0.25, 0.03) * smoothstep(0.1, 0.7, fm.g) * embers * flick * 1.7 + vec3(0.5, 0.13, 0.02) * fm.g * 0.35;`);
  };
  const groundMesh = new THREE.Mesh(ground, groundMat); groundMesh.receiveShadow = true; groundMesh.renderOrder = 1; scene.add(groundMesh);

  // --- water: sea and lake share one material
  const depth = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) { const x = (k % n) * STEP - HALF, z = Math.floor(k / n) * STEP - HALF; depth[k] = clamp((world.waterLevel(x, z) - world.H[k]) / 26 * 200 + 55, 0, 255); }
  const depthMap = new THREE.DataTexture(depth, n, n, THREE.RedFormat);
  depthMap.magFilter = depthMap.minFilter = THREE.LinearFilter; depthMap.unpackAlignment = 1; depthMap.needsUpdate = true;
  const shadow = { value: new THREE.Vector4(0, 0, 0, 0) };   // x, z, heading, strength
  const waterMat = new THREE.ShaderMaterial({
    uniforms: { ...skyUniforms, uTime: time, uWaves: { value: art.waves }, uDepth: { value: depthMap }, uFog: { value: HAZE }, uShadow: shadow },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform float uTime; uniform sampler2D uDepth, uWaves; uniform vec3 uFog; uniform vec4 uShadow; ${SKY} ${NOISE}
      void main(){
        vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
        // Four layers of the same sea, each with its own size, course and speed.
        vec2 p = vW.xz; vec3 a = texture2D(uWaves, p / 61.0 + uTime * vec2(0.021, 0.013)).rgb - 0.5, b = texture2D(uWaves, p.yx / 23.0 + uTime * vec2(-0.03, 0.041)).rgb - 0.5,
          c1 = texture2D(uWaves, p / 9.0 + uTime * vec2(0.07, -0.05)).rgb - 0.5, d1 = texture2D(uWaves, p.yx / 311.0 - uTime * vec2(0.004, 0.006)).rgb - 0.5;
        float calm = 0.55 + 0.9 * vnoise(p * 0.004 + uTime * 0.01), rough = calm / (1.0 + dist * 0.0009);
        vec2 slope = (a.xy * 0.42 + b.yx * 0.34 + c1.xy * 0.26 / (1.0 + dist * 0.004) + d1.yx * 0.30) * rough; float w = 0.5 + (a.z + b.z * 0.6 + d1.z) * 0.9;
        vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
        vec2 uv = ((p + ${GLSL(HALF)}) / ${GLSL(SIZE)} * ${GLSL(GRID)} + 0.5) / ${GLSL(n)};
        float inside = step(abs(vW.x), ${GLSL(HALF)}) * step(abs(vW.z), ${GLSL(HALF)});
        float d = mix(1.0, clamp((texture2D(uDepth, uv).r * 255.0 - 55.0) / 200.0, 0.0, 1.0), inside);
        vec3 deep = mix(vec3(0.105, 0.40, 0.37), vec3(0.010, 0.105, 0.17), smoothstep(0.02, 0.62, d)); deep = mix(vec3(0.42, 0.42, 0.29), deep, smoothstep(0.0, 0.09, d));
        vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02; R = normalize(R);
        float fres = 0.025 + 0.80 * pow(1.0 - max(dot(N, V), 0.0), 4.2);
        vec3 c = mix(deep * (0.62 + 0.55 * w), cloudy(R, 2.5), fres);
        c += vec3(0.02, 0.17, 0.14) * smoothstep(0.62, 1.1, w) * (0.4 + 0.6 * max(dot(-V.xz, uSun.xz), 0.0));
        float g = max(dot(R, uSun), 0.0); c += vec3(1.0, 0.72, 0.4) * (pow(g, 420.0) * 7.0 + pow(g, 60.0) * 0.35);
        // Surf that rolls in, and a few white caps.
        float roll = sin(uTime * 0.7 - d * 95.0 + vnoise(p * 0.03) * 6.0), lace = texture2D(uWaves, p / 14.0 + uTime * 0.012).b;
        float foam = smoothstep(0.09, 0.0, d) * inside * smoothstep(0.35, 0.72, lace * 0.8 + 0.22 * roll + 0.14 * smoothstep(0.05, 0.0, d));
        foam = max(foam, smoothstep(1.14, 1.5, w * calm + lace * 0.3) * 0.5 / (1.0 + dist * 0.001));
        c = mix(c, vec3(0.93, 0.89, 0.82), foam * 0.85);
        // The plane's shadow, drawn as two bars: fuselage and wing.
        vec2 q = p - uShadow.xy; float t = uShadow.z; q = vec2(q.x * cos(t) + q.y * sin(t), -q.x * sin(t) + q.y * cos(t)) + slope * 3.0;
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
  sea.renderOrder = lake.renderOrder = 2;

  const woods = createTrees(scene, world, art, shared, { share, near: detail ? 300 : 170 });
  buildings(scene, world, art, shared);

  return {
    scene, sun, hemi, sky, shared, time, updateFire, shadow, thin: woods.thin,
    update(camera, plane) {
      sky.position.copy(camera.position); woods.update(camera, seen);
      sun.target.position.copy(plane); sun.position.copy(plane).addScaledVector(SUN, 500);
      sun.target.updateMatrixWorld();
    }
  };
}

function buildings(scene, world, art, shared) {
  const mat = new THREE.MeshLambertMaterial({ map: art.buildings }), m4 = new THREE.Matrix4(), quat = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  // Mountain shade from the baked light, and soot on what stands in the fire.
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFire, uLight; varying vec2 vSpot;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 base = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); vec2 at = (base.xz + ${GLSL(HALF)}) / ${GLSL(SIZE)};
        vSpot = vec2(smoothstep(0.02, 0.25, textureLod(uLight, at, 3.0).b), texture2D(uFire, at).r);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05), 0.6 * smoothstep(0.2, 0.8, vSpot.y));')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= vSpot.x;');
  };
  const put = (name, list) => {                                // [x, y, z, turn, width, height, depth]
    const g = mesh(BUILDINGS[name]), m = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach(([x, y, z, turn, w, h, d], i) => m.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), quat.setFromAxisAngle(Y, turn), new THREE.Vector3(w, h, d))));
    m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; scene.add(m); return m;
  };
  const types = [[], [], [], []];
  for (const h of world.houses) types[Math.min(3, Math.floor(h.tone * 4))].push([h.x, h.y, h.z, h.rot, h.w / 14, h.h / 8, h.d / 11]);
  types.forEach((list, i) => { if (list.length) put('house' + i, list); });
  put('church', [[VILLAGE.x, world.height(VILLAGE.x, VILLAGE.z), VILLAGE.z, 0.3, 1, 1, 1]]);

  const { x, z, h, len, wid } = RUNWAY;
  put('hangar', [290, 372].map(dx => [x + dx, h, z - 150, 0, 1, 1, 1])); put('tower', [[x + 210, h, z - 120, 0, 1.1, 1.15, 1.1]]);
  const asphalt = new THREE.MeshLambertMaterial({ map: art.runway });
  asphalt.onBeforeCompile = s => {
    s.uniforms.uDetail = { value: art.detail }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt; uniform sampler2D uDetail;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.55 + 0.9 * (0.6 * texture2D(uDetail, vAt / 2.3).r + 0.4 * texture2D(uDetail, vAt / 13.0).g);');
  };
  const flat = (w, d, dx, dz, up, m) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m); p.position.set(x + dx, h + up, z + dz); p.receiveShadow = true; scene.add(p); return p; };
  const strip = flat(len, wid, 0, 0, 0.12, asphalt), uv = strip.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  // The apron borrows a clean piece of the runway's asphalt.
  for (const [w, d, dx, dz] of [[210, 82, 320, -88], [40, 30, 330, -36]]) { const p = flat(w, d, dx, dz, 0.1, strip.material), a = p.geometry.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, 0.55 + a.getX(i) * 0.02, 0.62 + a.getY(i) * 0.1); }
}
