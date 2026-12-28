// Builds the four outer islands in 3D: ground colours, which plants grow where, the buildings,
// and the things that move or hurt there (lava, steam vents, a lighthouse beam, snow, glowing spores).
import * as THREE from '../lib/three.min.js';
import { clamp, lerp, mulberry32 } from './noise.js';
import { WATER } from './terrain.js';
import { piece, bakedMesh } from './models.js';

const { BoxGeometry: Box, CylinderGeometry: Cyl, ConeGeometry: Cone, IcosahedronGeometry: Ico, SphereGeometry: Sph, TorusGeometry: Torus, DodecahedronGeometry: Dodeca } = THREE;
const C = h => new THREE.Color(h);
const TAU = Math.PI * 2;

/* ---------- ground colours ---------- */
const PAL = {
  ember: { wet: C(0x2c2a28), sand: C(0x3b3734), rock: C(0x45403d), ash: C(0x6e6862), ash2: C(0x605a55), basalt: C(0x4f4a46), basalt2: C(0x5a514a), moss: C(0x4d5a34), rim: C(0x7a3c28) },
  coral: { lagoon: C(0xeadcb0), bed: C(0xe39a8c), beach: C(0xf4ecd2), rock: C(0xbba98c), grass: C(0x7fae4e), grass2: C(0x6a9a40), dune: C(0xcdcf8c) },
  frost: { wet: C(0x6c6f70), shingle: C(0x9a9a94), ice: C(0xc4e8f4), snow: C(0xf3f7fa), snow2: C(0xe2eaf1), rock: C(0x6b7079), frosty: C(0xb6c6ba), pine: C(0x3f5e3c), pine2: C(0x4a6a42) },
  glow: { mud: C(0x3a2f4a), sand: C(0xe7c1c9), rock: C(0x5d4a6e), moss: C(0x2f6b66), violet: C(0x6a4fa0), teal: C(0x2f8a7a), blue: C(0x48707f) },
};
const DEEP = C(0x35505a);
const SHALLOW = C(0x5fc3b4);
export function islandColor(I, h, ny, x, z, n, out) {
  shade(I, h, ny, x, z, n, out);
  // under water the floor takes on the sea's tint, then fades to dark blue-grey further down
  if (h < -0.2) out.lerp(SHALLOW, clamp((-h - 0.2) / 3, 0, 0.45));
  if (h < -2.5) out.lerp(DEEP, clamp((-h - 2.5) / 9, 0, 0.85));
  return out;
}
function shade(I, h, ny, x, z, n, out) {
  const P = PAL[I.key], u = x - I.x, v = z - I.z, r = Math.hypot(u, v);
  if (I.key === 'ember') {
    if (h < -0.3) out.copy(P.wet);
    else if (h < 1.9) out.copy(P.sand);
    else if (r < 36 && h > 44) out.copy(P.rim).lerp(P.rock, clamp(n + 0.4, 0, 1) * 0.5);
    else if (ny < 0.72) out.copy(P.rock);
    else if (h < 16 && n > 0.15) out.copy(P.moss);
    else if (h > 38) out.copy(n > 0 ? P.ash : P.ash2);
    else out.copy(n > 0.1 ? P.basalt2 : P.basalt);
  } else if (I.key === 'coral') {
    if (h < -0.3) out.copy(n > 0.3 ? P.bed : P.lagoon);
    else if (h < 1.7) out.copy(P.beach);
    else if (ny < 0.75) out.copy(P.rock);
    else if (h > 5.5) out.copy(n > 0 ? P.grass : P.grass2);
    else out.copy(P.dune).lerp(P.beach, clamp(0.5 - n, 0, 1));
  } else if (I.key === 'frost') {
    const pd = Math.hypot(u - I.pond.u, v - I.pond.v), line = 34 + n * 8;
    if (h < -0.3) out.copy(P.wet);
    else if (h < 1.9) out.copy(P.shingle);
    else if (pd < I.pond.r + 1 && Math.abs(h - I.pond.y) < 0.35) out.copy(P.ice);
    else if (h > line) out.copy(ny < 0.62 ? P.rock : n > 0 ? P.snow : P.snow2);
    else if (ny < 0.68) out.copy(P.rock);
    else if (h > line - 9) out.copy(P.frosty);
    else out.copy(n > 0 ? P.pine : P.pine2);
  } else {
    if (h < -0.3) out.copy(P.mud);
    else if (h < 1.7) out.copy(P.sand);
    else if (ny < 0.72) out.copy(P.rock);
    else if (r < 58) out.copy(P.moss).lerp(P.teal, clamp(n + 0.3, 0, 1) * 0.5);
    else out.copy(n > 0.25 ? P.violet : n < -0.25 ? P.teal : P.blue);
  }
  return out;
}

/* ---------- which plants grow where: [kind, count, test(h, ny, r), scale range, collider, tint] ---------- */
export function islandPlants(I) {
  const T = { dark: [0.45, 0.42, 0.42], ash: [0.75, 0.78, 0.7], olive: [0.62, 0.62, 0.42], dune: [1.15, 1.08, 0.62], light: [1.25, 1.2, 1.05], blue: [0.85, 0.92, 1.05], frost: [0.85, 0.98, 0.95], teal: [0.45, 1.05, 1.0], violet: [1.0, 0.62, 1.25], pine: [0.75, 0.85, 0.8] };
  if (I.key === 'ember') return [
    ['deadtree', 150, (h, ny) => h > 3 && h < 42 && ny > 0.78, [0.7, 1.25], 0.32],
    ['rock', 220, (h) => h > 1.2, [0.6, 2.4], 0.85, T.dark],
    ['fern', 260, (h, ny) => h > 2.2 && h < 30 && ny > 0.75, [0.6, 1.2], 0, T.ash],
    ['bush', 90, (h, ny) => h > 2.2 && h < 14 && ny > 0.8, [0.6, 1.1], 0, T.olive],
    ['grass', 700, (h, ny) => h > 2 && h < 26 && ny > 0.78, [0.8, 1.3], 0, T.olive],
  ];
  if (I.key === 'coral') return [
    ['palm', 260, (h, ny) => h > 0.9 && h < 9 && ny > 0.75, [0.8, 1.3], 0.32],
    ['bush', 110, (h, ny) => h > 1.8 && ny > 0.8, [0.6, 1.2], 0],
    ['grass', 1100, (h, ny) => h > 1.1 && h < 12 && ny > 0.75, [0.8, 1.5], 0, T.dune],
    ['coral', 260, (h) => h < -0.7 && h > -2.4, [0.8, 1.6], 0],
    ['rock', 50, (h) => h > -1.2 && h < 3, [0.5, 1.4], 0.85, T.light],
    ['flower', 40, (h, ny) => h > 2.5 && ny > 0.85, [0.7, 1.1], 0],
  ];
  if (I.key === 'frost') return [
    ['pine', 330, (h, ny) => h > 2.6 && h < 36 && ny > 0.74, [0.75, 1.3], 0.4],
    ['snowpine', 210, (h, ny) => h > 26 && h < 64 && ny > 0.72, [0.7, 1.2], 0.4],
    ['rock', 260, (h) => h > 1, [0.6, 2.6], 0.85, T.blue],
    ['bush', 100, (h, ny) => h > 2.2 && h < 30 && ny > 0.78, [0.6, 1.1], 0, T.pine],
    ['grass', 650, (h, ny) => h > 2 && h < 36 && ny > 0.76, [0.8, 1.3], 0, T.frost],
  ];
  return [
    ['blossom', 140, (h, ny) => h > 3 && ny > 0.8, [0.75, 1.25], 0.4],
    ['mushroom', 520, (h, ny) => h > 1.8 && ny > 0.75, [0.7, 1.8], 0],
    ['fern', 320, (h, ny) => h > 1.8 && ny > 0.75, [0.7, 1.3], 0, T.teal],
    ['flower', 160, (h, ny) => h > 2 && ny > 0.8, [0.7, 1.2], 0],
    ['grass', 1000, (h, ny) => h > 1.8 && ny > 0.76, [0.8, 1.4], 0, T.violet],
    ['bush', 120, (h, ny) => h > 2 && ny > 0.8, [0.6, 1.2], 0, T.teal],
  ];
}
// glowing cap colours for the small instanced mushrooms
export const SHROOM_COLS = [0xff5fd8, 0x46e8ff, 0xa6ff52, 0xffa23f, 0xc77dff];

function softTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 3, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}
let SOFT = null;

/* ---------- the buildings and moving things on one island ---------- */
export function buildIsle(I, K) {
  const { scene, cols, add, glow, box, post, sign, roofPyramid, crate, heightAt } = K;
  const rng = mulberry32(I.seed * 7 + 1), R = (a, b) => a + rng() * (b - a);
  SOFT ||= softTexture();
  const W = (u, v) => ({ x: I.x + u, z: I.z + v });
  const ground = (x, z) => heightAt(x, z);
  const slope = (x, z) => Math.hypot(ground(x + 1.5, z) - ground(x - 1.5, z), ground(x, z + 1.5) - ground(x, z - 1.5)) / 3;
  // the gentlest ground within a few metres of a point
  const gentle = (x, z, rad = 6) => {
    let best = { x, z, s: slope(x, z) };
    for (let a = 0; a < TAU; a += TAU / 8) for (let r = 2; r <= rad; r += 2) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, sl = slope(px, pz); if (sl < best.s - 0.02) best = { x: px, z: pz, s: sl }; }
    return { x: best.x, z: best.z, y: ground(best.x, best.z) };
  };
  const isle = { key: I.key, name: I.name, x: I.x, z: I.z, R: I.R, places: [], idolSpots: [], hazards: [], pads: [], updates: [], residents: [] };
  const resident = (x, z, look, roam = 3) => isle.residents.push({ x, z, look: { pack: null, scarf: null, boots: 0x3b2a1e, ...look }, roam });
  const avoid = (x, z, r) => K.avoid.push({ x, z, r });

  // the dock faces the main island
  const L = Math.hypot(I.x, I.z), dx = -I.x / L, dz = -I.z / L;
  const dock = K.pier(I.x + dx * 212, I.z + dz * 212, dx, dz, I.key, I.name.toUpperCase(), true);
  isle.dock = { ...dock.mid, y: dock.deckY };
  isle.start = dock.land;
  isle.respawn = dock.land;
  isle.places.push({ x: I.x, z: I.z, r: I.R * 1.1, name: I.name });

  // a guide line of markers from the dock to a place
  function trail(from, to, every, make) {
    const D = Math.hypot(to.x - from.x, to.z - from.z), n = Math.floor(D / every);
    for (let k = 1; k < n; k++) {
      const t = k / n, side = (k % 2 ? 1 : -1) * 2.2;
      const x = lerp(from.x, to.x, t) + (to.z - from.z) / D * side, z = lerp(from.z, to.z, t) - (to.x - from.x) / D * side;
      make(x, ground(x, z), z);
    }
  }

  if (I.key === 'ember') {
    const cx = I.x, cz = I.z;
    // lava in the crater
    const lavaGeo = new THREE.CircleGeometry(18, 28);
    lavaGeo.rotateX(-Math.PI / 2);
    const lc = new Float32Array(lavaGeo.attributes.position.count * 3), lp = lavaGeo.attributes.position;
    for (let i = 0; i < lp.count; i++) { const k = 0.5 + 0.5 * Math.sin(lp.getX(i) * 0.9) * Math.cos(lp.getZ(i) * 0.7); lc.set([1, 0.32 + k * 0.45, 0.06 + k * 0.1], i * 3); }
    lavaGeo.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    const lavaMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const lava = new THREE.Mesh(lavaGeo, lavaMat);
    lava.position.set(cx, 51.2, cz);
    scene.add(lava);
    isle.hazards.push({ kind: 'lava', x: cx, z: cz, r: 14.5, top: 52.2, hit: 25, why: 'lava' });
    // smoke rising out of the crater
    const smoke = [];
    for (let k = 0; k < 12; k++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT, color: 0x8d8680, transparent: true, depthWrite: false, opacity: 0 }));
      s.userData.t = k / 12 * 9;
      scene.add(s);
      smoke.push(s);
    }
    // isle.erupt goes from 0 to 1 while the volcano erupts: thicker, darker smoke that rises faster
    isle.erupt = 0;
    const calm = new THREE.Color(0x8d8680), angry = new THREE.Color(0x3a3230);
    isle.updates.push((dt, t) => {
      const e = isle.erupt;
      lavaMat.color.setScalar(0.85 + Math.sin(t * (1.7 + e * 6)) * 0.1 + Math.sin(t * 4.3) * 0.05 + e * 0.1);
      lava.rotation.y = t * 0.03;
      for (const s of smoke) {
        s.userData.t = (s.userData.t + dt * (1 + e * 1.6)) % 9;
        const k = s.userData.t / 9;
        s.position.set(cx + Math.sin(k * 5 + s.id) * 4 + k * 18, 56 + k * 70, cz + Math.cos(k * 4 + s.id) * 4 - k * 6);
        s.scale.setScalar((8 + k * 26) * (1 + e * 0.7));
        s.material.color.copy(calm).lerp(angry, e);
        s.material.opacity = Math.min(1, k * 8) * (1 - k) * (0.55 + e * 0.4);
      }
    });
    isle.crater = { x: cx, y: 54, z: cz };
    // the Volcano Watch station
    const st = I.sites.station, sy = st.y, syaw = Math.atan2(-st.u, -st.v);
    box(st.x, sy - 0.4, st.z, 6, 3.4, 4.6, 0xb8b2a6, syaw);
    roofPyramid(st.x, sy + 3, st.z, 6, 4.6, 1.2, 0x8a4a2a, syaw, 0.4);
    const sf = { x: Math.sin(syaw), z: Math.cos(syaw) };
    add(new Box(1.2, 2.2, 0.12), 0x3a3230, st.x + sf.x * 2.32, sy + 1.1, st.z + sf.z * 2.32, 0, syaw, 0);
    glow(new Box(1.1, 0.8, 0.1), 0xfff1b0, st.x + sf.x * 2.32 + sf.z * 1.9, sy + 1.8, st.z + sf.z * 2.32 - sf.x * 1.9, 0, syaw, 0);
    post(st.x - sf.z * 3.6, sy, st.z + sf.x * 3.6, 0.09, 8, 0x9a9a9a);
    glow(new Ico(0.25, 1), 0xff3a2a, st.x - sf.z * 3.6, sy + 8.1, st.z + sf.x * 3.6);
    crate(st.x + sf.x * 4 - sf.z * 2, st.z + sf.z * 4 + sf.x * 2, 1.0, syaw);
    sign(st.x + sf.x * 7 + sf.z * 4, st.z + sf.z * 7 - sf.x * 4, syaw, 'VOLCANO WATCH', '#4a2a1e');
    isle.station = { x: st.x + sf.x * 4, z: st.z + sf.z * 4, y: sy };
    resident(st.x + sf.x * 5 + sf.z * 3, st.z + sf.z * 5 - sf.x * 3, { shirt: 0xf2f0e6, pants: 0x3a3a46, hat: 'cap', hatColor: 0xff7a1a, skin: 0x8d5a3a }, 2.5);
    isle.places.push({ x: st.x, z: st.z, r: 14, name: 'Volcano Watch' });
    avoid(st.x, st.z, 16);
    // for Eruption!: a beam in front of the station, two seismic sensors on the lower slopes, open water to escape to
    isle.start2 = { x: st.x + sf.x * 9 - sf.z * 5, z: st.z + sf.z * 9 + sf.x * 5 };
    isle.sensors = [2.0, 4.0].map(a => gentle(cx + Math.cos(a) * 80, cz + Math.sin(a) * 80));
    isle.escape = { x: I.x + dx * 300, z: I.z + dz * 300 };
    // stone cairns guide the way up
    const cairn = (x, y, z) => { for (let k = 0; k < 3; k++) add(new Dodeca(0.55 - k * 0.14, 0), k % 2 ? 0x5a534c : 0x4a4440, x, y + 0.3 + k * 0.62, z, 0, k, 0); cols.circle(x, z, 0.5, y - 1, y + 1.8); };
    trail(isle.start, isle.station, 22, cairn);
    // samples to collect on the crater rim, and steam vents on the way up
    isle.samples = [];
    for (const a of [2.6, 4.4, 0.9]) {
      let best = null;
      let br = 30;
      for (let r = 22; r < 40; r += 0.5) { const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = ground(x, z); if (!best || h > best.y) { best = { x, z, y: h }; br = r; } }
      // just over the top of the rim, on the outside where you can walk round to the next one
      const x = cx + Math.cos(a) * (br + 2.5), z = cz + Math.sin(a) * (br + 2.5);
      isle.samples.push({ x, z, y: ground(x, z) });
    }
    const vents = [];
    for (const [a, r] of [[2.75, 104], [2.95, 82], [2.55, 70], [3.3, 58], [2.2, 50], [0.4, 66], [4.2, 74]]) {
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = ground(x, z);
      add(new Cone(1.4, 0.9, 7), 0x3a3330, x, y + 0.3, z);
      glow(new Cyl(0.45, 0.45, 0.1, 7), 0xff7a2a, x, y + 0.78, z);
      const v = { x, z, y, t: R(0, 5), on: false, period: R(4.2, 6.5) };
      vents.push(v);
      isle.hazards.push({ kind: 'vent', vent: v, x, z, r: 2.3, top: y + 4.5, hit: 16, why: 'steam' });
    }
    isle.updates.push((dt, t, focus, fx) => {
      for (const v of vents) {
        v.t += dt;
        const ph = v.t % v.period;
        v.on = ph > v.period - 1.3;
        if (fx && Math.abs(focus.x - v.x) < 140 && Math.abs(focus.z - v.z) < 140) {
          if (v.on) fx.emit(v.x, v.y + 0.9, v.z, 3, { color: 0xf2f2f2, speed: 1.2, up: 9, life: 1.1, grav: 2, spread: 0.6 });
          else if (ph > v.period - 2.2 && rng() < 0.3) fx.emit(v.x, v.y + 0.8, v.z, 1, { color: 0xffb36b, speed: 0.6, up: 2, life: 0.6, grav: 1 });
        }
      }
    });
    // high spot on the rim for an idol
    let hi = null;
    for (let a = 0; a < TAU; a += 0.1) for (let r = 22; r < 40; r += 1) { const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = ground(x, z); if (!hi || h > hi.y) hi = { x, z, y: h }; }
    isle.idolSpots.push({ x: hi.x, z: hi.z });
    isle.places.push({ x: cx, z: cz, r: 36, name: 'The Crater' });
  }

  if (I.key === 'coral') {
    const RING = I.ring;
    // the lighthouse on its hill
    const hx = I.x + Math.cos(I.hillA) * RING, hz = I.z + Math.sin(I.hillA) * RING;
    let top = { x: hx, z: hz, y: ground(hx, hz) };
    for (let a = 0; a < TAU; a += 0.3) for (let r = 0; r < 12; r += 2) { const x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r, h = ground(x, z); if (h > top.y) top = { x, z, y: h }; }
    const ly = top.y - 0.6, LH = 15;
    for (let k = 0; k < 6; k++) { const hh = LH / 6, r0 = lerp(2.6, 1.85, k / 6), r1 = lerp(2.6, 1.85, (k + 1) / 6); add(new Cyl(r1, r0, hh, 12), k % 2 ? 0xd8322c : 0xf6f2ea, top.x, ly + k * hh + hh / 2, top.z); }
    add(new Cyl(2.5, 2.3, 0.3, 14), 0x3a3a3a, top.x, ly + LH + 0.15, top.z);
    add(new Torus(2.35, 0.05, 4, 18), 0x2a2a2a, top.x, ly + LH + 1.1, top.z, Math.PI / 2, 0, 0);
    glow(new Cyl(1.25, 1.25, 1.7, 10), 0xfff4b8, top.x, ly + LH + 1.15, top.z);
    add(new Cone(1.6, 1.3, 10), 0xd8322c, top.x, ly + LH + 2.65, top.z);
    const dyaw = Math.atan2(isle.start.x - top.x, isle.start.z - top.z);
    add(new Box(1.2, 2.1, 0.2), 0x2a3440, top.x + Math.sin(dyaw) * 2.55, ly + 1.65, top.z + Math.cos(dyaw) * 2.55, 0, dyaw, 0);
    cols.circle(top.x, top.z, 2.7, ly - 1, ly + LH + 3);
    avoid(top.x, top.z, 7);
    const beam = new THREE.Group();
    beam.position.set(top.x, ly + LH + 1.15, top.z);
    const bm = new THREE.MeshBasicMaterial({ color: 0xfff1a0, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    for (const s of [1, -1]) { const g = new Cone(4, 46, 12, 1, true); g.rotateZ(Math.PI / 2 * s); g.translate(23 * s, 0, 0); beam.add(new THREE.Mesh(g, bm)); }
    scene.add(beam);
    isle.updates.push((dt, t) => { beam.rotation.y = t * 0.7; });
    // keeper's cottage
    const kp = { x: top.x + Math.sin(dyaw) * 9 + Math.cos(dyaw) * 4, z: top.z + Math.cos(dyaw) * 9 - Math.sin(dyaw) * 4 };
    const ky = ground(kp.x, kp.z);
    box(kp.x, ky - 0.5, kp.z, 5, 3, 4, 0xf0ead8, dyaw);
    roofPyramid(kp.x, ky + 2.5, kp.z, 5, 4, 1.3, 0x2a6fd6, dyaw, 0.35);
    avoid(kp.x, kp.z, 5);
    resident(kp.x + Math.sin(dyaw) * 3.5, kp.z + Math.cos(dyaw) * 3.5, { shirt: 0x2a4f8a, pants: 0xe8e0c8, hat: 'cap', hatColor: 0xf6f2ea, skin: 0xd9a77a }, 3);
    resident(isle.start.x - dz * 5, isle.start.z + dx * 5, { shirt: 0xffc94a, pants: 0x3a6a8a, hat: 'wrap', hatColor: 0xf6f2ea, skin: 0xa8714a }, 6);
    isle.places.push({ x: top.x, z: top.z, r: 16, name: 'Lighthouse Point' });
    isle.idolSpots.push({ x: top.x + Math.sin(dyaw) * 4.2, z: top.z + Math.cos(dyaw) * 4.2 });
    // a shipwreck on the outer reef
    const wa = 0.35, wr = RING + 31, wx = I.x + Math.cos(wa) * wr, wz = I.z + Math.sin(wa) * wr, wy = ground(wx, wz);
    const wyaw = wa + 1.2;
    const wreck = bakedMesh([
      piece(new Box(4.6, 2.6, 15), 0x5a3e2a, 0, 0, 0), piece(new Box(4.0, 0.25, 13.4), 0x8a6a45, 0, 1.35, -0.4),
      piece(new Box(3.0, 2.4, 3.2), 0x5a3e2a, 0, -0.1, 8.6, 0, 0, 0, 0.75, 1, 1), piece(new Box(3, 1.8, 3.2), 0x6e4e34, 0, 2.3, -4.8),
      piece(new Cyl(0.22, 0.28, 8, 6), 0x6a4a2a, 0.3, 5, 1.8, 0.25, 0, 0.3), piece(new Box(0.12, 3, 4), 0xe8e0c8, 0.5, 5.8, 1.2, 0, 0, 0.3),
      piece(new Box(0.3, 2.6, 0.3), 0x4a3424, 2.1, 1.5, -6.5), piece(new Box(0.3, 2.2, 0.3), 0x4a3424, -2.1, 1.3, -6.9),
    ]);
    wreck.position.set(wx, Math.max(wy, -2.4) + 0.6, wz);
    wreck.rotation.set(0.1, wyaw, 0.32, 'YXZ');
    wreck.receiveShadow = true;
    scene.add(wreck);
    cols.box(wx, wz, 2.4, 7.6, wyaw, -4, wreck.position.y + 1.45, true);
    isle.places.push({ x: wx, z: wz, r: 18, name: 'Shipwreck Reef' });
    isle.wreck = { x: wx, z: wz };
    // salvage crates float here during the mission
    isle.crateSpots = [];
    for (const [a, r] of [[0.15, RING + 40], [0.62, RING + 36], [-0.3, RING - 30], [1.4, RING - 36], [2.6, RING - 32]]) {
      // outside the reef, move out to sea until it is deep enough; inside, move in toward the middle of the lagoon
      const dir = r > RING ? 1 : -1;
      let p = W(Math.cos(a) * r, Math.sin(a) * r);
      for (let k = 1; k < 40 && -ground(p.x, p.z) < 1.5; k++) p = W(Math.cos(a) * (r + dir * k * 1.5), Math.sin(a) * (r + dir * k * 1.5));
      isle.crateSpots.push(p);
    }
    // beach huts by the dock
    for (const s of [-1, 1]) {
      const p = { x: isle.start.x + dz * 9 * s - dx * 6, z: isle.start.z - dx * 9 * s - dz * 6 }, y = ground(p.x, p.z);
      for (const [a, b] of [[1.3, 1.3], [-1.3, 1.3], [1.3, -1.3], [-1.3, -1.3]]) post(p.x + a, y, p.z + b, 0.12, 1.4, 0x7a5a3a);
      box(p.x, y + 1.4, p.z, 3.2, 0.2, 3.2, 0x9a7a52, 0, { solid: false });
      box(p.x, y + 1.6, p.z, 2.6, 1.6, 2.6, 0xd8c08a, 0);
      add(new Cone(2.8, 2.0, 8), 0xc8a25a, p.x, y + 4.1, p.z);
      cols.box(p.x, p.z, 1.3, 1.3, 0, y + 1.4, y + 3.3);
      avoid(p.x, p.z, 4);
    }
    // for the Atoll Regatta: a start line out past the end of the dock, and a course of rings round the reef in deep water
    const a0 = Math.atan2(dz, dx);
    isle.start2 = { ...W(Math.cos(a0) * 184 - Math.sin(a0) * 7, Math.sin(a0) * 184 + Math.cos(a0) * 7), water: true, r: 7 };
    isle.course = [];
    for (let k = 1; k <= 10; k++) {
      const a = a0 + k / 10 * TAU;
      let r = 174;
      while (r < 214 && -ground(I.x + Math.cos(a) * r, I.z + Math.sin(a) * r) < 5) r += 2;
      isle.course.push(W(Math.cos(a) * r, Math.sin(a) * r));
    }
    isle.keeperLook = { shirt: 0x2a4f8a, pants: 0xe8e0c8, hat: 'cap', hatColor: 0xf6f2ea, skin: 0xd9a77a, pack: null, scarf: null };
    // the sand bar in the lagoon
    isle.idolSpots.push({ x: I.x + 1.5, z: I.z - 1 });
    isle.places.push({ x: I.x, z: I.z, r: 70, name: 'The Lagoon' });
  }

  if (I.key === 'frost') {
    const hut = I.sites.hut, hy = hut.y, hyaw = Math.atan2(isle.start.x - hut.x, isle.start.z - hut.z), hf = { x: Math.sin(hyaw), z: Math.cos(hyaw) };
    box(hut.x, hy - 0.5, hut.z, 7, 3.6, 5, 0x6a4a32, hyaw);
    for (let k = 0; k < 5; k++) add(new Box(7.08, 0.12, 5.08), 0x553a26, hut.x, hy + 0.2 + k * 0.62, hut.z, 0, hyaw, 0);
    roofPyramid(hut.x, hy + 3.1, hut.z, 7, 5, 1.8, 0xeef3f6, hyaw, 0.5);
    add(new Box(0.9, 2.6, 0.9), 0x6f6f72, hut.x - hf.z * 2.4, hy + 3.6, hut.z + hf.x * 2.4);
    add(new Box(1.2, 2.1, 0.12), 0x3a2a1e, hut.x + hf.x * 2.52, hy + 1.05, hut.z + hf.z * 2.52, 0, hyaw, 0);
    for (const s of [1, -1]) glow(new Box(0.9, 0.7, 0.1), 0xffd98a, hut.x + hf.x * 2.52 + hf.z * 2.2 * s, hy + 1.7, hut.z + hf.z * 2.52 - hf.x * 2.2 * s, 0, hyaw, 0);
    for (let k = 0; k < 6; k++) add(new Cyl(0.18, 0.18, 1.6, 6), 0x7a5a3a, hut.x - hf.x * 3.2 + hf.z * (k % 3 - 1) * 0.38, hy + 0.2 + Math.floor(k / 3) * 0.34, hut.z - hf.z * 3.2 - hf.x * (k % 3 - 1) * 0.38, 0, hyaw, Math.PI / 2);
    sign(hut.x + hf.x * 6 + hf.z * 4, hut.z + hf.z * 6 - hf.x * 4, hyaw, 'MOUNTAIN HUT', '#3a2a1e');
    isle.hut = { x: hut.x + hf.x * 4.5, z: hut.z + hf.z * 4.5, y: hy };
    isle.chimney = { x: hut.x - hf.z * 2.4, y: hy + 5, z: hut.z + hf.x * 2.4 };
    resident(hut.x + hf.x * 5 - hf.z * 2.5, hut.z + hf.z * 5 + hf.x * 2.5, { shirt: 0x8a2a2a, pants: 0x3a3a46, hat: 'wrap', hatColor: 0x2a4f8a, skin: 0xc98d5f, scarf: 0xf2c230 }, 2.5);
    isle.places.push({ x: hut.x, z: hut.z, r: 14, name: 'Mountain Hut' });
    avoid(hut.x, hut.z, 13);
    // the summit: a cairn and a flag
    const sm = I.sites.summit, smy = sm.y;
    for (let k = 0; k < 4; k++) add(new Dodeca(0.9 - k * 0.18, 0), k % 2 ? 0x7c8088 : 0x6b7079, sm.x + 1.5, smy + 0.4 + k * 0.7, sm.z, 0, k, 0);
    cols.circle(sm.x + 1.5, sm.z, 0.9, smy - 1, smy + 2.6);
    post(sm.x - 1.5, smy, sm.z, 0.07, 5.5, 0xdddddd);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1, 6, 2), new THREE.MeshLambertMaterial({ color: 0xff7a1a, side: THREE.DoubleSide }));
    flag.position.set(sm.x - 1.5 + 0.9, smy + 4.9, sm.z);
    scene.add(flag);
    K.props.flags.push(flag);
    isle.summit = { x: sm.x, z: sm.z, y: smy };
    isle.climberSpot = { x: sm.x - 3, z: sm.z + 3 };
    isle.places.push({ x: sm.x, z: sm.z, r: 12, name: 'The Summit' });
    isle.idolSpots.push({ x: sm.x + 3.5, z: sm.z - 2 });
    avoid(sm.x, sm.z, 9);
    // trail posts with red tops
    const pole = (x, y, z) => { add(new Cyl(0.08, 0.1, 1.8, 5), 0x7a5a3a, x, y + 0.9, z); add(new Box(0.24, 0.3, 0.24), 0xd8322c, x, y + 1.85, z); cols.circle(x, z, 0.15, y - 1, y + 2); };
    trail(isle.start, isle.hut, 18, pole);
    trail(isle.hut, isle.summit, 16, pole);
    // shiny ice on the pond
    const pw = W(I.pond.u, I.pond.v);
    const ice = new THREE.Mesh(new THREE.CircleGeometry(I.pond.r + 0.8, 28), new THREE.MeshPhongMaterial({ color: 0xdff6ff, shininess: 110, specular: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
    ice.rotation.x = -Math.PI / 2;
    ice.position.set(pw.x, I.pond.y + 0.04, pw.z);
    scene.add(ice);
    isle.ice = { x: pw.x, z: pw.z, r: I.pond.r, y: I.pond.y };
    // for Cold Snap: a beam at the hut, firewood all round the mountain, and stone fire pits to warm up at
    isle.start2 = { x: hut.x + hf.x * 9.5, z: hut.z + hf.z * 9.5 };
    isle.wood = [[20, 128], [100, 58], [22, 66], [-8, 34], [-40, 110]].map(([u, v]) => gentle(I.x + u, I.z + v, 4));
    isle.fires = [I.sites.fire1, { u: 66, v: 92 }, { u: -54, v: 96 }].map(f => {
      const p = f.y != null ? { x: f.x, z: f.z, y: f.y } : gentle(I.x + f.u, I.z + f.v, 4);
      for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; add(new Dodeca(0.32, 0), 0x6b7079, p.x + Math.cos(a) * 0.95, p.y + 0.12, p.z + Math.sin(a) * 0.95, 0, k, 0); }
      for (const a of [0.3, 1.9, 3.5]) add(new Cyl(0.13, 0.13, 1.3, 5), 0x5a3e2a, p.x, p.y + 0.22, p.z, 0, a, Math.PI / 2);
      cols.circle(p.x, p.z, 0.9, p.y - 1, p.y + 0.35);
      avoid(p.x, p.z, 3);
      return p;
    });
    isle.places.push({ x: pw.x, z: pw.z, r: I.pond.r + 3, name: 'Frozen Pond' });
    isle.idolSpots.push({ x: pw.x + 2, z: pw.z - 3 });
    avoid(pw.x, pw.z, I.pond.r + 1);
    isle.updates.push((dt, t, focus, fx) => {
      if (fx && rng() < dt * 3 && Math.abs(focus.x - isle.chimney.x) < 150 && Math.abs(focus.z - isle.chimney.z) < 150) fx.emit(isle.chimney.x, isle.chimney.y, isle.chimney.z, 1, { color: 0xb9b9bd, speed: 0.4, up: 2.2, life: 2.4, grav: -0.2 });
    });
  }

  if (I.key === 'glow') {
    // giant mushrooms; the spotted ones are bouncy
    const COLS = { m: 0xff4fd8, c: 0x3fe8ff, l: 0x9bff4a, o: 0xffa23f, v: 0xb77dff };
    const GIANTS = [
      [33, -8, 3.6, 4.2, 'm', 1], [40, -15, 8.6, 3.6, 'c', 1], [47, -8, 13.6, 3.6, 'l', 0],
      [-30, 22, 4, 4.0, 'c', 1], [-37, 29, 9, 3.6, 'o', 1], [-31, 36, 14.2, 3.7, 'm', 0],
      [-8, -44, 4.4, 4.4, 'l', 1], [-1, -51, 9.6, 3.6, 'm', 1], [-9, -57, 15, 3.9, 'c', 0],
      // squat springy ones you can jump onto from the ground, to start each climb
      [27.5, -3, 0.35, 2.0, 'v', 1], [-24.5, 16.5, 0.35, 2.0, 'l', 1], [-13.5, -39, 0.35, 2.0, 'o', 1],
      [62, 40, 11, 5.5, 'o', 0], [-66, -30, 13, 6, 'v', 0], [24, 70, 8, 5, 'm', 0], [-52, 62, 5, 4.6, 'l', 1],
      [74, -50, 9, 5, 'v', 0], [-84, 10, 6.5, 4.6, 'o', 1], [6, 94, 12, 5.8, 'c', 0], [96, 14, 6, 4.2, 'l', 1], [-22, -90, 10, 5.4, 'o', 0],
    ];
    isle.giants = [];
    for (const [u, v, h, cr, ck, bouncy] of GIANTS) {
      const p = W(u, v), y = ground(p.x, p.z) - 0.3, sr = clamp(cr * 0.2, 0.55, 1.3);
      add(new Cyl(sr * 0.8, sr, h + 0.3, 8), 0xf1e6d2, p.x, y + (h + 0.3) / 2, p.z);
      add(new Cyl(sr * 1.6, sr * 1.15, 0.25, 8), 0xe8dcc6, p.x, y + h * 0.7, p.z);
      glow(new Sph(cr, 10, 5, 0, TAU, 0, Math.PI / 2), COLS[ck], p.x, y + h, p.z, 0, 0, 0, 1, 0.45, 1);
      add(new Cyl(cr * 0.98, cr * 0.7, 0.3, 10), 0xd8c8b4, p.x, y + h - 0.1, p.z);
      const spots = bouncy ? 7 : 4;
      for (let k = 0; k < spots; k++) {
        const a = k / spots * TAU + u, rr = cr * (bouncy ? 0.55 : 0.75), sy = Math.sqrt(Math.max(0, 1 - (rr / cr) ** 2)) * cr * 0.45;
        add(new Ico(bouncy ? 0.42 : 0.22, 0), 0xffffff, p.x + Math.cos(a) * rr, y + h + sy, p.z + Math.sin(a) * rr, 0, 0, 0, 1, 0.5, 1);
      }
      if (bouncy) add(new Ico(0.5, 0), 0xffffff, p.x, y + h + cr * 0.45, p.z, 0, 0, 0, 1, 0.4, 1);
      cols.circle(p.x, p.z, sr + 0.1, y - 1, y + h);
      const capTop = y + h + cr * 0.45 * 0.92;
      cols.box(p.x, p.z, cr * 0.72, cr * 0.72, 0, y + h - 0.35, capTop);
      if (bouncy) isle.pads.push({ x: p.x, z: p.z, hw: cr * 0.72, top: capTop, v: 16.5 });
      isle.giants.push({ x: p.x, z: p.z, top: capTop, bouncy: !!bouncy });
      avoid(p.x, p.z, cr + 0.5);
    }
    // each springy cap throws you 2.5 m higher than the next cap up its staircase (gravity is 20), so every climb is in reach
    for (const pd of isle.pads) {
      let rise = 0;
      for (const g of isle.giants) { const d = Math.hypot(g.x - pd.x, g.z - pd.z); if (d > 1 && d < 12 && g.top > pd.top) rise = Math.max(rise, g.top - pd.top); }
      if (rise > 0) pd.v = Math.max(pd.v, Math.sqrt(2 * 20 * (rise + 2.5)));
    }
    // spores for the mission: above the three tallest caps and the middle ones; each climb starts on a squat spotted cap
    isle.sporeSpots = [2, 5, 8, 1, 4, 7].map(i => { const g = isle.giants[i], pad = isle.giants[9 + Math.floor(i / 3)]; return { x: g.x, z: g.z, y: g.top + (g.bouncy ? 4 : 1.2), pad }; });
    isle.idolSpots.push({ x: isle.giants[8].x, z: isle.giants[8].z, y: isle.giants[8].top });
    // the stone circle round the pond
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * TAU + 0.2, p = W(Math.cos(a) * 20, Math.sin(a) * 20), y = ground(p.x, p.z), hh = R(3.2, 4.6);
      box(p.x, y - 0.5, p.z, 1.4, hh + 0.5, 0.9, 0x6e6478, -a + Math.PI / 2);
      add(new Box(1.5, 0.3, 1.0), 0x3a8a6a, p.x, y + hh + 0.1, p.z, 0, -a + Math.PI / 2, 0);
      if (k % 3 === 0) glow(new Box(0.35, 0.35, 0.95), 0x7df9ff, p.x, y + hh * 0.6, p.z, 0, -a + Math.PI / 2, 0);
    }
    isle.places.push({ x: I.x, z: I.z, r: 30, name: 'Stone Circle' });
    isle.idolSpots.push({ x: I.x + 2, z: I.z + 22.5 });
    // the spore keeper's house: a mushroom you could live in
    const mh = { x: isle.start.x - dx * 14 + dz * 8, z: isle.start.z - dz * 14 - dx * 8 }, my = ground(mh.x, mh.z) - 0.3, myaw = Math.atan2(isle.start.x - mh.x, isle.start.z - mh.z), mf = { x: Math.sin(myaw), z: Math.cos(myaw) };
    add(new Cyl(2.6, 3.0, 5.6, 12), 0xf1e6d2, mh.x, my + 2.8, mh.z);
    glow(new Sph(6.2, 12, 6, 0, TAU, 0, Math.PI / 2), 0xffa23f, mh.x, my + 5.4, mh.z, 0, 0, 0, 1, 0.5, 1);
    add(new Cyl(6.1, 4.2, 0.3, 12), 0xd8c8b4, mh.x, my + 5.3, mh.z);
    add(new Box(1.1, 2.0, 0.2), 0x5a3a2a, mh.x + mf.x * 2.85, my + 1.3, mh.z + mf.z * 2.85, 0, myaw, 0);
    for (const s of [1, -1]) glow(new Cyl(0.42, 0.42, 0.12, 10), 0xfff1a8, mh.x + mf.x * 2.75 + mf.z * 1.6 * s, my + 3.2, mh.z + mf.z * 2.75 - mf.x * 1.6 * s, Math.PI / 2, myaw, 0);
    cols.circle(mh.x, mh.z, 3.1, my - 1, my + 5.6);
    avoid(mh.x, mh.z, 7.5);
    isle.places.push({ x: mh.x, z: mh.z, r: 10, name: 'Spore Keeper’s House' });
    // for Catch the Wisp: a beam by the house, and open ground for the wisp to rest on
    isle.start2 = { x: mh.x + mf.x * 9 - mf.z * 4, z: mh.z + mf.z * 9 + mf.x * 4 };
    isle.wispSpots = [];
    for (let a = 0; a < TAU; a += 0.5) for (const r of [35, 60, 85, 105]) {
      const x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r;
      if (ground(x, z) > 2 && slope(x, z) < 0.5 && !K.avoid.some(o => Math.hypot(o.x - x, o.z - z) < o.r + 2)) isle.wispSpots.push({ x, z });
    }
    resident(mh.x + mf.x * 5, mh.z + mf.z * 5, { shirt: 0x6a4fa0, pants: 0x2f6b66, hat: 'safari', hatColor: 0xff4fd8, skin: 0xb97f52 }, 4);
    // glowing spores drifting over the hollow
    const NS = 160, sp = new Float32Array(NS * 3), base = [];
    for (let k = 0; k < NS; k++) { const a = rng() * TAU, r = Math.sqrt(rng()) * 110; base.push([I.x + Math.cos(a) * r, R(1.5, 12), I.z + Math.sin(a) * r, rng() * 10]); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const spores = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.55, map: SOFT, color: 0xbaffef, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    spores.frustumCulled = false;
    scene.add(spores);
    isle.updates.push((dt, t) => {
      for (let k = 0; k < NS; k++) { const b = base[k]; sp[k * 3] = b[0] + Math.sin(t * 0.3 + b[3]) * 3; sp[k * 3 + 1] = ground(b[0], b[2]) + b[1] + Math.sin(t * 0.7 + b[3] * 2) * 0.8; sp[k * 3 + 2] = b[2] + Math.cos(t * 0.25 + b[3]) * 3; }
      sg.attributes.position.needsUpdate = true;
    });
  }

  // more idols: spread over the rest of the island
  {
    const r2 = mulberry32(I.seed + 99), cand = [];
    for (let k = 0; k < 1500 && cand.length < 220; k++) {
      const a = r2() * TAU, r = Math.sqrt(r2()) * I.R * 1.05, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r, h = ground(x, z);
      if (h < 1.2 || K.avoid.some(o => Math.hypot(o.x - x, o.z - z) < o.r + 1)) continue;
      cand.push({ x, z, h });
    }
    while (isle.idolSpots.length < 5 && cand.length) {
      let best = null, bd = -1;
      for (const c of cand) { const d = Math.min(...isle.idolSpots.map(o => Math.hypot(o.x - c.x, o.z - c.z)), Math.hypot(c.x - isle.start.x, c.z - isle.start.z)) + c.h * 0.4; if (d > bd) { bd = d; best = c; } }
      isle.idolSpots.push({ x: best.x, z: best.z });
    }
  }
  return isle;
}
