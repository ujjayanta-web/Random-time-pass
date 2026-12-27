// Four more islands out at sea, each with its own look. Like terrain.js this is pure numbers:
// the shape of each island and where its places are. world.js and isles.js build them in 3D.
import { makeNoise, clamp, lerp, smoothstep } from './noise.js';

export const OCEAN = -14;
export const WORLD_R = 1010;                       // the currents turn you back beyond this
export const MAP = { x0: -1000, z0: -1000, size: 2000 };
const HALF_I = 215, SEGS_I = 86, CELL_I = (HALF_I * 2) / SEGS_I;

// sites are in island-local metres (u = east, v = south), flattened like the places on the main island
export const ISLANDS = [
  { key: 'ember', name: 'Ember Isle', x: 770, z: 0, R: 150, seed: 311, look: 'volcano',
    sites: { station: { u: -64, v: 22, r: 10, b: 10, name: 'Volcano Watch' } },
    trails: [[[-190, 4], [-64, 22], [-27, 16]]] },
  { key: 'coral', name: 'Coral Atoll', x: 0, z: 780, R: 150, seed: 433, look: 'atoll',
    sites: {} },
  { key: 'frost', name: 'Frost Peak', x: 0, z: -780, R: 160, seed: 587, look: 'mountain',
    sites: { hut: { u: 22, v: 100, r: 9, b: 12, name: 'Mountain Hut' }, summit: { u: 0, v: 0, r: 7, b: 10, name: 'The Summit' }, fire1: { u: 12, v: 55, r: 5, b: 6, name: 'Trail Fire' } },
    trails: [[[4, 200], [22, 100], [0, 0]]] },
  { key: 'glow', name: 'Glowcap Hollow', x: -770, z: 0, R: 155, seed: 719, look: 'fungi',
    sites: { circle: { u: 0, v: 0, r: 0, b: 0, name: 'Stone Circle' } } },
];

const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

/* ---------- one shape function per island: local (u, v) in metres -> height ---------- */
function shapes(I, N) {
  // how far a point is from the island's walking trails: the ground is smoothed along them
  const segs = (I.trails || []).flatMap(t => t.slice(1).map((b, i) => [t[i], b]));
  const trailD = (u, v) => {
    let best = 1e9;
    for (const [[ax, az], [bx, bz]] of segs) {
      const dx = bx - ax, dz = bz - az, t = clamp(((u - ax) * dx + (v - az) * dz) / (dx * dx + dz * dz), 0, 1);
      best = Math.min(best, Math.hypot(u - ax - dx * t, v - az - dz * t));
    }
    return best;
  };
  const rough = (u, v) => smoothstep(3, 16, trailD(u, v));
  const coastR = (u, v) => {
    const a = Math.atan2(v, u);
    return I.R * (1 + 0.17 * N.fbm(Math.cos(a) * 1.8 + 3, Math.sin(a) * 1.8 - 2, 3));
  };
  const toSea = (h, r, rc) => lerp(OCEAN, h, smoothstep(rc * 1.13, rc * 0.86, r));

  if (I.look === 'volcano') return (u, v) => {
    const r = Math.hypot(u, v), rc = coastR(u, v), a = Math.atan2(v, u);
    const p = clamp(1 - r / (rc * 0.95), 0, 1);
    let h = 2.2 + 84 * Math.pow(p, 1.35);
    // old lava ridges running down the sides, smoothed where the trail goes up
    const rid = 1 - Math.abs(N.fbm(Math.cos(a) * 2.6 + 9, Math.sin(a) * 2.6 + r * 0.006, 3) * 2), k = rough(u, v);
    h += rid * rid * 6 * Math.sin(p * Math.PI) * k;
    h += N.fbm(u * 0.02 + 4, v * 0.02 - 1, 4) * 4.5 * (0.35 + p) * (0.3 + 0.7 * k);
    h = Math.max(h, 2.2 + N.noise(u * 0.05, v * 0.05) * 0.6);
    // the crater, with a floor of lava
    if (r < 34) h = Math.min(h, lerp(50, h, clamp((r - 12) / 21, 0, 1)));
    return toSea(h, r, rc);
  };

  if (I.look === 'atoll') {
    const RING = I.R * 0.8, CH = [-Math.PI / 2 + 0.36, Math.PI / 2 - 0.55], HILL = -Math.PI / 2 - 0.42;
    I.ring = RING; I.channels = CH; I.hillA = HILL;
    return (u, v) => {
      const r = Math.hypot(u, v), a = Math.atan2(v, u);
      const wob = N.fbm(Math.cos(a) * 2.2 + 1, Math.sin(a) * 2.2 + 5, 3);
      const W = 19 + wob * 10, d = r - RING * (1 + wob * 0.06);
      const top = 2.6 + 1.5 * N.fbm(u * 0.03 + 7, v * 0.03, 3);
      const lagoon = -1.9 + N.noise(u * 0.05, v * 0.05) * 0.35;
      let h;
      if (Math.abs(d) < W) h = 0.9 + top * smoothstep(W, W * 0.3, Math.abs(d));
      else if (d < 0) h = lerp(0.9, lagoon, smoothstep(W, W + 14, -d));
      else h = lerp(0.9, OCEAN, smoothstep(W, W + 52, d));
      // a sand bar in the middle of the lagoon
      h = Math.max(h, 1.9 - r * 0.11);
      // the lighthouse hill
      const hx = Math.cos(HILL) * RING, hz = Math.sin(HILL) * RING, hd = Math.hypot(u - hx, v - hz);
      if (Math.abs(d) < W + 6) h += 15 * Math.exp(-(hd * hd) / (2 * 15 * 15));
      // two channels through the ring so boats can get into the lagoon
      for (const ca of CH) {
        const w = Math.abs(angDiff(a, ca)) * r;
        if (w < 10 && Math.abs(d) < W + 8) h = Math.min(h, lerp(-2.7, h, smoothstep(5.5, 10, w)));
      }
      return h;
    };
  }

  if (I.look === 'mountain') {
    const POND = { u: 82, v: 70, r: 16, y: 0 };
    I.pond = POND;
    const ground = (u, v) => {
      const r = Math.hypot(u, v);
      const bell = Math.exp(-((r / 80) ** 2));
      const rid = 1 - Math.abs(N.fbm(u * 0.012 + 3, v * 0.012 - 5, 4) * 2);
      const k = rough(u, v);
      const h = 3 + 84 * bell + (rid * rid * 12 * (0.25 + bell) - 3) * k + N.fbm(u * 0.03, v * 0.03, 3) * 3 * (0.3 + 0.7 * k);
      return Math.max(h, 2.4 + N.noise(u * 0.05, v * 0.05) * 0.5);
    };
    // a frozen pond on the gentle lower slopes, at the height the ground already has there
    POND.y = ground(POND.u, POND.v);
    return (u, v) => {
      const r = Math.hypot(u, v), rc = coastR(u, v);
      let h = ground(u, v);
      const dp = Math.hypot(u - POND.u, v - POND.v);
      h = dp < POND.r ? POND.y : clamp(h, POND.y - (dp - POND.r) * 1.2, POND.y + (dp - POND.r) * 1.2);
      return toSea(h, r, rc);
    };
  }

  // fungi: a ring of soft hills around a sunken hollow with a pond
  return (u, v) => {
    const r = Math.hypot(u, v), rc = coastR(u, v);
    let h = 5 + 8 * N.fbm(u * 0.014 + 1, v * 0.014 + 9, 4) + 13 * Math.exp(-(((r - 88) / 32) ** 2));
    h = lerp(3.4, h, smoothstep(24, 72, r));
    if (r < 16) h = lerp(-1.7, h, smoothstep(9, 16, r));
    else h = Math.max(h, 2.3 + N.noise(u * 0.05, v * 0.05) * 0.5);
    return toSea(h, r, rc);
  };
}

export function generateIsland(def) {
  const I = { ...def, half: HALF_I, segs: SEGS_I, cell: CELL_I };
  const N = makeNoise(def.seed);
  I.N = N;
  const shape = shapes(I, N);
  // flat ground for each place, like the sites on the main island
  const siteList = Object.values(I.sites).filter(s => s.r > 0);
  for (const s of siteList) s.y = Math.max(3, shape(s.u, s.v));
  const local = (u, v) => {
    let h = shape(u, v);
    // a flat pad for each place; around it the ground meets the hillside at a slope you can still walk up
    for (const s of siteList) {
      const d = Math.hypot(u - s.u, v - s.v);
      if (d < s.r) h = s.y;
      else h = clamp(h, s.y - (d - s.r) * 1.2, s.y + (d - s.r) * 1.2);
    }
    return h;
  };
  const V = SEGS_I + 1, heights = new Float32Array(V * V);
  I.x0 = def.x - HALF_I; I.z0 = def.z - HALF_I;
  for (let iz = 0; iz < V; iz++) for (let ix = 0; ix < V; ix++) heights[iz * V + ix] = local(I.x0 + ix * CELL_I - def.x, I.z0 + iz * CELL_I - def.z);
  I.heights = heights;
  I.heightAt = (x, z) => {
    const gx = (x - I.x0) / CELL_I, gz = (z - I.z0) / CELL_I;
    if (gx < 0 || gz < 0 || gx >= SEGS_I || gz >= SEGS_I) return OCEAN;
    const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const a = heights[iz * V + ix], b = heights[(iz + 1) * V + ix], c = heights[(iz + 1) * V + ix + 1], d = heights[iz * V + ix + 1];
    if (fx + fz <= 1) return a + (d - a) * fx + (b - a) * fz;
    return c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
  };
  I.contains = (x, z) => Math.abs(x - I.x0 - HALF_I) < HALF_I && Math.abs(z - I.z0 - HALF_I) < HALF_I;
  I.toWorld = (u, v) => ({ x: def.x + u, z: def.z + v });
  for (const s of Object.values(I.sites)) Object.assign(s, I.toWorld(s.u, s.v));
  return I;
}
