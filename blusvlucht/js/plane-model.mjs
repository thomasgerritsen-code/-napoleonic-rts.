// The water bomber: a yellow and red flying boat with a high wing, two
// turboprops and a T-tail. About 20 m long, 28.6 m of wing. Nose at -z.
// Shapes and paint are made by blender/plane.py; this file moves the parts.
import * as THREE from '../vendor/three.module.min.mjs';
import { mesh } from './assets.mjs';
import PARTS from '../assets/plane.mjs';

// The same hinges as in blender/plane.py.
const HINGE = { flapL: [-5.6, 2.12, 1.42], flapR: [5.6, 2.12, 1.42], aileronL: [-11.4, 2.18, 1.42], aileronR: [11.4, 2.18, 1.42], elevator: [0, 4.12, 9.5], rudder: [0, 3.4, 9.55] };

export function createPlaneModel(art, tone = 1, tint = { value: new THREE.Vector3(1, 1, 1) }) {
  const root = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ map: art.plane, roughness: 0.42, metalness: 0, side: THREE.DoubleSide, color: new THREE.Color(tone, tone, tone) });
  // The picture's alpha says how glassy a spot is: 1 for windows, 0 for rubber.
  skin.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float gloss = texture2D(map, vMapUv).a, roughnessFactor = mix(0.62, 0.30, smoothstep(0.0, 0.3, gloss)); roughnessFactor = mix(roughnessFactor, 0.04, smoothstep(0.5, 0.95, gloss));');
  };
  const cabin = new THREE.MeshLambertMaterial({ map: art.plane, side: THREE.DoubleSide, fog: false });
  const add = (name, parent = root, material = skin) => { const m = new THREE.Mesh(geo[name], material); m.castShadow = m.receiveShadow = material === skin; parent.add(m); return m; };
  const geo = Object.fromEntries(Object.entries(PARTS).map(([k, v]) => [k, mesh(v)]));

  add('body'); const wheels = add('wheels'), hinge = {};
  for (const [k, p] of Object.entries(HINGE)) { const g = hinge[k] = new THREE.Group(); g.position.set(...p); add(k, g); root.add(g); }
  const blur = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uSpin: { value: 0 }, uTint: tint },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy / 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uSpin; uniform vec3 uTint;
      void main(){ float r = length(vP), a = atan(vP.y, vP.x); if (r > 1.0) discard;
        float ghost = pow(0.5 + 0.5 * cos(a * 4.0 + uSpin), 3.0), tip = smoothstep(0.84, 0.87, r);
        gl_FragColor = vec4(mix(vec3(0.05, 0.055, 0.06), vec3(0.85, 0.62, 0.12), tip) * uTint, (0.10 + 0.20 * ghost + 0.10 * tip) * smoothstep(1.0, 0.985, r) * smoothstep(0.1, 0.2, r));
        #include <colorspace_fragment>
      }`
  });
  const props = [-1, 1].map(s => {
    const g = new THREE.Group(); g.position.set(s * 4.1, 2.12, -4.75); add('spinner', g); const blades = add('blades', g);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(2, 40), blur); g.add(disc); root.add(g); return { blades, disc };
  });
  const lamps = [[-14.36, 2.22, -0.9, '#ff2a18'], [14.36, 2.22, -0.9, '#20ff70'], [0, 6.16, 9.5, '#ffffff']].map(([x, y, z, c]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: c, fog: false })); m.position.set(x, y, z); root.add(m); return m;
  });
  // What the pilot sees: panel, yokes, window posts and the nose in front.
  const outer = [...root.children], office = new THREE.Group(); add('office', office, cabin); office.visible = false; root.add(office);
  let clock = 0;

  return {
    root,
    update(dt, s, inside) {
      root.position.set(...s.p); root.quaternion.set(...s.q); clock += dt;
      const spin = 8 + s.power * 30; blur.uniforms.uSpin.value += dt * 5;
      for (const p of props) { p.blades.rotation.z -= dt * spin; p.disc.visible = spin > 14; p.blades.visible = spin < 24; }
      hinge.flapL.rotation.x = hinge.flapR.rotation.x = s.flaps * 0.6;
      hinge.aileronL.rotation.x = s.ail * 0.4; hinge.aileronR.rotation.x = -s.ail * 0.4;
      hinge.elevator.rotation.x = -s.el * 0.45; hinge.rudder.rotation.y = s.rud * 0.45;
      root.visible = !s.crashed; for (const o of outer) o.visible = !inside; office.visible = inside;
      if (!inside) { wheels.visible = s.on === 'land' || (!s.surface?.water && s.agl < 60 && s.nearRunway); lamps[2].visible = clock % 1.2 < 0.12; }
    }
  };
}
