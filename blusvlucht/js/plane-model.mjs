// The water bomber: a yellow and red flying boat with a high wing, two
// turboprops and a T-tail. About 20 m long, 28.6 m of wing. Nose at -z.
import * as THREE from '../vendor/three.module.min.mjs';

const YELLOW = new THREE.Color('#ffd000'), RED = new THREE.Color('#d3221c'), WHITE = new THREE.Color('#f7f3e8'), GLASS = new THREE.Color('#1c323d'), DARK = new THREE.Color('#33363a'), STEEL = new THREE.Color('#9aa3a8');

// Skin over cross-sections: [z, half width, top, bottom, squareness]. `paint`
// picks a colour from the position of each face.
function loft(sections, paint, sides = 20) {
  const ring = ([z, w, top, bottom, sq = 2.4]) => Array.from({ length: sides }, (_, i) => {
    const a = i / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), p = 2 / sq, h = (top - bottom) / 2;
    return [Math.sign(c) * Math.abs(c) ** p * w, (top + bottom) / 2 + Math.sign(s) * Math.abs(s) ** p * h, z];
  });
  const rings = sections.map(ring), pos = [], col = [];
  const face = (...pts) => { const m = [0, 1, 2].map(k => pts.reduce((a, p) => a + p[k], 0) / pts.length), c = paint(...m); for (const p of pts) { pos.push(...p); col.push(c.r, c.g, c.b); } };
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < sides; i++) {
    const A = rings[r], B = rings[r + 1], j = (i + 1) % sides;
    face(A[i], A[j], B[j]); face(A[i], B[j], B[i]);
  }
  for (const [R, flip] of [[rings[0], 1], [rings.at(-1), 0]]) for (let i = 1; i < sides - 1; i++) flip ? face(R[0], R[i + 1], R[i]) : face(R[0], R[i], R[i + 1]);
  return finish(pos, col);
}
function finish(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals(); return g;
}
// A wing-like slab: stations [span position, leading z, trailing z, y, thickness].
function slab(stations, paint, upright = false) {
  const pos = [], col = [], prof = [[0, 0], [0.12, 0.8], [0.35, 1], [1, 0.06], [1, -0.06], [0.35, -0.55], [0.1, -0.5]];
  const rings = stations.map(([s, lead, trail, y, th]) => prof.map(([c, t]) => { const z = lead + (trail - lead) * c, o = t * th; return upright ? [o, s, z] : [s, y + o, z]; }));
  const face = (...pts) => { const m = [0, 1, 2].map(k => pts.reduce((a, p) => a + p[k], 0) / pts.length), c = paint(...m); for (const p of pts) { pos.push(...p); col.push(c.r, c.g, c.b); } };
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < prof.length; i++) {
    const A = rings[r], B = rings[r + 1], j = (i + 1) % prof.length; face(A[i], B[i], B[j]); face(A[i], B[j], A[j]);
  }
  for (const R of [rings[0], rings.at(-1)]) for (let i = 1; i < prof.length - 1; i++) face(R[0], R[i], R[i + 1]);
  return finish(pos, col);
}

export function createPlaneModel() {
  const root = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0, side: THREE.DoubleSide });
  const add = (geo, parent = root) => { const m = new THREE.Mesh(geo, body); m.castShadow = true; parent.add(m); return m; };
  const plain = (geo, color) => { const c = [], n = geo.attributes.position.count; for (let i = 0; i < n; i++) c.push(color.r, color.g, color.b); geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return geo; };

  // Boat hull with a step under the wing, red from the waterline down.
  add(loft([
    [-9.9, 0.25, -0.05, -0.55], [-9.4, 0.75, 0.42, -0.95], [-8.4, 1.05, 0.75, -1.25], [-7.4, 1.2, 1.0, -1.42], [-6.7, 1.28, 1.62, -1.5], [-5.7, 1.32, 1.95, -1.55, 3], [-3, 1.34, 1.98, -1.6, 3.2],
    [0.4, 1.34, 1.98, -1.58, 3.2], [0.45, 1.3, 1.98, -1.25, 3], [3, 1.2, 1.95, -0.85, 2.8], [6, 0.85, 1.85, -0.1, 2.4], [8.6, 0.45, 1.75, 0.55, 2.2], [9.9, 0.16, 1.6, 1.0]
  ], (x, y, z) => {
    if (z > -7.45 && z < -6.3 && y > 0.85 && Math.abs(x) < 1.4) return y > 1.72 ? YELLOW : GLASS;
    if (z > -6.3 && z < -5.7 && y > 0.75 && y < 1.55) return GLASS;
    if (y < -0.45 - z * 0.02 && z < 4) return RED;
    if (z > 6.2) return RED;
    return y < -0.1 && z < 4 ? WHITE : YELLOW;
  }, 28));
  // Cabin windows.
  for (const s of [-1, 1]) for (const z of [-4, -2.2, 2.2]) add(plain(new THREE.SphereGeometry(0.3, 10, 6).scale(0.25, 1, 0.9).translate(s * 1.33, 0.75, z), GLASS));

  // Wing in one piece on top, red tips.
  const wing = [[-14.3, -1.6, 1.5, 2.2, 0.24], [-11.5, -1.75, 1.7, 2.2, 0.3], [0, -1.75, 1.7, 2.2, 0.36], [11.5, -1.75, 1.7, 2.2, 0.3], [14.3, -1.6, 1.5, 2.2, 0.24]];
  add(slab(wing, x => Math.abs(x) > 11.5 ? RED : YELLOW));
  const flaps = [-1, 1].map(s => { const g = new THREE.Group(); g.position.set(s * 5.6, 2.1, 1.5); add(plain(new THREE.BoxGeometry(7.6, 0.13, 1.1).translate(0, 0, 0.5), YELLOW), g); root.add(g); return g; });
  const ailerons = [-1, 1].map(s => { const g = new THREE.Group(); g.position.set(s * 11.6, 2.18, 1.5); add(plain(new THREE.BoxGeometry(3.6, 0.12, 0.8).translate(0, 0, 0.3), RED), g); root.add(g); return g; });
  // Floats under the tips.
  for (const s of [-1, 1]) {
    const f = add(loft([[-1.7, 0.1, 0.1, -0.1], [-1, 0.34, 0.34, -0.36], [0.4, 0.36, 0.34, -0.34], [1.8, 0.08, 0.22, 0.02]], (x, y) => y < 0 ? RED : YELLOW, 10)); f.position.set(s * 12, 0.35, -0.2);
    add(plain(new THREE.BoxGeometry(0.12, 1.7, 0.7).translate(s * 12, 1.4, 0), YELLOW));
  }
  // Tail: fin, tailplane halfway up, elevator and rudder.
  add(slab([[1.3, 5.6, 9.6, 0, 0.2], [2.4, 6.9, 9.6, 0, 0.17], [6, 8.2, 10.1, 0, 0.12]], (x, y) => y > 4.9 ? YELLOW : RED, true));
  add(slab([[-5.4, 8.1, 9.6, 4.1, 0.1], [0, 7.4, 9.7, 4.1, 0.15], [5.4, 8.1, 9.6, 4.1, 0.1]], x => Math.abs(x) > 4.2 ? RED : YELLOW));
  const elevator = new THREE.Group(); elevator.position.set(0, 4.12, 9.6); add(plain(new THREE.BoxGeometry(8.2, 0.1, 0.8).translate(0, 0, 0.35), YELLOW), elevator); root.add(elevator);
  const rudder = new THREE.Group(); rudder.position.set(0, 3.4, 9.7); add(plain(new THREE.BoxGeometry(0.13, 4.2, 0.9).translate(0, 0, 0.4), YELLOW), rudder); root.add(rudder);

  // Engines and propellers.
  const props = [-1, 1].map(s => {
    const e = add(loft([[-4.5, 0.32, 0.32, -0.32, 2], [-4.1, 0.52, 0.5, -0.56, 2], [-2.5, 0.6, 0.55, -0.66], [0.2, 0.52, 0.45, -0.5], [2, 0.12, 0.2, -0.05]], (x, y, z) => z < -4.2 ? DARK : z < -3.6 ? RED : YELLOW, 14));
    e.position.set(s * 4.1, 2.15, 0);
    for (const k of [-1, 1]) add(plain(new THREE.CylinderGeometry(0.14, 0.14, 1.1, 8).rotateX(Math.PI / 2 - 0.25).translate(s * 4.1 + k * 0.6, 1.95, -2.2), STEEL));
    const g = new THREE.Group(); g.position.set(s * 4.1, 2.15, -4.65);
    add(plain(new THREE.ConeGeometry(0.33, 0.9, 12).rotateX(-Math.PI / 2).translate(0, 0, -0.35), RED), g);
    const blades = new THREE.Group(); for (let i = 0; i < 4; i++) add(plain(new THREE.BoxGeometry(0.2, 1.85, 0.06).translate(0, 1, 0).rotateZ(i * Math.PI / 2), DARK), blades);
    g.add(blades);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.98, 32), new THREE.MeshBasicMaterial({ color: '#d8d2c0', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })); g.add(disc);
    const rim = new THREE.Mesh(new THREE.RingGeometry(1.8, 1.98, 32), new THREE.MeshBasicMaterial({ color: '#ffd23a', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); g.add(rim);
    root.add(g); return { g, blades, disc, rim };
  });
  // Wheels, only out near the ground.
  const wheels = new THREE.Group();
  for (const [x, z] of [[-1.7, 0.6], [1.7, 0.6], [0, -7.2]]) { add(plain(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 14).rotateZ(Math.PI / 2).translate(x, -1.82, z), DARK), wheels); add(plain(new THREE.BoxGeometry(0.14, 1.1, 0.14).translate(x * 0.88, -1.2, z), STEEL), wheels); }
  root.add(wheels);

  // What the pilot sees: instrument hood, window posts and the nose in front.
  const office = new THREE.Group(), dark = new THREE.MeshBasicMaterial({ color: '#1a2227', side: THREE.DoubleSide, fog: false });
  const bar = (w, h, d, x, y, z, rz = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), dark); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); office.add(m); };
  bar(3.4, 0.5, 0.5, 0, 0.62, -8.05); bar(0.07, 1.5, 0.07, -0.42, 1.5, -8.2, 0.06); bar(0.07, 1.5, 0.07, 0.42, 1.5, -8.2, -0.06);
  bar(0.12, 2, 0.12, -1.35, 1.5, -7.95, -0.2); bar(0.12, 2, 0.12, 1.35, 1.5, -7.95, 0.2); bar(3.6, 0.3, 0.4, 0, 2.2, -7.95);
  add(loft([[-11, 0.25, 0.4, 0.1], [-10.2, 0.6, 0.66, 0], [-8.3, 0.95, 0.8, -0.2]], () => YELLOW, 16), office);
  office.visible = false; const outer = [...root.children]; root.add(office);

  return {
    root,
    update(dt, s, ctl, inside) {
      root.position.set(...s.p); root.quaternion.set(...s.q);
      const spin = 8 + s.throttle * 30;
      for (const p of props) { p.blades.rotation.z -= dt * spin; p.disc.visible = p.rim.visible = spin > 14; p.blades.visible = spin < 24; }
      flaps.forEach(f => { f.rotation.x = -s.flaps * 0.6; });
      ailerons[0].rotation.x = ctl.roll * 0.35; ailerons[1].rotation.x = -ctl.roll * 0.35;
      elevator.rotation.x = ctl.pitch * 0.35; rudder.rotation.y = ctl.yaw * 0.4;
      root.visible = !s.crashed; for (const o of outer) o.visible = !inside; office.visible = inside;
      if (!inside) wheels.visible = s.on === 'land' || (!s.surface?.water && s.agl < 60 && s.nearRunway);
    }
  };
}
