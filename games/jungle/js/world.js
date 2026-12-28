// Builds the island in 3D: terrain, water, sky, sun, jungle plants, buildings and collision shapes.
import * as THREE from '../lib/three.min.js';
import { generateTerrain, SITES, LAKE, SIZE, HALF, SEGS, CELL, WATER } from './terrain.js';
import { mulberry32, clamp, lerp, smoothstep } from './noise.js';
import { piece, bake, VC, VC2, treeGeometry, palmGeometry, bushGeometry, fernGeometry, rockGeometry, flowerGeometry, makeCage, makeMask, makeLogbook,
  pineGeometry, deadTreeGeometry, blossomGeometry, mushroomGeometry, grassGeometry, coralGeometry } from './models.js';
import { ISLANDS, generateIsland, OCEAN, WORLD_R, MAP } from './islands.js';
import { buildIsle, islandColor, islandPlants, SHROOM_COLS } from './isles.js';

const { BoxGeometry: Box, CylinderGeometry: Cyl, ConeGeometry: Cone, IcosahedronGeometry: Ico } = THREE;
export const STEP = 0.75;

/* ---------- collision shapes in a coarse grid ---------- */
class Colliders {
  constructor() { this.C = 16; this.cells = new Map(); this.list = []; }
  key(cx, cz) { return (cx + 200) * 1000 + (cz + 200); }
  insert(o, minx, minz, maxx, maxz) {
    const C = this.C, m = 3;
    for (let cx = Math.floor((minx - m) / C); cx <= Math.floor((maxx + m) / C); cx++)
      for (let cz = Math.floor((minz - m) / C); cz <= Math.floor((maxz + m) / C); cz++) {
        const k = this.key(cx, cz);
        if (!this.cells.has(k)) this.cells.set(k, []);
        this.cells.get(k).push(o);
      }
    this.list.push(o);
    return o;
  }
  circle(x, z, r, bottom = -1e9, top = 1e9, veg = false) { return this.insert({ t: 0, x, z, r, bottom, top, veg }, x - r, z - r, x + r, z + r); }
  box(x, z, hw, hd, rot, bottom, top, walk = true) {
    const R = Math.hypot(hw, hd);
    return this.insert({ t: 1, x, z, hw, hd, c: Math.cos(rot), s: Math.sin(rot), bottom, top, walk }, x - R, z - R, x + R, z + R);
  }
  ramp(x, z, hw, hd, rot, y0, y1) {
    const R = Math.hypot(hw, hd);
    return this.insert({ t: 2, x, z, hw, hd, c: Math.cos(rot), s: Math.sin(rot), y0, y1, bottom: Math.min(y0, y1) - 1, top: Math.max(y0, y1) }, x - R, z - R, x + R, z + R);
  }
  query(x, z) { return this.cells.get(this.key(Math.floor(x / this.C), Math.floor(z / this.C))) || []; }
}

export function buildWorld(scene, { shadows = true } = {}) {
  const T = generateTerrain();
  const isl = ISLANDS.map(d => generateIsland(JSON.parse(JSON.stringify(d))));
  // one height for the whole sea: the main island, the outer islands and the sea floor between
  function heightAt(x, z) {
    let h = T.heightAt(x, z);
    for (const I of isl) if (I.contains(x, z)) { const g = I.heightAt(x, z); if (g > h) h = g; }
    return h;
  }
  function normalAt(x, z) {
    const e = 1.5, hx = heightAt(x + e, z) - heightAt(x - e, z), hz = heightAt(x, z + e) - heightAt(x, z - e);
    const nx = -hx / (2 * e), nz = -hz / (2 * e), l = Math.hypot(nx, 1, nz);
    return { x: nx / l, y: 1 / l, z: nz / l };
  }
  const cols = new Colliders();
  const rng = mulberry32(4242);
  const R = (a, b) => a + rng() * (b - a);

  /* ---------- terrain mesh ---------- */
  {
    const V = SEGS + 1, H = T.heights;
    const tris = SEGS * SEGS * 2, pos = new Float32Array(tris * 9), nor = new Float32Array(tris * 9), col = new Float32Array(tris * 9);
    const c = new THREE.Color(), tmp = new THREE.Color();
    const C = {
      grassA: new THREE.Color(0x3f7a2e), grassB: new THREE.Color(0x4e8c34), grassC: new THREE.Color(0x2f6526),
      high: new THREE.Color(0x76964a), sand: new THREE.Color(0xdcc98e), wet: new THREE.Color(0xb8a878), mud: new THREE.Color(0x6f5d3c),
      road: new THREE.Color(0xa47d4f), road2: new THREE.Color(0x8f6b42), rock: new THREE.Color(0x7d7668), pad: new THREE.Color(0x8a7a52),
    };
    let o = 0;
    const tri = (ia, ib, ic) => {
      const ax = -HALF + (ia % V) * CELL, az = -HALF + Math.floor(ia / V) * CELL;
      const bx = -HALF + (ib % V) * CELL, bz = -HALF + Math.floor(ib / V) * CELL;
      const cx = -HALF + (ic % V) * CELL, cz = -HALF + Math.floor(ic / V) * CELL;
      const ay = H[ia], by = H[ib], cy = H[ic];
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const h = (ay + by + cy) / 3, mx = (ax + bx + cx) / 3, mz = (az + bz + cz) / 3;
      const rd = (T.roadD[ia] + T.roadD[ib] + T.roadD[ic]) / 3, rv = (T.riverD[ia] + T.riverD[ib] + T.riverD[ic]) / 3;
      const n = T.N.noise(mx * 0.05, mz * 0.05);
      let onPad = false;
      for (const k in SITES) { const s = SITES[k]; if (Math.hypot(mx - s.x, mz - s.z) < s.r - 2) onPad = true; }
      if (h < -0.4) c.copy(C.wet);
      else if (h < 1.6 && rv > 30) c.copy(C.sand);
      else if (rd < 4.3) c.copy(n > 0 ? C.road : C.road2);
      else if (ny < 0.72) c.copy(C.rock);
      else if (h < 3.5 && rv < 26) c.copy(C.mud);
      else if (onPad) c.copy(C.pad).lerp(C.grassB, 0.35 + n * 0.3);
      else if (h > 34) c.copy(C.high).lerp(C.grassB, clamp(n + 0.3, 0, 1));
      else c.copy(n > 0.25 ? C.grassB : n < -0.25 ? C.grassC : C.grassA);
      if (rd >= 4.3 && rd < 6 && c !== C.road) c.lerp(C.road2, 0.45);
      const j = 0.94 + ((Math.sin(mx * 12.9898 + mz * 78.233) * 43758.5453) % 1 + 1) % 1 * 0.12;
      tmp.copy(c).multiplyScalar(j);
      for (const [x, y, z] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
        pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
        col[o] = tmp.r; col[o + 1] = tmp.g; col[o + 2] = tmp.b;
        o += 3;
      }
    };
    for (let iz = 0; iz < SEGS; iz++) for (let ix = 0; ix < SEGS; ix++) {
      const a = iz * V + ix, b = (iz + 1) * V + ix, cc = (iz + 1) * V + ix + 1, d = iz * V + ix + 1;
      tri(a, b, d);
      tri(b, cc, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    ground.receiveShadow = true;
    scene.add(ground);
  }

  /* ---------- sky, fog, light ---------- */
  const HORIZON = new THREE.Color(0xd6efe6), ZENITH = new THREE.Color(0x4fa6dc);
  scene.fog = new THREE.Fog(HORIZON.getHex(), 70, 340);
  const skyGeo = new THREE.SphereGeometry(390, 24, 12);
  {
    const p = skyGeo.attributes.position, cArr = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { c.copy(HORIZON).lerp(ZENITH, clamp(p.getY(i) / 230, 0, 1) ** 0.7); cArr.set([c.r, c.g, c.b], i * 3); }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
  }
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(13, 20), new THREE.MeshBasicMaterial({ color: 0xfff4c8, fog: false }));
  scene.add(sunDisc);
  // soft low-poly clouds drifting high over the sea; they move with the camera like the sky does
  const clouds = new THREE.Group(), cloudList = [];
  {
    const cr = mulberry32(17), CR = (a, b) => a + cr() * (b - a);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    for (let k = 0; k < 16; k++) {
      const P = [], n = 4 + Math.floor(cr() * 4), len = CR(30, 56);
      for (let i = 0; i < n; i++) { const t = i / (n - 1) - 0.5, r = CR(8, 14) * (1 - Math.abs(t) * 0.7); P.push(piece(new Ico(r, 1), 0xffffff, t * len, CR(-1, 3) + r * 0.2, CR(-6, 6), 0, CR(0, 6), 0, 1, 0.55, 0.8)); }
      const g = bake(P), pos = g.attributes.position, colr = g.attributes.color;
      for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), t = clamp((y + 4) / 11, 0, 1); colr.setXYZ(i, lerp(0.8, 1, t), lerp(0.85, 1, t), lerp(0.92, 1, t)); }
      const m = new THREE.Mesh(g, mat);
      const a = cr() * Math.PI * 2, d = CR(150, 330);
      m.userData.off = { x: Math.cos(a) * d, z: Math.sin(a) * d, y: CR(95, 150) };
      m.rotation.y = CR(-0.4, 0.4);
      clouds.add(m);
      cloudList.push(m);
    }
    scene.add(clouds);
  }

  scene.add(new THREE.HemisphereLight(0xcdeeff, 0x3b5326, 1.35));
  const SUN_DIR = new THREE.Vector3(-0.55, 0.72, 0.42).normalize();
  const sun = new THREE.DirectionalLight(0xffefd2, 2.1);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 10, far: 400 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  /* ---------- water with gentle waves ---------- */
  // the water's colour follows the depth: turquoise in the shallows, deep blue far out, foam at the shore
  const DEPTH_N = 1024, depthData = new Uint8Array(DEPTH_N * DEPTH_N * 4);
  const depthTex = new THREE.DataTexture(depthData, DEPTH_N, DEPTH_N, THREE.RGBAFormat);
  depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter;
  const waterUniforms = { uTime: { value: 0 }, uDepth: { value: depthTex }, uMap: { value: new THREE.Vector4(MAP.x0, MAP.z0, MAP.size, 0) } };
  const waterMat = new THREE.MeshPhongMaterial({ color: 0x2b93a0, specular: 0xbff2ff, shininess: 70, transparent: true, opacity: 0.8, flatShading: true });
  waterMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, waterUniforms);
    sh.vertexShader = 'uniform float uTime;\nvarying vec2 vWXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      vec4 wpw = modelMatrix * vec4(position, 1.0);
      vWXZ = wpw.xz;
      transformed.z += sin(wpw.x * 0.09 + uTime * 1.1) * 0.16 + sin(wpw.z * 0.12 - uTime * 0.9) * 0.13 + sin((wpw.x + wpw.z) * 0.045 + uTime * 0.55) * 0.22;`);
    sh.fragmentShader = 'uniform float uTime;\nuniform sampler2D uDepth;\nuniform vec4 uMap;\nvarying vec2 vWXZ;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
      float dep = texture2D(uDepth, (vWXZ - uMap.xy) / uMap.z).r * 16.0;
      vec3 wc = mix(vec3(0.26, 0.74, 0.72), diffuse, smoothstep(0.4, 3.5, dep));
      wc = mix(wc, vec3(0.09, 0.36, 0.52), smoothstep(4.0, 12.0, dep));
      float ripple = sin(vWXZ.x * 0.7 + uTime * 1.6) * sin(vWXZ.y * 0.6 - uTime * 1.3);
      float foam = (1.0 - smoothstep(0.05, 0.75 + ripple * 0.2, dep)) * (0.55 + 0.45 * sin(dep * 9.0 - uTime * 2.2));
      wc = mix(wc, vec3(0.96, 0.99, 1.0), clamp(foam, 0.0, 1.0) * 0.85);
      vec4 diffuseColor = vec4(wc, mix(0.4, 0.93, smoothstep(0.3, 9.0, dep)) + foam * 0.25);`);
  };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(960, 960, 96, 96), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER;
  water.renderOrder = 1;
  scene.add(water);
  const waveAt = (x, z, t) => Math.sin(x * 0.09 + t * 1.1) * 0.16 + Math.sin(-z * 0.12 - t * 0.9) * 0.13 + Math.sin((x - z) * 0.045 + t * 0.55) * 0.22;

  /* ---------- static structures (merged into one mesh) ---------- */
  let statics = [], glows = [];
  const add = (geo, hex, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => statics.push(piece(geo, hex, x, y, z, rx, ry, rz, sx, sy, sz));
  // things that glow on their own (lava, lamps, mushroom caps) ignore the light
  const glow = (geo, hex, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => glows.push(piece(geo, hex, x, y, z, rx, ry, rz, sx, sy, sz));
  const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });
  function bakeStatics(name) {
    if (statics.length) { const m = new THREE.Mesh(bake(statics), VC); m.castShadow = m.receiveShadow = true; m.name = name; scene.add(m); }
    if (glows.length) { const m = new THREE.Mesh(bake(glows), GLOW); m.name = name + '-glow'; scene.add(m); }
    statics = []; glows = [];
  }
  function box(x, y, z, w, h, d, hex, ry = 0, { solid = true, walk = true } = {}) {
    add(new Box(w, h, d), hex, x, y + h / 2, z, 0, ry, 0);
    if (solid) cols.box(x, z, w / 2, d / 2, ry, y, y + h, walk);
  }
  function post(x, y, z, r, h, hex, solid = true) {
    add(new Cyl(r, r * 1.1, h, 6), hex, x, y + h / 2, z);
    if (solid) cols.circle(x, z, r + 0.05, y - 1, y + h);
  }
  const local = (f, u, v) => ({ x: f.x + f.fx * u + f.rx * v, z: f.z + f.fz * u + f.rz * v });
  const ladders = [];
  function roofPyramid(x, y, z, w, d, h, hex, yaw, overhang = 0.6) {
    const g = new Cone(1, h, 4);
    g.rotateY(Math.PI / 4);
    add(g, hex, x, y + h / 2, z, 0, yaw, 0, (w + overhang * 2) / Math.SQRT2, 1, (d + overhang * 2) / Math.SQRT2);
  }
  function tent(x, z, yaw, w, h, L, hex) {
    const y = heightAt(x, z);
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false });
    g.translate(0, 0, -L / 2);
    add(g, hex, x, y, z, 0, yaw, 0);
    add(new Box(0.08, h + 0.3, 0.08), 0x5a4030, x, y + (h + 0.3) / 2, z);
    cols.box(x, z, w / 2, L / 2, yaw, y, y + h, false);
  }
  function crate(x, z, s, yaw, hex = 0x9a7446, y) {
    y = y ?? heightAt(x, z);
    box(x, y, z, s, s, s, hex, yaw);
    add(new Box(s + 0.02, 0.1, s + 0.02), 0x6a4a2a, x, y + s - 0.15, z, 0, yaw, 0);
    add(new Box(s + 0.02, 0.1, s + 0.02), 0x6a4a2a, x, y + 0.15, z, 0, yaw, 0);
  }
  function tower(x, z, yaw, hex = 0x7a5634) {
    const y = heightAt(x, z), H = 8, a = 1.8, c = Math.cos(yaw), s = Math.sin(yaw), fx = s, fz = c;
    const tl = (u, v) => ({ x: x + u * c + v * s, z: z - u * s + v * c });
    for (const [u, v] of [[a, a], [a, -a], [-a, a], [-a, -a]]) { const p = tl(u, v); post(p.x, y, p.z, 0.18, H + 2.6, hex); }
    box(x, y + H, z, 4.4, 0.3, 4.4, hex, yaw);
    // rails on three sides; the ladder side stays open
    for (const [u, v, w, d] of [[0, -2.15, 4.4, 0.12], [2.15, 0, 0.12, 4.4], [-2.15, 0, 0.12, 4.4]]) { const p = tl(u, v); box(p.x, y + H + 0.3, p.z, w, 1.0, d, hex, yaw, { walk: false }); }
    for (const u of [1.6, -1.6]) { const p = tl(u, 2.15); add(new Box(0.9, 0.12, 0.12), hex, p.x, y + H + 1.2, p.z, 0, yaw, 0); }
    roofPyramid(x, y + H + 2.6, z, 4.4, 4.4, 1.6, 0x6a5a3a, yaw, 0.4);
    const lx = x + fx * 2.3, lz = z + fz * 2.3;
    for (let k = 0; k < 9; k++) add(new Box(1.0, 0.08, 0.1), 0x8a6a45, lx, y + 0.6 + k * 0.9, lz, 0, yaw, 0);
    for (const u of [0.5, -0.5]) { const p = tl(u, 2.3); add(new Box(0.08, H + 0.4, 0.08), 0x6a4a2a, p.x, y + (H + 0.4) / 2, p.z); }
    ladders.push({ x: lx, z: lz, ox: fx, oz: fz, bottom: y, top: y + H + 0.3, edge: { x: x + fx * 1.75, z: z + fz * 1.75 }, deck: { x: x + fx * 0.9, z: z + fz * 0.9 } });
  }
  function sign(x, z, yaw, text, bg = '#2c4a2a', fg = '#ffe9a8') {
    const y = heightAt(x, z);
    post(x - Math.cos(yaw) * 1.6, y, z + Math.sin(yaw) * 1.6, 0.1, 2.6, 0x5a4030);
    post(x + Math.cos(yaw) * 1.6, y, z - Math.sin(yaw) * 1.6, 0.1, 2.6, 0x5a4030);
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 128;
    const c = cv.getContext('2d');
    c.fillStyle = bg; c.fillRect(0, 0, 512, 128);
    c.strokeStyle = fg; c.lineWidth = 8; c.strokeRect(10, 10, 492, 108);
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    let fs = 58;
    do c.font = `bold ${fs}px Rubik, system-ui, sans-serif`; while (c.measureText(text).width > 456 && (fs -= 2) > 20);
    c.fillText(text, 256, 68);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    // a wooden board lettered on both faces, so it reads the right way round from either side
    const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ map: tex });
    const board = new THREE.Mesh(signBoard, signWood), front = new THREE.Mesh(signFace, mat), back = new THREE.Mesh(signFace, mat);
    front.position.z = 0.051;
    back.position.z = -0.051; back.rotation.y = Math.PI;
    g.add(board, front, back);
    g.position.set(x, y + 2.0, z);
    g.rotation.y = yaw;
    scene.add(g);
  }
  const signBoard = new THREE.BoxGeometry(3.74, 1.02, 0.1), signFace = new THREE.PlaneGeometry(3.6, 0.9);
  const signWood = new THREE.MeshLambertMaterial({ color: 0x6b4c34 });

  // a boat should start facing open water: the clearest heading near the one we would like
  function clearYaw(x, z, prefer) {
    let best = prefer, bs = -1e9;
    for (let k = 0; k < 36; k++) {
      const yaw = prefer + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 18, fx = Math.sin(yaw), fz = Math.cos(yaw);
      let run = 0;
      for (let d = 1; d <= 30; d += 0.5) {
        const px = x + fx * d, pz = z + fz * d, q = { x: px, z: pz };
        if (WATER - heightAt(px, pz) < 0.9 || collide(q, 1.8, WATER - 1, 2.2, 0)) break;
        run = d;
      }
      const dev = Math.abs(Math.atan2(Math.sin(yaw - prefer), Math.cos(yaw - prefer)));
      const score = Math.min(run, 18) - dev * 3;
      if (score > bs) { bs = score; best = yaw; }
    }
    return best;
  }
  // a frame for each place, lined up with the road that runs through it
  const frames = {};
  for (const k in SITES) {
    const s = SITES[k];
    let bi = 0, bd = 1e9;
    T.road.forEach((p, i) => { const d = (p.x - s.x) ** 2 + (p.z - s.z) ** 2; if (d < bd) { bd = d; bi = i; } });
    const A = T.road[(bi - 2 + T.road.length) % T.road.length], B = T.road[(bi + 2) % T.road.length];
    const L = Math.hypot(B.x - A.x, B.z - A.z), fx = (B.x - A.x) / L, fz = (B.z - A.z) / L;
    frames[k] = { x: s.x, z: s.z, fx, fz, rx: -fz, rz: fx, yaw: Math.atan2(fx, fz), y: T.siteH[k] };
  }
  const spawns = { jeeps: [], boats: [], poJeeps: { campN: [], campE: [] }, poachers: { campN: [], campE: [] }, villagers: [] };
  const props = { cages: [], relic: null, logbook: null, flags: [], fires: [] };
  const markers = {};

  /* --- Ranger Base --- */
  {
    const f = frames.base, Y = f.y, yawR = f.yaw;
    const p1 = local(f, -8, -15), p2 = local(f, 9, -15);
    box(p1.x, Y - 0.5, p1.z, 10, 4.3, 7, 0xb98c58, yawR);
    roofPyramid(p1.x, Y + 3.8, p1.z, 10, 7, 2.4, 0x5d6b3a, yawR);
    box(p2.x, Y - 0.5, p2.z, 8, 3.9, 6, 0xa77d4c, yawR);
    roofPyramid(p2.x, Y + 3.4, p2.z, 8, 6, 2.0, 0x5d6b3a, yawR);
    for (const [u, v] of [[-8, -11.4], [9, -11.9]]) { const d = local(f, u, v); add(new Box(1.4, 2.4, 0.15), 0x4a3424, d.x, Y + 1.2, d.z, 0, yawR, 0); }
    for (const [u, v] of [[-11.5, -11.45], [-4.5, -11.45], [6, -11.95], [12, -11.95]]) { const d = local(f, u, v); add(new Box(1.3, 1.0, 0.12), 0x2a3a44, d.x, Y + 2.2, d.z, 0, yawR, 0); }
    const tw = local(f, 2, 17);
    tower(tw.x, tw.z, yawR);
    const fp = local(f, -2, -7);
    post(fp.x, Y, fp.z, 0.09, 9, 0xdddddd);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.4, 6, 2), new THREE.MeshLambertMaterial({ color: 0x3f8f3a, side: THREE.DoubleSide }));
    flag.position.set(fp.x + 1.1, Y + 8.2, fp.z);
    scene.add(flag);
    props.flags.push(flag);
    for (const [u, v] of [[6, -6], [7.4, -6.2], [6.6, -4.8]]) { const c = local(f, u, v); crate(c.x, c.z, 1.1, yawR + 0.2, 0x7d8c4a); }
    for (const v of [6.5, 10, 13.5]) { const c = local(f, -12, v); spawns.jeeps.push({ x: c.x, z: c.z, yaw: yawR, home: 'base' }); }
    const sg = local(f, -30, 7);
    sign(sg.x, sg.z, yawR + Math.PI / 2, 'RANGER BASE');
    for (let a = 0; a < Math.PI * 2; a += 0.12) {
      const x = f.x + Math.cos(a) * 33, z = f.z + Math.sin(a) * 33;
      if (T.roadInfo(x, z).d < 7) continue;
      post(x, heightAt(x, z), z, 0.12, 1.3, 0x7a5634);
    }
    markers.supply = local(f, -14, 4);
    markers.respawn = local(f, 0, -4);
    markers.baseDrop = local(f, 0, 0);
    markers.maskStand = local(f, 3.5, -8.5);
    spawns.player = { ...local(f, -2, 2), yaw: yawR };
  }

  /* --- Riverside Village with a dock down to the river --- */
  {
    const f = frames.village, Y = f.y;
    const hut = (u, v, s = 1) => {
      const p = local(f, u, v), y = heightAt(p.x, p.z), yaw = Math.atan2(f.x - p.x, f.z - p.z);
      for (const [a, b] of [[1.6, 1.6], [-1.6, 1.6], [1.6, -1.6], [-1.6, -1.6]]) post(p.x + a * s, y, p.z + b * s, 0.14, 2.2, 0x6a4a2a);
      box(p.x, y + 2.2, p.z, 4 * s, 0.25, 4 * s, 0x8a6a45, yaw, { solid: false });
      box(p.x, y + 2.45, p.z, 3.4 * s, 2.0, 3.4 * s, 0xc9a66b, yaw);
      add(new Cone(3.4 * s, 2.4, 8), 0xb0904a, p.x, y + 5.6, p.z, 0, yaw, 0);
      add(new Box(0.9, 1.4, 0.1), 0x4a3424, p.x + Math.sin(yaw) * 1.72 * s, y + 3.2, p.z + Math.cos(yaw) * 1.72 * s, 0, yaw, 0);
      cols.box(p.x, p.z, 1.7 * s, 1.7 * s, yaw, y + 2.2, y + 5);
    };
    for (const [u, v] of [[-13, -14], [2, -18], [15, -13], [-13, 14], [14, 14]]) hut(u, v);
    const fire = local(f, 0, -7);
    props.fires.push(makeFire(fire.x, heightAt(fire.x, fire.z), fire.z));
    // dock: from the bank top, stairs down to the water, then planks over it
    const rv = T.riverInfo(f.x, f.z);
    let bestP = null, bd = 1e9;
    for (let s = 0; s < T.riverLength; s += 2) { const p = T.riverPoint(s); const d = (p.x - f.x) ** 2 + (p.z - f.z) ** 2; if (d < bd) { bd = d; bestP = p; } }
    const dx = bestP.x - f.x, dz = bestP.z - f.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, dyaw = Math.atan2(ux, uz);
    const at = d => ({ x: f.x + ux * d, z: f.z + uz * d });
    let dTop = 0, dWater = 0;
    for (let d = 0; d < L; d += 0.5) { const p = at(d); const rd = T.riverInfo(p.x, p.z).d; if (!dTop && rd < 23) dTop = d; if (!dWater && heightAt(p.x, p.z) < 0.6) { dWater = d; break; } }
    const deckY = 1.2, dS = dTop - 1, dEnd = dWater + 1, hTop = heightAt(at(dTop).x, at(dTop).z);
    // The bank is rounded at the top, so a straight flight would sink into it. Each step sits
    // above the highest ground under it instead, and all steps have the same rise.
    const groundUnder = (d, pick) => {
      let h = pick === Math.max ? -1e9 : 1e9;
      for (const e of [-0.3, 0, 0.3]) for (const w of [-1.6, -0.8, 0, 0.8, 1.6]) { const p = at(d + e); h = pick(h, heightAt(p.x + uz * w, p.z - ux * w)); }
      return h;
    };
    const prof = [];
    for (let d = dS; d < dEnd + 0.05; d += 0.1) prof.push({ d, y: Math.max(lerp(hTop, deckY, clamp((d - dTop) / (dEnd - dTop), 0, 1)), groundUnder(d, Math.max) + 0.3) });
    for (let i = prof.length - 2; i >= 0; i--) prof[i].y = Math.max(prof[i].y, prof[i + 1].y);
    const yTop = prof[0].y, steps = Math.max(4, Math.ceil((yTop - deckY) / 0.42)), rise = (yTop - deckY) / steps;
    const dAt = lv => { for (const q of prof) if (q.y <= lv + 1e-6) return q.d; return dEnd; };
    const walk = [[dS, yTop]];
    let lastRail = null;
    for (let k = 0; k < steps; k++) {
      const y = yTop - k * rise, d0 = k ? dAt(y) : dS, d1 = k === steps - 1 ? dEnd : Math.max(dAt(y - rise), d0 + 0.05), len = d1 - d0, c = at((d0 + d1) / 2);
      const foot = Math.min(groundUnder(d0, Math.min), groundUnder(d1, Math.min)) - 0.4;
      add(new Box(3, y - foot, len), 0x6e5236, c.x, (y + foot) / 2, c.z, 0, dyaw, 0);
      add(new Box(3.1, 0.14, len + 0.06), 0x8a6a45, c.x, y - 0.06, c.z, 0, dyaw, 0);
      // the block under a step is solid so you can't walk into the staircase from the side; it stops
      // a metre below the step so it never catches the feet of someone climbing
      if (y - 1 > foot + 0.1) cols.box(c.x, c.z, 1.5, len / 2, dyaw, foot, y - 1, false);
      walk.push([(d0 + d1) / 2, y]);
      // a hand rail on both sides
      if (k % 4 === 0 || k === steps - 1) {
        for (const w of [1.45, -1.45]) add(new Box(0.12, 1.1, 0.12), 0x5a4030, c.x + uz * w, y + 0.55, c.z - ux * w);
        if (lastRail) {
          const [pd, py] = lastRail, dd = (d0 + d1) / 2 - pd, dy = py - y, m = at(pd + dd / 2), L = Math.hypot(dd, dy), pitch = Math.atan2(dy, dd);
          for (const w of [1.45, -1.45]) add(new Box(0.09, 0.09, L), 0x5a4030, m.x + uz * w, (py + y) / 2 + 1.05, m.z - ux * w, pitch, dyaw, 0);
        }
        lastRail = [(d0 + d1) / 2, y];
      }
    }
    walk.push([dEnd, deckY]);
    // walking uses smooth ramps from step to step
    for (let i = 0; i < walk.length - 1; i++) {
      const [da, ya] = walk[i], [db, yb] = walk[i + 1], c = at((da + db) / 2);
      cols.ramp(c.x, c.z, 1.5, Math.max(0.03, (db - da) / 2), dyaw, ya, yb);
    }
    let dDeep = dWater + 12;
    for (let d = dWater; d < L + 40; d += 0.5) { const p = at(d); if (-heightAt(p.x, p.z) >= 1.9) { dDeep = d; break; } }
    const dockLen = clamp(dDeep - dWater - 2, 9, 22), dockC = at(dWater + 1 + dockLen / 2);
    box(dockC.x, deckY - 0.3, dockC.z, 3.2, 0.3, dockLen, 0x9a7a52, dyaw);
    for (let k = 0; k <= 3; k++) {
      const p = at(dWater + 1 + k * dockLen / 3);
      for (const s of [1, -1]) post(p.x + uz * 1.5 * s, -3, p.z - ux * 1.5 * s, 0.13, deckY + 3.5, 0x5a4030);
    }
    const end = at(Math.max(dWater + 1 + dockLen - 2, dDeep + 1.5));
    let bdir = 0, bdd = 1e9;
    for (let q = 0; q < T.riverLength; q += 2) { const rp = T.riverPoint(q); const dd = (rp.x - end.x) ** 2 + (rp.z - end.z) ** 2; if (dd < bdd) { bdd = dd; bdir = rp.dir + Math.PI; } }
    // tie the boat up on the upstream side of the dock, so the way up the river is clear
    let side = Math.sign(uz * Math.sin(bdir) - ux * Math.cos(bdir)) || 1;
    if (WATER - heightAt(end.x + uz * 3.6 * side, end.z - ux * 3.6 * side) < 1.4) side = -side;
    const bs = { x: end.x + uz * 3.6 * side, z: end.z - ux * 3.6 * side };
    spawns.boats.push({ ...bs, yaw: clearYaw(bs.x, bs.z, bdir), home: 'dock' });
    markers.dock = at(dWater + 1 + dockLen - 1.5);
    markers.dock.y = deckY;
    markers.villageDrop = local(f, 0, 0);
    const sg = local(f, -26, 7);
    sign(sg.x, sg.z, f.yaw + Math.PI / 2, 'RIVERSIDE VILLAGE', '#5a3a1e');
    for (const [u, v, c] of [[-6, -9, 0xd64b2a], [6, -9, 0x2a6fd6], [-9, 8, 0xf2c230], [8, 9, 0x8a3fd1]]) { const p = local(f, u, v); spawns.villagers.push({ x: p.x, z: p.z, color: c }); }
    spawns.jeeps.push({ ...local(f, 10, 7), yaw: f.yaw, home: 'village' });
  }

  /* --- Poacher camps --- */
  function camp(key, { cages = false, logbook = false, jeeps = 2 }) {
    const f = frames[key], Y = f.y;
    for (const [u, v, w] of [[-10, -13, 4], [1, -16, 4.6], [12, -12, 4]]) { const p = local(f, u, v); tent(p.x, p.z, f.yaw + 0.2 * u / 10, w, 2.6, 4.5, 0x6b6a3a); }
    for (const [u, v, s] of [[-4, -8, 1.2], [-2.6, -8.6, 1.0], [-3.4, -7.2, 0.9], [14, 6, 1.3], [15.4, 5.2, 1.0], [7, -7, 1.1]]) { const p = local(f, u, v); crate(p.x, p.z, s, f.yaw + u * 0.07); }
    const fp = local(f, 4, -4);
    props.fires.push(makeFire(fp.x, heightAt(fp.x, fp.z), fp.z));
    const tw = local(f, -15, 13);
    tower(tw.x, tw.z, f.yaw, 0x4a3a2a);
    for (let a = 0; a < Math.PI * 2; a += 0.16) {
      const x = f.x + Math.cos(a) * 27, z = f.z + Math.sin(a) * 27;
      if (T.roadInfo(x, z).d < 7) continue;
      post(x, heightAt(x, z), z, 0.12, 1.6, 0x4a3a2a);
      if (Math.floor(a * 10) % 3 === 0) add(new Box(0.05, 0.05, 4.4), 0x777777, x, heightAt(x, z) + 1.2, z, 0, a, 0);
    }
    if (cages) {
      for (const [u, v] of [[-9, 11], [-2, 13], [5, 11.5]]) {
        const p = local(f, u, v), y = heightAt(p.x, p.z), g = makeCage();
        g.position.set(p.x, y, p.z);
        g.rotation.y = f.yaw + Math.PI;
        scene.add(g);
        cols.box(p.x, p.z, 1.05, 1.05, f.yaw, y, y + 1.85);
        props.cages.push({ x: p.x, z: p.z, y, g, open: false, t: 0 });
      }
    }
    if (logbook) {
      const p = local(f, 7, -10), y = heightAt(p.x, p.z);
      box(p.x, y, p.z, 1.8, 0.9, 1.0, 0x6a4a2a, f.yaw);
      const lb = makeLogbook();
      lb.position.set(p.x, y + 0.9, p.z);
      lb.rotation.y = f.yaw + 0.3;
      scene.add(lb);
      props.logbook = { mesh: lb, x: p.x, y: y + 0.9, z: p.z, taken: false };
    }
    const spots = [[-14, 4], [14, -4], [-6, 6], [6, 4]].slice(0, jeeps);
    if (jeeps > 2) spots.push([0, 8]);
    for (const [u, v] of spots) { const p = local(f, u, v); spawns.poJeeps[key].push({ x: p.x, z: p.z, yaw: f.yaw + (u > 0 ? Math.PI : 0), home: key }); }
    for (const [u, v] of [[-6, -3], [8, 1], [0, 9], [-12, -6]]) { const p = local(f, u, v); spawns.poachers[key].push({ x: p.x, z: p.z }); }
  }
  camp('campN', { cages: true, jeeps: 2 });
  camp('campE', { logbook: true, jeeps: 3 });
  markers.cages = local(frames.campN, 46, 0);
  markers.camp = local(frames.campE, -46, 0);

  /* --- Old Temple: a stepped pyramid with stairs facing the road --- */
  {
    const f = frames.temple, Y = f.y;
    const C = local(f, 0, -22), yaw = Math.atan2(f.rx, f.rz);   // stairs face +v, toward the road
    const tl = (lx, lz) => ({ x: C.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z: C.z - lx * Math.sin(yaw) + lz * Math.cos(yaw) });
    const stone = [0x8f8a78, 0x86826f, 0x7f7b69, 0x938e7c];
    [15, 12, 9, 6].forEach((s, i) => {
      const bottom = i === 0 ? Y - 6 : Y + i * 2.5;
      box(C.x, bottom, C.z, s * 2, Y + (i + 1) * 2.5 - bottom, s * 2, stone[i], yaw);
      for (let k = 0; k < 5; k++) { const p = tl(R(-s, s), s + 0.02); add(new Box(0.25, R(1, 2.2), 0.06), 0x4f7a34, p.x, Y + (i + 1) * 2.5 - 0.8, p.z, 0, yaw, 0); }
      for (let k = 0; k < 3; k++) { const p = tl(-s - 0.02, R(-s, s)); add(new Box(0.06, R(1, 2.2), 0.25), 0x4f7a34, p.x, Y + (i + 1) * 2.5 - 0.8, p.z, 0, yaw, 0); }
    });
    // shrine on top
    const sh = tl(0, -3);
    box(sh.x, Y + 10, sh.z, 7, 4, 4.4, 0x9a9583, yaw);
    roofPyramid(sh.x, Y + 14, sh.z, 7, 4.4, 2.2, 0x7f7b69, yaw, 0.3);
    const door = tl(0, -0.78);
    add(new Box(1.6, 2.6, 0.1), 0x1d1a14, door.x, Y + 11.3, door.z, 0, yaw, 0);
    const al = tl(0, 2);
    box(al.x, Y + 10, al.z, 1.6, 1.0, 1.0, 0x6f6b5c, yaw);
    // stairs: a ramp for walking, drawn as steps
    const ramp = tl(0, 13);
    cols.ramp(ramp.x, ramp.z, 3, 7, yaw, Y + 10, Y);
    for (let k = 0; k < 20; k++) {
      const lz = 6 + (k + 0.5) * 0.7, y = Y + 10 - (k + 1) * 0.5, p = tl(0, lz);
      add(new Box(6, y - Y + 0.5, 0.72), k % 2 ? 0xa39e8a : 0x9a9583, p.x, (y + Y) / 2 + 0.25 - 0.25, p.z, 0, yaw, 0);
    }
    for (const s of [1, -1]) { const p = tl(3.3 * s, 13); add(new Box(0.6, 1.2, 14.4), 0x7f7b69, p.x, Y + 5.6, p.z, Math.atan2(10, 14), yaw, 0); }
    // broken columns around the plaza
    for (const [u, v, h] of [[-22, -8, 4], [-24, 4, 2.2], [20, -10, 3.4], [23, 5, 1.6], [-14, 12, 2.8], [16, 13, 3.8]]) {
      const p = local(f, u, v), y = heightAt(p.x, p.z);
      add(new Cyl(0.7, 0.8, h, 8), 0x8f8a78, p.x, y + h / 2, p.z);
      add(new Box(1.8, 0.4, 1.8), 0x86826f, p.x, y + 0.2, p.z);
      cols.circle(p.x, p.z, 0.9, y - 1, y + h);
    }
    const mask = makeMask();
    const mp = tl(0, 2);
    mask.position.set(mp.x, Y + 11.6, mp.z);
    mask.rotation.y = yaw;
    scene.add(mask);
    props.relic = { mesh: mask, x: mp.x, y: Y + 11.6, z: mp.z, home: { x: mp.x, y: Y + 11.6, z: mp.z }, taken: false };
    markers.temple = tl(0, 23);
    markers.templeTop = { ...tl(-4.5, 4.5), y: Y + 10 };
    const sg = local(f, -30, 7);
    sign(sg.x, sg.z, f.yaw + Math.PI / 2, 'OLD TEMPLE', '#4a4a3a');
    spawns.jeeps.push({ ...local(f, 14, 9), yaw: f.yaw, home: 'temple' });
  }

  /* --- the bridge over the river --- */
  const B = T.bridge;
  if (B) {
    const fx = Math.sin(B.yaw), fz = Math.cos(B.yaw), rx = -fz, rz = fx;
    // the deck is a flat surface to stand and drive on, never a wall: a jeep climbing an end ramp rolls
    // straight onto it (a solid box here stopped jeeps coming up the lower bank's ramp)
    box(B.x, B.top - 0.6, B.z, B.w, 0.6, B.len, 0x8a6a45, B.yaw, { solid: false });
    cols.ramp(B.x, B.z, B.w / 2, B.len / 2, B.yaw, B.top, B.top);
    for (let k = 0; k < B.len; k += 1.2) add(new Box(B.w, 0.05, 0.9), k % 2.4 < 1.2 ? 0x9a7a52 : 0x82643f, B.x + fx * (k - B.len / 2 + 0.6), B.top + 0.02, B.z + fz * (k - B.len / 2 + 0.6), 0, B.yaw, 0);
    for (const s of [1, -1]) {
      const cx = B.x + rx * (B.w / 2 - 0.15) * s, cz = B.z + rz * (B.w / 2 - 0.15) * s;
      box(cx, B.top, cz, 0.25, 1.1, B.len, 0x6a4a2a, B.yaw);
      for (let k = -B.len / 2; k <= B.len / 2; k += 4) add(new Box(0.22, 1.1, 0.22), 0x5a4030, cx + fx * k, B.top + 0.55, cz + fz * k);
    }
    for (let k = -B.len / 2 + 6; k < B.len / 2 - 4; k += 9) {
      for (const s of [1, -1]) {
        const x = B.x + fx * k + rx * (B.w / 2 - 0.8) * s, z = B.z + fz * k + rz * (B.w / 2 - 0.8) * s, g = heightAt(x, z);
        if (g > B.top - 2) continue;
        add(new Box(0.8, B.top - 0.6 - g + 1, 0.8), 0x6a4a2a, x, (B.top - 0.6 + g - 1) / 2, z);
        cols.circle(x, z, 0.5, g - 2, B.top - 0.6);
      }
    }
    // short ramps where the deck meets lower ground
    for (const s of [1, -1]) {
      const ex = B.x + fx * s * B.len / 2, ez = B.z + fz * s * B.len / 2;
      const ox = ex + fx * s * 6, oz = ez + fz * s * 6, g = heightAt(ox, oz);
      if (B.top - g > 0.25) {
        const mx = (ex + ox) / 2, mz = (ez + oz) / 2;
        cols.ramp(mx, mz, B.w / 2, 3, B.yaw, s > 0 ? B.top : g, s > 0 ? g : B.top);
        add(new Box(B.w, 0.4, 6.2), 0x8a6a45, mx, (B.top + g) / 2 - 0.2, mz, s * Math.atan2(B.top - g, 6) * (s > 0 ? 1 : 1), B.yaw, 0);
      }
    }
  }

  /* --- boats elsewhere and a few jeeps along the road --- */
  {
    const p = T.riverPoint(T.riverLength - 120);
    spawns.boats.push({ x: p.x, z: p.z, yaw: p.dir, home: 'mouth' });
    const lk = { x: LAKE.x + 6, z: LAKE.z + 18 };
    spawns.boats.push({ x: lk.x, z: lk.z, yaw: 0.6, home: 'lake' });
  }

  /* --- piers: a wooden pier out over the sea with a boat tied up at the end --- */
  const avoidList = [];
  function pier(seaX, seaZ, dx, dz, home, text, facesSea) {
    // walk in from the sea until the ground comes up, then lay the pier back out over the water
    let sx = seaX, sz = seaZ;
    for (let k = 0; k < 1200 && heightAt(sx, sz) < 0.8; k++) { sx -= dx * 0.5; sz -= dz * 0.5; }
    const yaw = Math.atan2(dx, dz), deckY = 1.3, rx = dz, rz = -dx;
    const at = (d, side = 0) => ({ x: sx + dx * d + rx * side, z: sz + dz * d + rz * side });
    let dEnd = 14;
    for (let d = 0; d < 70; d += 0.5) { const p = at(d); if (-heightAt(p.x, p.z) >= 2.6) { dEnd = d + 6; break; } }
    dEnd = clamp(dEnd, 13, 40);
    const d0 = -3, len = dEnd - d0, c = at((d0 + dEnd) / 2);
    box(c.x, deckY - 0.3, c.z, 3.4, 0.3, len, 0x9a7a52, yaw);
    for (let d = d0 + 0.6; d < dEnd; d += 1.8) { const p = at(d); add(new Box(3.4, 0.04, 0.85), Math.round(d / 1.8) % 2 ? 0xa4845a : 0x8a6a45, p.x, deckY + 0.02, p.z, 0, yaw, 0); }
    for (let d = d0; d <= dEnd + 0.01; d += 3) for (const sd of [1.55, -1.55]) {
      const p = at(Math.min(d, dEnd - 0.2), sd), g = Math.min(heightAt(p.x, p.z), deckY - 0.6);
      post(p.x, g - 0.6, p.z, 0.15, deckY + 0.55 - (g - 0.6), 0x5a4030);
    }
    const g0 = heightAt(at(d0).x, at(d0).z);
    if (g0 < deckY - 0.5) { const m = at(d0 - 2.5); cols.ramp(m.x, m.z, 1.7, 2.5, yaw, heightAt(at(d0 - 5).x, at(d0 - 5).z), deckY); add(new Box(3.4, 0.3, 5.2), 0x8a6a45, m.x, (deckY + g0) / 2 - 0.15, m.z, -Math.atan2(deckY - g0, 5), yaw, 0); }
    let b = at(dEnd - 3.5, 3.7);
    for (let k = 0; k < 20 && -heightAt(b.x, b.z) < 1.4; k++) b = at(dEnd - 3.5 + k, 3.7);
    spawns.boats.push({ x: b.x, z: b.z, yaw: clearYaw(b.x, b.z, yaw), home });
    const sg = at(d0 - 2.5, -3.4);
    sign(sg.x, sg.z, facesSea ? yaw : yaw + Math.PI, text, '#1f4e5a');
    for (const d of [-7, -2]) avoidList.push({ ...at(d), r: 5.5 });
    return { mid: at((d0 + dEnd) / 2), end: at(dEnd - 1), land: at(-7), deckY, yaw, dir: { x: dx, z: dz } };
  }
  const piers = {};
  for (const I of isl) {
    const a = Math.atan2(I.z, I.x) + ({ ember: 0.3, coral: 0, frost: 0, glow: -0.35 })[I.key];
    piers[I.key] = pier(Math.cos(a) * 560, Math.sin(a) * 560, Math.cos(a), Math.sin(a), 'pier-' + I.key, 'TO ' + I.name.toUpperCase(), false);
  }
  bakeStatics('main');

  /* ---------- the outer islands ---------- */
  function islandGround(I) {
    const V = I.segs + 1, H = I.heights, CELLI = I.cell;
    const tris = I.segs * I.segs * 2, pos = new Float32Array(tris * 9), nor = new Float32Array(tris * 9), col = new Float32Array(tris * 9);
    const c = new THREE.Color();
    let o = 0;
    const tri = (ia, ib, ic) => {
      const P = [ia, ib, ic].map(i => [I.x0 + (i % V) * CELLI, H[i], I.z0 + Math.floor(i / V) * CELLI]);
      const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = P;
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const h = (ay + by + cy) / 3, mx = (ax + bx + cx) / 3, mz = (az + bz + cz) / 3;
      islandColor(I, h, ny, mx, mz, I.N.noise(mx * 0.05, mz * 0.05), c);
      c.multiplyScalar(0.94 + ((Math.sin(mx * 12.9898 + mz * 78.233) * 43758.5453) % 1 + 1) % 1 * 0.12);
      for (const [x, y, z] of P) { pos.set([x, y, z], o); nor.set([nx, ny, nz], o); col.set([c.r, c.g, c.b], o); o += 3; }
    };
    for (let iz = 0; iz < I.segs; iz++) for (let ix = 0; ix < I.segs; ix++) {
      const a = iz * V + ix, b = (iz + 1) * V + ix, cc = (iz + 1) * V + ix + 1, d = iz * V + ix + 1;
      tri(a, b, d); tri(b, cc, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.receiveShadow = true;
    m.name = 'ground-' + I.key;
    scene.add(m);
  }
  const fxRef = { fx: null };
  const kit = { scene, cols, add, glow, box, post, sign, roofPyramid, crate, heightAt, props, avoid: avoidList, pier };
  const isles = [];
  for (const I of isl) {
    islandGround(I);
    const s = buildIsle(I, kit);
    s.pier = piers[I.key];
    isles.push(s);
    for (const r of s.residents) spawns.villagers.push(r);
    bakeStatics(I.key);
  }

  /* ---------- vegetation, instanced in chunks so far ones are skipped ---------- */
  const nearSite = (x, z, pad) => { for (const k in SITES) { const s = SITES[k]; if (Math.hypot(x - s.x, z - s.z) < s.r + pad) return true; } return false; };
  const slopeOK = (x, z, lim) => normalAt(x, z).y > lim;
  const lakeD = (x, z) => Math.hypot(x - LAKE.x, z - LAKE.z);
  const veg = [];
  function scatter(kind, count, test, scale, colliderR) {
    const items = [];
    let tries = 0;
    while (items.length < count && tries++ < count * 30) {
      const x = R(-HALF + 10, HALF - 10), z = R(-HALF + 10, HALF - 10);
      if (!test(x, z) || avoidList.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < o.r * o.r)) continue;
      const s = scale();
      items.push({ x, z, y: heightAt(x, z), s, r: R(0, Math.PI * 2) });
      if (colliderR) cols.circle(x, z, colliderR * s, -1e9, 1e9, true);
    }
    veg.push({ kind, items });
  }
  const dens = (x, z) => T.N.fbm(x * 0.011 + 3, z * 0.011 - 9, 3);
  scatter('tree', 1350, (x, z) => { const h = heightAt(x, z); return h > 3.4 && T.roadInfo(x, z).d > 7.5 && !nearSite(x, z, 9) && T.riverInfo(x, z).d > 22 && lakeD(x, z) > LAKE.r + 14 && slopeOK(x, z, 0.82) && dens(x, z) > -0.18; }, () => R(0.7, 1.35), 0.72);
  scatter('palm', 650, (x, z) => { const h = heightAt(x, z), rv = T.riverInfo(x, z).d; return h > 0.7 && (h < 6.5 || (rv < 32 && h > 1.5) || lakeD(x, z) < LAKE.r + 24) && T.roadInfo(x, z).d > 6 && !nearSite(x, z, 5) && rv > 13 && slopeOK(x, z, 0.75); }, () => R(0.8, 1.25), 0.32);
  scatter('bush', 2300, (x, z) => heightAt(x, z) > 1.4 && T.roadInfo(x, z).d > 5 && !nearSite(x, z, 3) && T.riverInfo(x, z).d > 12 && dens(x, z) > -0.35, () => R(0.6, 1.3), 0);
  scatter('fern', 2200, (x, z) => heightAt(x, z) > 1.2 && T.roadInfo(x, z).d > 4.6 && !nearSite(x, z, 1) && T.riverInfo(x, z).d > 11, () => R(0.7, 1.4), 0);
  scatter('flower', 500, (x, z) => heightAt(x, z) > 1.5 && T.roadInfo(x, z).d > 5 && !nearSite(x, z, 2) && T.riverInfo(x, z).d > 14, () => R(0.7, 1.2), 0);
  scatter('rock', 260, (x, z) => heightAt(x, z) > 0.3 && T.roadInfo(x, z).d > 5.5 && !nearSite(x, z, 3) && T.riverInfo(x, z).d > 12, () => R(0.6, 2.2), 0.85);
  scatter('grass', 6500, (x, z) => heightAt(x, z) > 1.3 && T.roadInfo(x, z).d > 4.4 && !nearSite(x, z, -2) && T.riverInfo(x, z).d > 10 && slopeOK(x, z, 0.78), () => R(0.8, 1.5), 0);
  // plants on the outer islands
  for (const I of isl) {
    const r3 = mulberry32(I.seed + 5);
    for (const [kind, count, test, [s0, s1], colR, tint] of islandPlants(I)) {
      const items = [];
      for (let tries = 0; items.length < count && tries < count * 25; tries++) {
        const a = r3() * Math.PI * 2, rr = Math.sqrt(r3()) * I.R * 1.2, x = I.x + Math.cos(a) * rr, z = I.z + Math.sin(a) * rr, h = heightAt(x, z);
        if (!test(h, normalAt(x, z).y, rr) || avoidList.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < o.r * o.r)) continue;
        const sc = lerp(s0, s1, r3());
        items.push({ x, z, y: h, s: sc, r: r3() * Math.PI * 2 });
        if (colR) cols.circle(x, z, colR * sc, -1e9, 1e9, true);
      }
      veg.push({ kind, items, tint });
    }
  }

  const GEO = { tree: treeGeometry(), palm: palmGeometry(), bush: bushGeometry(), fern: fernGeometry(), flower: flowerGeometry(), rock: rockGeometry(),
    grass: grassGeometry(), pine: pineGeometry(false), snowpine: pineGeometry(true), deadtree: deadTreeGeometry(), blossom: blossomGeometry(), mushroom: mushroomGeometry(), coral: coralGeometry() };
  const DOUBLE = { palm: true, fern: true, grass: true };
  const STILL = { rock: true, coral: true };
  const SHADOW = { tree: 1, palm: 1, rock: 1, pine: 1, snowpine: 1, deadtree: 1, blossom: 1 };
  // leaves move a little in the wind: the higher up a plant, the more it sways
  const windTime = { value: 0 };
  const sway = base => {
    const m = base.clone();
    m.onBeforeCompile = sh => {
      sh.uniforms.uWind = windTime;
      sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float sw = max(0.0, position.y - 0.35);
          vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
          transformed.x += sin(uWind * 1.7 + ip.x * 0.21 + ip.y * 0.13) * sw * 0.03;
          transformed.z += cos(uWind * 1.3 + ip.x * 0.11 - ip.y * 0.19) * sw * 0.024;
        #endif`);
    };
    return m;
  };
  const VEG = sway(VC), VEG2 = sway(VC2);
  const CHUNK = 110, chunks = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();
  for (const { kind, items, tint } of veg) {
    const buckets = new Map();
    for (const it of items) { const k = Math.floor(it.x / CHUNK) * 1000 + Math.floor(it.z / CHUNK); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(it); }
    for (const list of buckets.values()) {
      const im = new THREE.InstancedMesh(GEO[kind], kind === 'mushroom' ? GLOW : STILL[kind] ? VC : DOUBLE[kind] ? VEG2 : VEG, list.length);
      list.forEach((it, i) => {
        const sx = kind === 'rock' ? it.s * R(0.8, 1.4) : it.s, sy = kind === 'rock' ? it.s * R(0.5, 0.9) : it.s;
        e.set(kind === 'rock' ? R(-0.3, 0.3) : 0, it.r, 0);
        m4.compose(v3.set(it.x, it.y - (kind === 'rock' ? 0.2 : 0.05), it.z), q.setFromEuler(e), s3.set(sx, sy, kind === 'rock' ? it.s : it.s));
        im.setMatrixAt(i, m4);
        const k = R(0.82, 1.12);
        if (kind === 'mushroom') col.set(SHROOM_COLS[Math.floor(R(0, SHROOM_COLS.length))]).multiplyScalar(R(0.85, 1));
        else if (tint) col.setRGB(k * tint[0], k * tint[1], k * tint[2]);
        else col.setRGB(k * R(0.92, 1.05), k, k * R(0.9, 1.0));
        im.setColorAt(i, col);
      });
      im.castShadow = !!SHADOW[kind];
      im.receiveShadow = false;
      im.computeBoundingSphere();
      scene.add(im);
      chunks.push({ im, kind, x: im.boundingSphere.center.x, z: im.boundingSphere.center.z, r: im.boundingSphere.radius });
    }
  }

  /* ---------- places for idols, animals and birds ---------- */
  const idolSpots = [];
  {
    const r2 = mulberry32(99);
    const tries = [];
    for (let i = 0; i < 4000 && tries.length < 400; i++) {
      const x = -HALF + r2() * SIZE, z = -HALF + r2() * SIZE, h = heightAt(x, z);
      if (h < 0.8 || nearSite(x, z, 4)) continue;
      tries.push({ x, z, h });
    }
    // spread them out: pick the candidate farthest from all chosen spots, a few on high ground
    const chosen = [];
    chosen.push({ x: LAKE.x - 4, z: LAKE.z - LAKE.r - 6 });
    while (chosen.length < 19) {
      let best = null, bd = -1;
      for (const c of tries) {
        const d = Math.min(...chosen.map(o => Math.hypot(o.x - c.x, o.z - c.z))) + c.h * 0.8;
        if (d > bd) { bd = d; best = c; }
      }
      chosen.push(best);
    }
    chosen.forEach((c, i) => idolSpots.push({ id: i, x: c.x, z: c.z }));
    // the last one waits on top of the temple
    idolSpots.push({ id: 19, x: markers.templeTop.x, z: markers.templeTop.z, y: markers.templeTop.y });
    // five more on each outer island
    let id = 20;
    for (const s of isles) for (const o of s.idolSpots.slice(0, 5)) idolSpots.push({ id: id++, x: o.x, z: o.z, y: o.y, isle: s.key });
  }

  // named places for the map and the "you are here" line
  const places = [];
  for (const s of isles) {
    places.push(...s.places.map(p => ({ ...p, isle: s.key })));
    places.push({ x: s.pier.mid.x, z: s.pier.mid.z, r: 16, name: `Pier to ${s.name}` });
  }

  /* ---------- top-down map image for the minimap and the big map: the whole sea ---------- */
  const MAPPX = DEPTH_N, MPX = MAP.size / MAPPX;
  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = mapCanvas.height = MAPPX;
  {
    const c = mapCanvas.getContext('2d'), img = c.createImageData(MAPPX, MAPPX), d = img.data, col = new THREE.Color();
    for (let j = 0; j < MAPPX; j++) for (let i = 0; i < MAPPX; i++) {
      const x = MAP.x0 + (i + 0.5) * MPX, z = MAP.z0 + (j + 0.5) * MPX, h = heightAt(x, z);
      let r, g, b;
      if (h < WATER) { const k = clamp(-h / 10, 0, 1); r = lerp(70, 22, k); g = lerp(165, 90, k); b = lerp(175, 130, k); }
      else {
        const sh = clamp(0.85 + (heightAt(x - 3, z - 3) - h) * 0.06, 0.6, 1.15), I = isl.find(I => I.contains(x, z) && I.heightAt(x, z) >= T.heightAt(x, z));
        if (I) { islandColor(I, h, normalAt(x, z).y, x, z, I.N.noise(x * 0.05, z * 0.05), col); r = col.r * 255 * sh; g = col.g * 255 * sh; b = col.b * 255 * sh; }
        else if (h < 1.6) { r = 222; g = 205; b = 150; }
        else { const k = clamp(h / 46, 0, 1); r = lerp(58, 140, k) * sh; g = lerp(118, 150, k) * sh; b = lerp(48, 90, k) * sh; }
      }
      const o = (j * MAPPX + i) * 4;
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
      depthData[o] = clamp((WATER - h) / 16, 0, 1) * 255;
    }
    c.putImageData(img, 0, 0);
    depthTex.needsUpdate = true;
    const px = v => (v - MAP.x0) / MPX, pz = v => (v - MAP.z0) / MPX;
    // boat routes between the piers
    c.save();
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2; c.setLineDash([6, 6]);
    for (const s of isles) { const a = s.pier.end, b = s.dock; c.beginPath(); c.moveTo(px(a.x), pz(a.z)); c.lineTo(px(b.x), pz(b.z)); c.stroke(); }
    c.restore();
    c.strokeStyle = '#d9b57a'; c.lineWidth = 2.2; c.lineJoin = 'round';
    c.beginPath();
    T.road.forEach((p, i) => (i ? c.lineTo(px(p.x), pz(p.z)) : c.moveTo(px(p.x), pz(p.z))));
    c.closePath();
    c.stroke();
    c.fillStyle = '#5a4030';
    for (const o of cols.list) if (o.t === 1 && o.hw > 1.2) {
      c.save(); c.translate(px(o.x), pz(o.z)); c.rotate(-Math.atan2(o.s, o.c)); c.fillRect(-o.hw / MPX, -o.hd / MPX, o.hw * 2 / MPX, o.hd * 2 / MPX); c.restore();
    }
    if (T.bridge) { const B = T.bridge; c.save(); c.translate(px(B.x), pz(B.z)); c.rotate(-B.yaw); c.fillRect(-B.w / 2 / MPX, -B.len / 2 / MPX, B.w / MPX, B.len / MPX); c.restore(); }
  }

  /* ---------- queries used by everything that moves ---------- */
  function groundAt(x, z, y = 1e9, step = STEP) {
    let g = heightAt(x, z);
    for (const o of cols.query(x, z)) {
      if (o.t === 0) continue;
      const dx = x - o.x, dz = z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
      if (Math.abs(lx) > o.hw || Math.abs(lz) > o.hd) continue;
      if (o.t === 1) { if (o.walk && o.top <= y + step && o.top > g) g = o.top; }
      else { const rh = o.y0 + (o.y1 - o.y0) * (lz + o.hd) / (2 * o.hd); if (rh <= y + step && rh > g) g = rh; }
    }
    return g;
  }
  // push a round body out of anything solid; returns the push direction or null
  function collide(p, r, feet, height, step = STEP) {
    let hit = null;
    for (const o of cols.query(p.x, p.z)) {
      if (o.t === 2 || feet >= o.top - step || feet + height <= o.bottom) continue;
      if (o.t === 0) {
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), Rr = r + o.r;
        if (d < Rr && d > 1e-6) { const nx = dx / d, nz = dz / d; p.x += nx * (Rr - d); p.z += nz * (Rr - d); hit = { nx, nz }; }
      } else {
        const dx = p.x - o.x, dz = p.z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
        const cx = clamp(lx, -o.hw, o.hw), cz = clamp(lz, -o.hd, o.hd), ex = lx - cx, ez = lz - cz, d = Math.hypot(ex, ez);
        if (d >= r) continue;
        let nlx, nlz, push;
        if (d > 1e-6) { nlx = ex / d; nlz = ez / d; push = r - d; }
        else if (o.hw - Math.abs(lx) < o.hd - Math.abs(lz)) { nlx = Math.sign(lx) || 1; nlz = 0; push = o.hw - Math.abs(lx) + r; }
        else { nlx = 0; nlz = Math.sign(lz) || 1; push = o.hd - Math.abs(lz) + r; }
        const nx = nlx * o.c + nlz * o.s, nz = -nlx * o.s + nlz * o.c;
        p.x += nx * push; p.z += nz * push;
        hit = { nx, nz };
      }
    }
    return hit;
  }
  const blocked = (x, z, r, feet) => { const p = { x, z }; return !!collide(p, r, feet, 1.6); };
  function solidAt(x, y, z) {
    for (const o of cols.query(x, z)) {
      if (o.veg || y < o.bottom || y > o.top) continue;
      if (o.t === 0) { if (Math.hypot(x - o.x, z - o.z) < o.r + 0.2) return true; continue; }
      const dx = x - o.x, dz = z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
      if (Math.abs(lx) > o.hw + 0.2 || Math.abs(lz) > o.hd + 0.2) continue;
      if (o.t === 2) { if (y < o.y0 + (o.y1 - o.y0) * (lz + o.hd) / (2 * o.hd)) return true; } else return true;
    }
    return false;
  }
  const depthAt = (x, z) => WATER - heightAt(x, z);

  /* ---------- per-frame: waves, sky and the sun's shadow follow the camera ---------- */
  let time = 0;
  // small plants are skipped when far away; the camera's far plane does the rest
  const DRAW = {
    high: { fern: 120, flower: 110, bush: 230, rock: 330, tree: 400, palm: 400, grass: 62, pine: 400, snowpine: 400, deadtree: 360, blossom: 400, mushroom: 140, coral: 150 },
    low: { fern: 70, flower: 60, bush: 150, rock: 220, tree: 330, palm: 330, grass: -999, pine: 330, snowpine: 330, deadtree: 280, blossom: 330, mushroom: 90, coral: 90 },
  };
  let draw = DRAW.high, vegTimer = 0;
  function update(dt, focus, camPos) {
    time += dt;
    if ((vegTimer -= dt) <= 0) {
      vegTimer = 0.25;
      for (const c of chunks) c.im.visible = Math.hypot(c.x - camPos.x, c.z - camPos.z) - c.r < (draw[c.kind] ?? 300);
    }
    waterUniforms.uTime.value = time;
    windTime.value = time;
    for (const s of isles) if (Math.abs(focus.x - s.x) < 520 && Math.abs(focus.z - s.z) < 520) for (const f of s.updates) f(dt, time, focus, fxRef.fx);
    water.position.x = Math.round(focus.x / 16) * 16;
    water.position.z = Math.round(focus.z / 16) * 16;
    sky.position.copy(camPos);
    clouds.position.set(camPos.x, 0, camPos.z);
    for (const c of cloudList) {
      const o = c.userData.off;
      o.x += dt * 2.2; if (o.x > 340) o.x -= 680;
      const d = Math.hypot(o.x, o.z), k = d > 330 ? 330 / d : 1;
      c.position.set(o.x * k, o.y - Math.max(0, d - 300) * 0.4, o.z * k);
    }
    sunDisc.position.copy(camPos).addScaledVector(SUN_DIR, 360);
    sunDisc.lookAt(camPos);
    const snap = 150 / 2048;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    sun.target.position.set(fx, focus.y, fz);
    sun.position.set(fx + SUN_DIR.x * 150, focus.y + SUN_DIR.y * 150, fz + SUN_DIR.z * 150);
    for (const fl of props.flags) {
      const p = fl.geometry.attributes.position;
      if (!fl.userData.base) fl.userData.base = Float32Array.from(p.array);
      const b = fl.userData.base;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(time * 4 + b[i * 3] * 2.4) * 0.12 * (b[i * 3] + 1.1));
      p.needsUpdate = true;
    }
    for (const f of props.fires) { const k = 0.85 + Math.sin(time * 13 + f.position.x) * 0.1 + Math.sin(time * 7.3) * 0.08; f.userData.flame.scale.set(k, 0.8 + k * 0.4, k); }
  }
  function makeFire(x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; add(new Box(1.1, 0.16, 0.16), 0x4a3020, x + Math.cos(a) * 0.3, y + 0.1, z + Math.sin(a) * 0.3, 0, a, 0); }
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; add(new Ico(0.2, 0), 0x6f6b5c, x + Math.cos(a) * 0.75, y + 0.1, z + Math.sin(a) * 0.75); }
    const flame = new THREE.Mesh(new Cone(0.42, 1.1, 5), new THREE.MeshBasicMaterial({ color: 0xffa23a }));
    flame.position.y = 0.6;
    const inner = new THREE.Mesh(new Cone(0.22, 0.7, 5), new THREE.MeshBasicMaterial({ color: 0xfff0a0 }));
    inner.position.y = 0.45;
    g.add(flame, inner);
    g.userData.flame = flame;
    scene.add(g);
    cols.circle(x, z, 0.8, y - 1, y + 0.6);
    return g;
  }

  return {
    T, SITES, LAKE, frames, spawns, props, markers, idolSpots, mapCanvas, MAPPX, MAP, WORLD_R, isles, piers, places, fxRef,
    heightAt, normalAt, groundAt, collide, blocked, solidAt, depthAt, ladders, waveAt: (x, z) => waveAt(x, z, time), roadInfo: T.roadInfo, riverInfo: T.riverInfo,
    sun, water, update, setShadows(on) { sun.castShadow = on; }, setDetail(level) { draw = DRAW[level] || DRAW.high; vegTimer = 0; },
    get time() { return time; },
  };
}
