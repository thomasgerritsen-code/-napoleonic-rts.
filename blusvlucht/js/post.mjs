// The film behind the lens: the scene is drawn in high dynamic range, then gets
// glow, sun shafts, haze towards the sun, shimmering air over fires and a grade.
import * as THREE from '../vendor/three.module.min.mjs';

const VERT = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 6, HEATS = 6;

export function createPost(renderer, sunDir, haze, tint, { samples = 4 } = {}) {
  const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(tri); quad.frustumCulled = false; scene.add(quad);
  const pass = (uniforms, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: 'varying vec2 vUv;' + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const run = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(scene, cam); };

  const down = pass({ tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } }, /* glsl */`uniform sampler2D tSrc; uniform vec2 uPx; uniform float uFirst;
    vec3 s(float x, float y) { vec3 c = min(texture2D(tSrc, vUv + vec2(x, y) * uPx).rgb, vec3(24.0)); if (uFirst < 0.5) return c;
      float l = max(c.r, max(c.g, c.b)); return c * smoothstep(1.25, 2.8, l) / (1.0 + l * 0.12); }
    void main(){ vec3 a = s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0), b = s(-2.0, 0.0) + s(2.0, 0.0) + s(0.0, 2.0) + s(0.0, -2.0); gl_FragColor = vec4(a * 0.155 + b * 0.065 + s(0.0, 0.0) * 0.12, 1.0); }`);
  const up = pass({ tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uGain: { value: 1 } }, /* glsl */`uniform sampler2D tSrc; uniform vec2 uPx; uniform float uGain;
    vec3 s(float x, float y) { return texture2D(tSrc, vUv + vec2(x, y) * uPx).rgb; }
    void main(){ gl_FragColor = vec4((s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0) + 2.0 * (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, 1.0) + s(0.0, -1.0)) + 4.0 * s(0.0, 0.0)) / 16.0 * uGain, 1.0); }`,
  { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  // Sun shafts: smear the open sky away from the sun; whatever stands in front leaves a dark beam.
  const shafts = pass({ tScene: { value: null }, tDepth: { value: null }, uSunAt: { value: new THREE.Vector3() }, uAspect: { value: 1 } }, /* glsl */`uniform sampler2D tScene, tDepth; uniform vec3 uSunAt; uniform float uAspect;
    void main(){ vec2 step_ = (uSunAt.xy - vUv) / 40.0, p = vUv + step_ * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); float sum = 0.0, w = 1.0;
      for (int i = 0; i < 40; i++) { if (all(greaterThan(p, vec2(0.0))) && all(lessThan(p, vec2(1.0)))) { float open = step(0.99999, texture2D(tDepth, p).r); vec3 c = texture2D(tScene, p).rgb; vec2 d = (p - uSunAt.xy) * vec2(uAspect, 1.0); sum += open * min(dot(c, vec3(0.333)), 2.5) * exp(-dot(d, d) * 9.0) * w; } p += step_; w *= 0.965; }
      gl_FragColor = vec4(vec3(sum / 40.0), 1.0); }`);
  const heat = Array.from({ length: HEATS }, () => new THREE.Vector4());
  const film = pass({
    tScene: { value: null }, tDepth: { value: null }, tGlow: { value: null }, tShafts: { value: null }, uSunAt: { value: new THREE.Vector3() }, uSun: { value: sunDir }, uHaze: { value: haze }, uTint: tint, uInv: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() },
    uHeat: { value: heat }, uTime: { value: 0 }, uAspect: { value: 1 }, uExposure: { value: 0.62 }, uWet: { value: 0 }
  }, /* glsl */`uniform sampler2D tScene, tDepth, tGlow, tShafts; uniform vec3 uSunAt, uSun, uHaze, uEye, uTint; uniform mat4 uInv; uniform vec4 uHeat[${HEATS}]; uniform float uTime, uAspect, uExposure, uWet;
    float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    // Filmic curve (after K. Narkowicz, with a softer toe), on a slightly shared channel mix so that fire turns yellow, not white-red.
    vec3 curve(vec3 c) { c = mat3(0.95, 0.03, 0.02, 0.03, 0.94, 0.03, 0.02, 0.03, 0.95) * c; return clamp(c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.46) + 0.14), 0.0, 1.0); }
    void main(){
      vec2 uv = vUv;
      // Hot air bends the light above a fire, but not what stands in front of it.
      vec4 first = uInv * vec4(vUv * 2.0 - 1.0, texture2D(tDepth, vUv).r * 2.0 - 1.0, 1.0); float behind = smoothstep(130.0, 330.0, distance(first.xyz / first.w, uEye));
      for (int i = 0; i < ${HEATS}; i++) { vec4 q = uHeat[i]; if (q.w <= 0.0) continue; vec2 d = (uv - q.xy) * vec2(uAspect, 1.0) / q.z; d.y -= 0.7; float m = smoothstep(1.0, 0.2, length(d * vec2(0.9, 0.62))) * q.w * behind;
        uv += m * 0.0032 * vec2(sin(uv.y * 210.0 / max(q.z * 6.0, 0.6) - uTime * 9.0 + sin(uv.x * 90.0) * 2.0), cos(uv.x * 170.0 / max(q.z * 6.0, 0.6) + uTime * 7.0)); }
      // Drops that run over the lens after spray.
      if (uWet > 0.01) for (int k = 0; k < 2; k++) { float n = 7.0 + float(k) * 6.0; vec2 g = uv * vec2(n * uAspect, n * 0.62); g.y += uTime * (0.05 + 0.06 * float(k)); vec2 id = floor(g); float r = h1(id + float(k) * 17.0); if (r > 0.62) { vec2 f = fract(g) - 0.5 - (vec2(h1(id + 3.1), h1(id + 7.7)) - 0.5) * 0.5; float dd = length(f * vec2(1.0, 0.75)), rad = 0.10 + 0.16 * r * r; uv -= f * smoothstep(rad, rad * 0.35, dd) * 0.10 * smoothstep(1.0 - uWet, 1.35 - uWet, r); } }
      vec3 c = texture2D(tScene, uv).rgb; float z = texture2D(tDepth, uv).r;
      vec4 w = uInv * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 ray = w.xyz / w.w - uEye; float dist = length(ray); ray /= dist; if (z > 0.99999) dist = 9000.0;
      // Haze that glows towards the sun and lies thicker in the valleys.
      float low = exp(-max(uEye.y + ray.y * min(dist, 4000.0) * 0.6, 0.0) / 210.0), air = 1.0 - exp(-dist * 0.000085 * (0.35 + low)), s = max(dot(ray, uSun), 0.0);
      c += uTint * vec3(1.0, 0.62, 0.30) * air * (pow(s, 6.0) * 0.26 + pow(s, 24.0) * 0.30);
      c = mix(c, vec3(0.50, 0.57, 0.64) * uTint, z > 0.99999 ? 0.0 : air * 0.20);
      c += texture2D(tGlow, uv).rgb * 0.16 + vec3(1.0, 0.74, 0.42) * texture2D(tShafts, uv).r * uSunAt.z * 0.62;
      c = curve(c * uExposure); c = pow(c, vec3(0.93));
      // Grade: cool shade, warm light, a little more colour, soft corners, grain against banding.
      float l = dot(c, vec3(0.25, 0.65, 0.10)); c = mix(c, c * mix(vec3(0.90, 0.99, 1.10), vec3(1.05, 1.0, 0.93), smoothstep(0.05, 0.65, l)), 0.65); c = mix(vec3(l), c, 1.03);
      vec2 v = (vUv - 0.5) * vec2(min(uAspect, 1.6), 1.0); c *= 1.0 - 0.34 * smoothstep(0.35, 1.0, length(v));
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      gl_FragColor = vec4(c + (h1(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.011, 1.0);
    }`);

  let main = null, chain = [], beam = null; const v = new THREE.Vector3(), size = new THREE.Vector2();
  function fit() {
    renderer.getDrawingBufferSize(size); const w = size.x, h = size.y; if (main && main.width === w && main.height === h) return;
    main?.dispose(); main?.depthTexture?.dispose(); beam?.dispose(); chain.forEach(t => t.dispose());
    main = target(w, h, { depthBuffer: true, samples }); main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    chain = Array.from({ length: LEVELS }, (_, i) => target(w >> (i + 1), h >> (i + 1))); beam = target(w >> 2, h >> 2);
  }
  return {
    film: film.uniforms,
    // fires: [{ x, y, z, h }], nearest first
    render(world, camera, time, fires = []) {
      fit(); renderer.setRenderTarget(main); renderer.render(world, camera);
      let src = main; down.uniforms.uFirst.value = 1;
      for (const t of chain) { down.uniforms.tSrc.value = src.texture; down.uniforms.uPx.value.set(1 / src.width, 1 / src.height); run(down, t); src = t; down.uniforms.uFirst.value = 0; }
      const auto = renderer.autoClear; renderer.autoClear = false;
      for (let i = LEVELS - 1; i > 0; i--) { up.uniforms.tSrc.value = chain[i].texture; up.uniforms.uPx.value.set(1 / chain[i].width, 1 / chain[i].height); up.uniforms.uGain.value = 1.05; run(up, chain[i - 1]); }
      renderer.autoClear = auto;
      const f = film.uniforms, aspect = size.x / size.y; v.copy(camera.position).addScaledVector(sunDir, 5000).project(camera);
      const face = camera.getWorldDirection(new THREE.Vector3()).dot(sunDir), near = Math.max(Math.abs(v.x), Math.abs(v.y)); f.uSunAt.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, face > 0.1 ? Math.min(1, Math.max(0, (1.9 - near) / 0.9)) : 0);
      if (f.uSunAt.value.z > 0) { const s = shafts.uniforms; s.tScene.value = main.texture; s.tDepth.value = main.depthTexture; s.uSunAt.value.copy(f.uSunAt.value); s.uAspect.value = aspect; run(shafts, beam); }
      for (let i = 0; i < HEATS; i++) {
        const q = fires[i]; heat[i].w = 0; if (!q) continue; v.set(q.x, q.y + 25, q.z).applyMatrix4(camera.matrixWorldInverse); if (v.z > -20) continue; const d = -v.z; v.applyMatrix4(camera.projectionMatrix);
        heat[i].set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, 70 / d / Math.tan(camera.fov * Math.PI / 360) * 0.5, Math.min(1, q.h * 1.4) * Math.min(1, 1600 / d));
      }
      f.tScene.value = main.texture; f.tDepth.value = main.depthTexture; f.tGlow.value = chain[0].texture; f.tShafts.value = beam.texture; f.uAspect.value = aspect; f.uTime.value = time % 1000; f.uEye.value.copy(camera.position);
      f.uInv.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert(); run(film, null);
    }
  };
}
