// Pieces of shader that ground, trees, grass and water share.
import { SIZE, HALF } from './world.mjs';

export const NOISE = /* glsl */`
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

// Shadows of the clouds that drift over the island. Needs NOISE and uTime.
export const CLOUDSHADE = /* glsl */`
  float cloudShade(vec2 p) { vec2 q = p / 1150.0 + uTime * vec2(-0.0065, 0.0045) + 40.0;
    return mix(0.40, 1.0, smoothstep(0.63, 0.47, vnoise(q) * 0.6 + vnoise(q * 2.3 + 7.0) * 0.28 + vnoise(q * 5.7) * 0.12)); }`;

export const MAP_UV = `vec2 mapUv(vec2 p) { return (p + ${HALF.toFixed(1)}) / ${SIZE.toFixed(1)}; }`;

// three.js's own shadow map, read by the shaders that three.js did not write.
export const SHADOW = /* glsl */`
  #include <packing>
  uniform sampler2D uShadowMap; uniform mat4 uShadowMatrix; uniform float uShadowOn;
  float sunShadow(vec3 w) {
    if (uShadowOn < 0.5) return 1.0;
    vec4 s = uShadowMatrix * vec4(w, 1.0); vec3 c = s.xyz / s.w; if (min(c.x, c.y) < 0.001 || max(c.x, c.y) > 0.999 || c.z > 1.0) return 1.0;
    vec2 px = 1.0 / vec2(textureSize(uShadowMap, 0)); float lit = 0.0;
    for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -0.7 : 0.7, (i & 1) == 0 ? -0.7 : 0.7); lit += step(c.z - 0.0009, unpackRGBAToDepth(texture2D(uShadowMap, c.xy + o * px))); }
    return lit * 0.25;
  }`;
