// Low-poly models built from simple shapes. Parts that never move relative to each other are
// merged into one mesh with coloured vertices, so each object costs only a few draw calls.
import * as THREE from '../lib/three.min.js';

const { BoxGeometry: Box, CylinderGeometry: Cyl, ConeGeometry: Cone, IcosahedronGeometry: Ico, SphereGeometry: Sph,
  DodecahedronGeometry: Dodeca, TorusGeometry: Torus, Vector3, Quaternion, Euler, Matrix4, Color } = THREE;

export const VC = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
export const VC2 = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
const leafGeo = (w, l) => { const g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); g.translate(0, 0, l / 2); return g; };
const _q = new Quaternion(), _e = new Euler(), _v = new Vector3(), _s = new Vector3();

export function piece(geo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return { geo, hex, m: new Matrix4().compose(_v.set(x, y, z).clone(), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')).clone(), _s.set(sx, sy, sz).clone()) };
}

// merge pieces into one non-indexed geometry with a colour per vertex
export function bake(pieces, extra) {
  let count = 0;
  const list = pieces.map(p => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    g.applyMatrix4(extra ? new Matrix4().multiplyMatrices(extra, p.m) : p.m);
    count += g.attributes.position.count;
    return [g, new Color(p.hex)];
  });
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
  let o = 0;
  for (const [g, c] of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < n; i++) { col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; }
    o += n;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
export function bakedMesh(pieces, mat = VC, shadow = true) {
  const m = new THREE.Mesh(bake(pieces), mat);
  m.castShadow = shadow;
  return m;
}

/* ---------------- people ---------------- */
export function makePerson({ shirt = 0xd9c08a, pants = 0x6b5a3e, skin = 0xc98d5f, hat = 'safari', hatColor = 0xb88a4a, pack = 0x4f6b3a, scarf = 0xd64b2a, boots = 0x3b2a1e } = {}) {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  root.add(hips);
  const up = [
    piece(new Box(0.52, 0.62, 0.3), shirt, 0, 0.34, 0),
    piece(new Box(0.5, 0.12, 0.31), pants, 0, 0.04, 0),
    piece(new Ico(0.19, 1), skin, 0, 0.84, 0),
    piece(new Box(0.05, 0.05, 0.03), 0x1d1530, 0.07, 0.87, 0.17),
    piece(new Box(0.05, 0.05, 0.03), 0x1d1530, -0.07, 0.87, 0.17),
    piece(new Box(0.16, 0.12, 0.14), skin, 0, 0.66, 0),
  ];
  if (scarf != null) up.push(piece(new Box(0.32, 0.08, 0.33), scarf, 0, 0.62, 0));
  if (pack != null) up.push(piece(new Box(0.36, 0.42, 0.17), pack, 0, 0.36, -0.23), piece(new Box(0.3, 0.12, 0.12), 0x3b2a1e, 0, 0.62, -0.24));
  if (hat === 'safari') up.push(piece(new Cyl(0.16, 0.2, 0.16, 8), hatColor, 0, 1.0, 0), piece(new Cyl(0.34, 0.34, 0.03, 10), hatColor, 0, 0.93, 0), piece(new Cyl(0.205, 0.205, 0.04, 8), 0x5a3a1e, 0, 0.955, 0));
  else if (hat === 'cap') up.push(piece(new Sph(0.2, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), hatColor, 0, 0.9, 0), piece(new Box(0.26, 0.03, 0.18), hatColor, 0, 0.92, 0.2));
  else if (hat === 'wrap') up.push(piece(new Cyl(0.21, 0.2, 0.14, 8), hatColor, 0, 0.98, 0));
  const torso = bakedMesh(up);
  hips.add(torso);
  const limb = (x, y, parts) => { const g = new THREE.Group(); g.position.set(x, y, 0); g.add(bakedMesh(parts)); return g; };
  const armL = limb(0.34, 0.6, [piece(new Box(0.15, 0.56, 0.15), shirt, 0, -0.26, 0), piece(new Box(0.12, 0.13, 0.12), skin, 0, -0.6, 0)]);
  const armR = limb(-0.34, 0.6, [piece(new Box(0.15, 0.56, 0.15), shirt, 0, -0.26, 0), piece(new Box(0.12, 0.13, 0.12), skin, 0, -0.6, 0)]);
  const legL = limb(0.13, 0, [piece(new Box(0.19, 0.78, 0.21), pants, 0, -0.4, 0), piece(new Box(0.21, 0.15, 0.31), boots, 0, -0.84, 0.04)]);
  const legR = limb(-0.13, 0, [piece(new Box(0.19, 0.78, 0.21), pants, 0, -0.4, 0), piece(new Box(0.21, 0.15, 0.31), boots, 0, -0.84, 0.04)]);
  hips.add(armL, armR, legL, legR);
  root.userData.rig = { hips, torso, armL, armR, legL, legR };
  return root;
}

// pose a person: mode is idle, walk, run, jump, swim, sit, dizzy or tackle
export function posePerson(p, mode, phase) {
  const r = p.userData.rig;
  let aL = 0, aR = 0, lL = 0, lR = 0, lean = 0, bob = 0, armSide = 0;
  if (mode === 'walk' || mode === 'run') {
    const k = mode === 'run' ? 1.05 : 0.62, s = Math.sin(phase);
    aL = s * k; aR = -s * k; lL = -s * k; lR = s * k;
    lean = mode === 'run' ? 0.22 : 0.06;
    bob = Math.abs(Math.cos(phase)) * (mode === 'run' ? 0.09 : 0.04);
  } else if (mode === 'jump') { aL = aR = -2.4; lL = -0.6; lR = 0.3; }
  else if (mode === 'swim') { aL = -Math.PI + Math.sin(phase) * 1.4; aR = -Math.PI - Math.sin(phase) * 1.4; lL = Math.sin(phase * 2) * 0.4; lR = -lL; lean = 1.25; bob = -0.2; }
  else if (mode === 'sit') { lL = lR = -1.45; aL = aR = -1.1; }
  else if (mode === 'tackle') { aL = aR = -1.6; lean = 0.7; lL = -0.4; lR = 0.5; }
  else if (mode === 'wave') { aL = -2.6 + Math.sin(phase * 2) * 0.35; armSide = 0.3; }
  else { const s = Math.sin(phase * 0.5) * 0.04; aL = s; aR = -s; }
  r.armL.rotation.x = aL; r.armR.rotation.x = aR;
  r.armL.rotation.z = armSide;
  r.legL.rotation.x = lL; r.legR.rotation.x = lR;
  r.hips.rotation.x = lean;
  r.hips.position.y = 0.92 + bob;
  if (mode === 'sit') r.hips.position.y = 0.55;
}

/* ---------------- vehicles ---------------- */
function wheel(r = 0.45, w = 0.36) {
  const g = new THREE.Group();
  g.add(bakedMesh([
    piece(new Cyl(r, r, w, 10), 0x222222, 0, 0, 0, 0, 0, Math.PI / 2),
    piece(new Cyl(r * 0.5, r * 0.5, w + 0.04, 6), 0xb8b2a0, 0, 0, 0, 0, 0, Math.PI / 2),
    piece(new Box(w + 0.05, r * 1.3, 0.08), 0x333333, 0, 0, 0),
  ]));
  return g;
}

export function makeJeep({ body = 0x4f7d3b, trim = 0x2c3a22, poacher = false } = {}) {
  const g = new THREE.Group();
  const P = [
    piece(new Box(1.9, 0.55, 3.9), body, 0, 0.88, 0),
    piece(new Box(1.84, 0.28, 1.35), body, 0, 1.27, 1.25),
    piece(new Box(1.56, 0.5, 0.08), trim, 0, 0.98, 1.97),
    piece(new Box(2.05, 0.12, 1.1), trim, 0, 1.12, 1.3),
    piece(new Box(2.05, 0.12, 1.1), trim, 0, 1.12, -1.3),
    piece(new Box(2.0, 0.2, 0.25), 0x333333, 0, 0.72, 2.02),
    piece(new Box(2.0, 0.2, 0.25), 0x333333, 0, 0.72, -2.02),
    // windscreen frame and roll bar
    piece(new Box(0.08, 0.75, 0.08), trim, 0.86, 1.72, 0.52), piece(new Box(0.08, 0.75, 0.08), trim, -0.86, 1.72, 0.52),
    piece(new Box(1.8, 0.08, 0.08), trim, 0, 2.08, 0.52),
    piece(new Box(0.09, 0.95, 0.09), trim, 0.86, 1.62, -1.05), piece(new Box(0.09, 0.95, 0.09), trim, -0.86, 1.62, -1.05),
    piece(new Box(1.8, 0.09, 0.09), trim, 0, 2.08, -1.05),
    piece(new Box(0.09, 0.09, 1.6), trim, 0.86, 2.08, -0.26), piece(new Box(0.09, 0.09, 1.6), trim, -0.86, 2.08, -0.26),
    // seats, steering wheel, spare wheel
    piece(new Box(0.62, 0.42, 0.6), 0x3a3026, 0.45, 1.3, -0.15), piece(new Box(0.62, 0.42, 0.6), 0x3a3026, -0.45, 1.3, -0.15),
    piece(new Box(0.62, 0.7, 0.14), 0x3a3026, 0.45, 1.6, -0.48), piece(new Box(0.62, 0.7, 0.14), 0x3a3026, -0.45, 1.6, -0.48),
    piece(new Box(1.6, 0.4, 0.62), 0x3a3026, 0, 1.3, -1.35),
    piece(new Torus(0.19, 0.035, 5, 10), 0x222222, 0.45, 1.68, 0.36, -0.9, 0, 0),
    piece(new Cyl(0.42, 0.42, 0.3, 10), 0x222222, 0, 1.28, -2.12, Math.PI / 2, 0, 0),
  ];
  if (poacher) P.push(piece(new Box(0.5, 0.25, 0.3), 0x333333, 0, 2.25, 0.5), piece(new Box(1.5, 0.08, 1.2), 0x2a2420, 0, 1.53, -1.35));
  const bodyMesh = bakedMesh(P);
  g.add(bodyMesh);
  const lamp = new THREE.MeshLambertMaterial({ color: 0xfff3c4, emissive: 0xffe9a0, emissiveIntensity: 0.6 });
  for (const x of [0.62, -0.62]) { const l = new THREE.Mesh(new Box(0.32, 0.2, 0.06), lamp); l.position.set(x, 1.05, 2.0); g.add(l); }
  const wheels = [], pivots = [];
  for (const [x, z] of [[0.98, 1.3], [-0.98, 1.3], [0.98, -1.3], [-0.98, -1.3]]) {
    const piv = new THREE.Group();
    piv.position.set(x, 0.45, z);
    const w = wheel();
    piv.add(w);
    g.add(piv);
    wheels.push(w);
    if (z > 0) pivots.push(piv);
  }
  g.userData = { wheels, pivots, seat: new Vector3(0.45, 1.0, -0.15), exitSide: 1.8, radius: 0.45 };
  return g;
}

function hullGeometry() {
  // a simple pointed hull, open at the top; local forward is +z
  const deck = [[-0.88, 0.75, -2.05], [0.88, 0.75, -2.05], [0.92, 0.75, 0.7], [0, 0.95, 2.45], [-0.92, 0.75, 0.7]];
  const keel = [[-0.55, 0, -2.0], [0.55, 0, -2.0], [0.5, 0.05, 0.7], [0, 0.35, 2.3], [-0.5, 0.05, 0.7]];
  const tris = [];
  const quad = (a, b, c, d) => tris.push(a, b, c, a, c, d);
  for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; quad(deck[i], deck[j], keel[j], keel[i]); }
  tris.push(keel[0], keel[2], keel[1], keel[0], keel[4], keel[2], keel[4], keel[3], keel[2]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  geo.computeVertexNormals();
  return geo;
}
export function makeBoat({ hull = 0xf1efe6, stripe = 0xe8642c } = {}) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(bake([
    piece(hullGeometry(), hull),
    piece(new Box(1.7, 0.12, 2.6), 0x8a6a45, 0, 0.42, -0.5),
    piece(new Box(1.86, 0.14, 2.8), stripe, 0, 0.62, -0.62),
    piece(new Box(1.5, 0.3, 0.5), 0x8a6a45, 0, 0.75, 0.2),
    piece(new Box(1.5, 0.3, 0.5), 0x8a6a45, 0, 0.75, -1.4),
    piece(new Box(0.5, 0.75, 0.55), 0x2b2b2b, 0, 1.05, -2.25),
    piece(new Box(0.16, 0.9, 0.16), 0x444444, 0, 0.35, -2.35),
  ]), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }));
  m.castShadow = true;
  g.add(m);
  const prop = new THREE.Group();
  prop.position.set(0, -0.1, -2.38);
  prop.add(bakedMesh([piece(new Box(0.08, 0.5, 0.06), 0x666666), piece(new Box(0.5, 0.08, 0.06), 0x666666)]));
  g.add(prop);
  g.userData = { prop, seat: new Vector3(0, 0.36, -1.4), exitSide: 1.6 };
  return g;
}

/* ---------------- animals ---------------- */
export function makeTapir() {
  const root = new THREE.Group();
  root.add(bakedMesh([
    piece(new Box(0.8, 0.7, 1.5), 0x3e3532, 0, 0.85, 0),
    piece(new Box(0.84, 0.74, 0.55), 0xd6d0c4, 0, 0.86, -0.25),
    piece(new Box(0.5, 0.48, 0.6), 0x3e3532, 0, 0.92, 0.95),
    piece(new Box(0.26, 0.24, 0.32), 0x2e2826, 0, 0.82, 1.35),
    piece(new Box(0.1, 0.14, 0.06), 0x2e2826, 0.18, 1.2, 0.8), piece(new Box(0.1, 0.14, 0.06), 0x2e2826, -0.18, 1.2, 0.8),
    piece(new Box(0.05, 0.05, 0.04), 0x111111, 0.2, 1.0, 1.24), piece(new Box(0.05, 0.05, 0.04), 0x111111, -0.2, 1.0, 1.24),
  ]));
  const legs = [];
  for (const [x, z] of [[0.28, 0.55], [-0.28, 0.55], [0.28, -0.55], [-0.28, -0.55]]) {
    const l = new THREE.Group();
    l.position.set(x, 0.55, z);
    l.add(bakedMesh([piece(new Box(0.17, 0.56, 0.17), 0x2e2826, 0, -0.28, 0)]));
    root.add(l);
    legs.push(l);
  }
  root.userData.legs = legs;
  return root;
}

export function makeBird(body = 0xd8322c, wing = 0x2a6fd6, tail = 0xf2c230) {
  const root = new THREE.Group();
  root.add(bakedMesh([
    piece(new Box(0.2, 0.2, 0.5), body, 0, 0, 0),
    piece(new Box(0.18, 0.18, 0.2), body, 0, 0.06, 0.3),
    piece(new Cone(0.06, 0.16, 4), 0xf3e3b0, 0, 0.03, 0.46, Math.PI / 2, 0, 0),
    piece(new Box(0.12, 0.04, 0.45), tail, 0, -0.02, -0.42),
  ], VC, false));
  const wings = [];
  for (const s of [1, -1]) {
    const w = new THREE.Group();
    w.position.set(0.1 * s, 0.04, 0);
    w.add(bakedMesh([piece(new Box(0.7, 0.03, 0.3), wing, 0.35 * s, 0, 0)], VC, false));
    root.add(w);
    wings.push(w);
  }
  root.userData.wings = wings;
  return root;
}

/* ---------------- props ---------------- */
export function makeIdol() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(bake([
    piece(new Box(0.5, 0.12, 0.5), 0xffffff, 0, 0.06, 0),
    piece(new Cyl(0.15, 0.21, 0.46, 6), 0xffffff, 0, 0.35, 0),
    piece(new Ico(0.2, 0), 0xffffff, 0, 0.75, 0),
    piece(new Cone(0.09, 0.22, 4), 0xffffff, 0.13, 0.95, 0, 0, 0, -0.4),
    piece(new Cone(0.09, 0.22, 4), 0xffffff, -0.13, 0.95, 0, 0, 0, 0.4),
  ]), new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xffc23a, emissive: 0x6a4200, emissiveIntensity: 0.9, flatShading: true }));
  m.castShadow = true;
  g.add(m);
  return g;
}

export function makeMarker(color = 0xffd23f) {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new Cyl(2.4, 2.4, 40, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  beam.position.y = 20;
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.6, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.15;
  const arrow = new THREE.Mesh(new Cone(0.7, 1.4, 4), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.5, flatShading: true }));
  arrow.rotation.x = Math.PI;
  arrow.position.y = 4;
  g.add(beam, ring, arrow);
  g.userData = { beam, ring, arrow };
  return g;
}
export function makeRing(color = 0xff8a3a) {
  const m = new THREE.Mesh(new Torus(4.2, 0.4, 8, 32), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.55, flatShading: true }));
  return m;
}

export function makeCage() {
  const g = new THREE.Group();
  const wood = 0x7a5634, bar = 0x55524c;
  const P = [piece(new Box(2.1, 0.16, 2.1), wood, 0, 0.08, 0), piece(new Box(2.1, 0.14, 2.1), wood, 0, 1.75, 0)];
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) P.push(piece(new Box(0.14, 1.7, 0.14), wood, x, 0.9, z));
  for (let i = -3; i <= 3; i++) {
    P.push(piece(new Cyl(0.035, 0.035, 1.6, 4), bar, i * 0.28, 0.9, -1), piece(new Cyl(0.035, 0.035, 1.6, 4), bar, 1, 0.9, i * 0.28), piece(new Cyl(0.035, 0.035, 1.6, 4), bar, -1, 0.9, i * 0.28));
  }
  g.add(bakedMesh(P));
  const door = new THREE.Group();
  door.position.set(-1, 0, 1);
  const D = [piece(new Box(2.0, 0.1, 0.08), wood, 1, 0.25, 0), piece(new Box(2.0, 0.1, 0.08), wood, 1, 1.55, 0)];
  for (let i = 0; i <= 6; i++) D.push(piece(new Cyl(0.035, 0.035, 1.4, 4), bar, 0.14 + i * 0.29, 0.9, 0));
  D.push(piece(new Box(0.16, 0.22, 0.12), 0xb8a040, 1.9, 0.9, 0.04));
  door.add(bakedMesh(D));
  g.add(door);
  const birds = [];
  for (const [x, c] of [[-0.4, [0xd8322c, 0x2a6fd6, 0xf2c230]], [0.45, [0x2fb34a, 0xf2c230, 0x2a6fd6]]]) {
    const b = makeBird(...c);
    b.position.set(x, 0.55, 0);
    b.userData.wings.forEach(w => { w.rotation.z = 0; });
    g.add(b);
    birds.push(b);
  }
  g.userData = { door, birds };
  return g;
}

export function makeMask() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(bake([
    piece(new Ico(0.42, 1), 0x2fbf7a, 0, 0, 0, 0, 0, 0, 1, 1.2, 0.45),
    piece(new Box(0.14, 0.08, 0.1), 0x0c3a22, 0.14, 0.12, 0.17),
    piece(new Box(0.14, 0.08, 0.1), 0x0c3a22, -0.14, 0.12, 0.17),
    piece(new Box(0.2, 0.05, 0.1), 0x0c3a22, 0, -0.22, 0.17),
    piece(new Cone(0.12, 0.3, 4), 0xffc23a, 0, 0.55, 0),
  ]), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x0a4a2a, emissiveIntensity: 0.8, flatShading: true }));
  g.add(m);
  return g;
}
export function makeLogbook() {
  return bakedMesh([piece(new Box(0.55, 0.12, 0.72), 0x6a3a1e, 0, 0.06, 0), piece(new Box(0.5, 0.05, 0.66), 0xf0e6cc, 0, 0.13, 0), piece(new Box(0.08, 0.02, 0.7), 0xd64b2a, 0.18, 0.16, 0)]);
}

/* ---------------- vegetation shapes (one geometry each; instanced by the world) ---------------- */
export function treeGeometry() {
  return bake([
    piece(new Cyl(0.42, 0.75, 10, 7), 0x5a4030, 0, 5, 0),
    piece(new Cyl(0.08, 0.3, 3, 4), 0x5a4030, 0.9, 7.5, 0.2, 0, 0, -0.9),
    piece(new Ico(3.6, 0), 0x2f6b2a, 0, 10.6, 0, 0, 0, 0, 1.25, 0.75, 1.25),
    piece(new Ico(2.7, 0), 0x3a7d2f, 2.0, 9.4, 0.9),
    piece(new Ico(2.6, 0), 0x2b5f27, -1.7, 9.8, -1.2),
    piece(new Ico(2.1, 0), 0x3f8a34, 0.3, 12.4, -0.3),
  ]);
}
export function palmGeometry() {
  const P = [];
  let x = 0, y = 0, tilt = 0;
  for (let i = 0; i < 4; i++) {
    const len = 2.3;
    tilt += 0.09;
    P.push(piece(new Cyl(0.2 - i * 0.02, 0.27 - i * 0.02, len, 6), i % 2 ? 0x8a6a45 : 0x7a5c3c, x + Math.sin(tilt) * len / 2, y + Math.cos(tilt) * len / 2, 0, 0, 0, -tilt));
    x += Math.sin(tilt) * len;
    y += Math.cos(tilt) * len;
  }
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * Math.PI * 2;
    // a leaf hangs out and down from the crown
    const leaf = leafGeo(1.0, 3.6);
    P.push(piece(leaf, k % 2 ? 0x4a8f2e : 0x3b7a27, x, y, 0, 0.42 + (k % 3) * 0.1, a, 0));
  }
  for (let k = 0; k < 3; k++) P.push(piece(new Ico(0.2, 0), 0x6a4a22, x + Math.cos(k * 2.1) * 0.25, y - 0.25, Math.sin(k * 2.1) * 0.25));
  return bake(P);
}
export function bushGeometry() {
  return bake([
    piece(new Ico(1.3, 0), 0x3d7d2c, 0, 0.85, 0, 0, 0, 0, 1.3, 0.8, 1.3),
    piece(new Ico(0.95, 0), 0x4c9135, 0.95, 0.65, 0.3),
    piece(new Ico(0.85, 0), 0x356f28, -0.75, 0.6, -0.55),
  ]);
}
export function fernGeometry() {
  const P = [];
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2 + 0.3;
    const leaf = leafGeo(0.4, 1.5);
    P.push(piece(leaf, k % 2 ? 0x5aa03c : 0x4a8f30, 0, 0.25, 0, -0.55, a, 0));
  }
  return bake(P);
}
export function rockGeometry() { return bake([piece(new Dodeca(1, 0), 0x8a8478, 0, 0.35, 0)]); }
export function flowerGeometry() {
  return bake([
    piece(new Ico(0.7, 0), 0x3f8a30, 0, 0.5, 0, 0, 0, 0, 1.2, 0.7, 1.2),
    piece(new Ico(0.18, 0), 0xff5b6e, 0.3, 0.95, 0.2), piece(new Ico(0.18, 0), 0xffd23f, -0.35, 0.85, 0.1), piece(new Ico(0.18, 0), 0xff7aa8, 0, 0.9, -0.35),
  ]);
}

/* ---------------- plants and props for the outer islands ---------------- */
export function pineGeometry(snow = false) {
  const P = [piece(new Cyl(0.22, 0.38, 3.2, 6), 0x5a4030, 0, 1.6, 0)];
  const tiers = [[2.6, 3.2, 3.6], [2.1, 2.8, 5.3], [1.55, 2.4, 6.9], [1.0, 2.0, 8.3]];
  tiers.forEach(([r, h, y], i) => {
    P.push(piece(new Cone(r, h, 7), i % 2 ? 0x2f5a3a : 0x274f33, 0, y, 0, 0, i * 0.4, 0));
    if (snow) P.push(piece(new Cone(r * 0.62, h * 0.42, 7), 0xf2f6f8, 0, y + h * 0.31, 0, 0, i * 0.4, 0));
  });
  return bake(P);
}
export function deadTreeGeometry() {
  return bake([
    piece(new Cyl(0.18, 0.42, 6.5, 5), 0x2e2724, 0, 3.25, 0, 0.05, 0, 0.04),
    piece(new Cyl(0.06, 0.16, 2.8, 4), 0x2e2724, 0.75, 5.4, 0.1, 0, 0, -0.85),
    piece(new Cyl(0.05, 0.13, 2.2, 4), 0x3a302b, -0.7, 4.6, -0.3, 0.3, 0, 0.95),
    piece(new Cyl(0.04, 0.1, 1.6, 4), 0x3a302b, 0.1, 6.6, 0.55, 0.8, 0, 0.1),
  ]);
}
export function blossomGeometry() {
  return bake([
    piece(new Cyl(0.26, 0.45, 5.5, 6), 0x5a3b3a, 0, 2.75, 0, 0, 0, 0.06),
    piece(new Cyl(0.08, 0.2, 2.4, 4), 0x5a3b3a, 0.8, 5.0, 0.1, 0, 0, -0.8),
    piece(new Ico(2.6, 0), 0xf2a6c8, 0.2, 6.6, 0, 0, 0, 0, 1.25, 0.8, 1.25),
    piece(new Ico(1.9, 0), 0xf7c3db, 1.8, 6.0, 0.7),
    piece(new Ico(1.8, 0), 0xe58cb8, -1.4, 6.2, -0.9),
    piece(new Ico(1.4, 0), 0xfad7e6, 0.1, 7.9, -0.2),
  ]);
}
export function mushroomGeometry() {
  return bake([
    piece(new Cyl(0.16, 0.22, 0.9, 6), 0xf3ead8, 0, 0.45, 0),
    piece(new Sph(0.62, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0xffffff, 0, 0.82, 0, 0, 0, 0, 1, 0.75, 1),
    piece(new Cyl(0.11, 0.15, 0.55, 5), 0xf3ead8, 0.55, 0.27, 0.25),
    piece(new Sph(0.36, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), 0xffffff, 0.55, 0.52, 0.25, 0, 0, 0, 1, 0.75, 1),
  ]);
}
export function grassGeometry() {
  const P = [];
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2 + 0.4, g = new THREE.PlaneGeometry(0.16, 0.75);
    g.translate(0, 0.37, 0);
    P.push(piece(g, k % 2 ? 0x5c9a3a : 0x4c8a32, Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12, 0.28 * (k % 2 ? 1 : -1), a, 0.22));
  }
  return bake(P);
}
export function coralGeometry() {
  const P = [];
  const cols = [0xff7a8a, 0xff9f4a, 0xb07ae0, 0xffd06a];
  for (let k = 0; k < 7; k++) {
    const a = k * 2.4, r = 0.25 + (k % 3) * 0.3, h = 0.5 + (k % 4) * 0.35;
    P.push(piece(new Cyl(0.06, 0.12, h, 4), cols[k % 4], Math.cos(a) * r, h / 2, Math.sin(a) * r, Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3));
    P.push(piece(new Ico(0.16, 0), cols[(k + 1) % 4], Math.cos(a) * r * 1.2, h, Math.sin(a) * r * 1.2));
  }
  P.push(piece(new Ico(0.55, 0), 0xe86a7a, 0, 0.25, 0, 0, 0, 0, 1.3, 0.6, 1.3));
  return bake(P);
}
