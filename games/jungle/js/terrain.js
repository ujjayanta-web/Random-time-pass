// The island's shape: hills, a river, a lake, a dirt road loop and flat ground for each place.
// Pure numbers only (no 3D code), so it can be checked on its own.
import { makeNoise, clamp, lerp, smoothstep } from './noise.js';

export const SIZE = 880, HALF = SIZE / 2, SEGS = 176, CELL = SIZE / SEGS, WATER = 0;

export const SITES = {
  base: { x: -250, z: 205, r: 34, b: 18, name: 'Ranger Base' },
  village: { x: 150, z: 120, r: 30, b: 16, name: 'Riverside Village' },
  campN: { x: -120, z: -250, r: 28, b: 16, name: 'North Camp' },
  campE: { x: 318, z: 40, r: 28, b: 16, name: 'East Camp' },
  temple: { x: 230, z: -200, r: 34, b: 22, name: 'Old Temple' },
};
export const LAKE = { x: 30, z: -70, r: 50, name: 'Blue Lake' };
export const RIVER = [[30, -70], [58, -5], [42, 70], [90, 150], [170, 200], [250, 262], [330, 330], [440, 440]];
const ROAD_KEYS = [[-250, 205], [-160, 228], [-60, 205], [10, 150], [150, 120], [240, 92], [318, 40], [318, -50], [268, -140],
  [230, -200], [130, -232], [20, -215], [-120, -250], [-205, -160], [-268, -30], [-285, 100]];

export function generateTerrain(seed = 1977) {
  const N = makeNoise(seed);

  /* ---------- river: distance and how far along it a point is ---------- */
  const riverLen = [0];
  for (let i = 1; i < RIVER.length; i++) riverLen.push(riverLen[i - 1] + Math.hypot(RIVER[i][0] - RIVER[i - 1][0], RIVER[i][1] - RIVER[i - 1][1]));
  function riverInfo(x, z) {
    let best = 1e9, s = 0;
    for (let i = 0; i < RIVER.length - 1; i++) {
      const [ax, az] = RIVER[i], [bx, bz] = RIVER[i + 1];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / L2, 0, 1);
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < best) { best = d; s = riverLen[i] + t * Math.sqrt(L2); }
    }
    return { d: best, s };
  }
  function riverPoint(s) {
    for (let i = 0; i < RIVER.length - 1; i++) {
      if (s <= riverLen[i + 1] || i === RIVER.length - 2) {
        const t = clamp((s - riverLen[i]) / (riverLen[i + 1] - riverLen[i]), 0, 1);
        const [ax, az] = RIVER[i], [bx, bz] = RIVER[i + 1];
        return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dir: Math.atan2(bx - ax, bz - az) };
      }
    }
  }

  /* ---------- the land before the river and road are cut in ---------- */
  function natural(x, z) {
    const n = N.fbm(x * 0.0045 + 11, z * 0.0045 - 7, 5);
    let h = 5 + n * 30;
    const r1 = 1 - Math.abs(N.fbm(x * 0.008 + 40, z * 0.008 + 3, 3));
    h += r1 * r1 * 9;
    h += 36 * Math.exp(-((x - 230) ** 2 + (z + 200) ** 2) / (2 * 90 * 90));
    h += 16 * Math.exp(-((x + 230) ** 2 + (z + 110) ** 2) / (2 * 110 * 110));
    h = Math.max(h, 2.4 + N.noise(x * 0.03, z * 0.03) * 0.9);
    const ang = Math.atan2(z, x);
    const rim = 398 + N.fbm(Math.cos(ang) * 1.7 + 5, Math.sin(ang) * 1.7 + 5, 3) * 70;
    const m = smoothstep(1.0, 0.8, Math.hypot(x, z) / rim);
    return lerp(-14, h, m);
  }
  const siteH = {};
  for (const k in SITES) siteH[k] = Math.max(3.2, natural(SITES[k].x, SITES[k].z));
  function withSites(x, z) {
    let h = natural(x, z);
    for (const k in SITES) {
      const s = SITES[k], d = Math.hypot(x - s.x, z - s.z);
      if (d < s.r + s.b) h = lerp(siteH[k], h, smoothstep(s.r, s.r + s.b, d));
    }
    return h;
  }

  /* ---------- the road: resampled, with a smoothed height profile and one bridge ---------- */
  const road = [];
  for (let i = 0; i < ROAD_KEYS.length; i++) {
    const [ax, az] = ROAD_KEYS[i], [bx, bz] = ROAD_KEYS[(i + 1) % ROAD_KEYS.length];
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 3));
    for (let k = 0; k < n; k++) road.push({ x: ax + (bx - ax) * k / n, z: az + (bz - az) * k / n });
  }
  const RN = road.length;
  const raw = road.map(p => withSites(p.x, p.z));
  road.forEach((p, i) => {
    let s = 0;
    for (let k = -10; k <= 10; k++) s += raw[(i + k + RN) % RN];
    p.h = s / 21;
    p.river = riverInfo(p.x, p.z).d;
  });
  // the bridge: where the road meets the river, level with the banks on either side
  let i0 = -1, i1 = -1;
  road.forEach((p, i) => { if (p.river < 21) { if (i0 < 0) i0 = i; i1 = i; } });
  let bridge = null;
  if (i0 >= 0) {
    const DECK = (road[(i0 - 3 + RN) % RN].h + road[(i1 + 3) % RN].h) / 2;
    for (let i = i0; i <= i1; i++) road[i].h = DECK;
    for (let k = 1; k <= 6; k++) {
      const t = k / 6;
      const a = road[(i0 - k + RN) % RN], b = road[(i1 + k) % RN];
      a.h = lerp(DECK, a.h, t);
      b.h = lerp(DECK, b.h, t);
    }
    const A = road[(i0 - 2 + RN) % RN], B = road[(i1 + 2) % RN];
    bridge = { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2, len: Math.hypot(B.x - A.x, B.z - A.z), yaw: Math.atan2(B.x - A.x, B.z - A.z), top: DECK, w: 8, i0, i1 };
  }
  // a coarse grid of road samples for fast nearest-road look-ups
  const RG = 24, rgrid = new Map();
  const rkey = (cx, cz) => cx * 1000 + cz;
  road.forEach((p, i) => {
    const k = rkey(Math.floor(p.x / RG), Math.floor(p.z / RG));
    if (!rgrid.has(k)) rgrid.set(k, []);
    rgrid.get(k).push(i);
  });
  function roadInfo(x, z) {
    const cx = Math.floor(x / RG), cz = Math.floor(z / RG);
    let best = 1e9, bi = -1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = rgrid.get(rkey(cx + a, cz + b));
      if (list) for (const i of list) { const d = (road[i].x - x) ** 2 + (road[i].z - z) ** 2; if (d < best) { best = d; bi = i; } }
    }
    if (bi < 0) return { d: 1e9, h: 0, i: -1 };
    // refine against the two segments either side of the nearest sample
    let d = Math.sqrt(best), h = road[bi].h;
    for (const j of [(bi - 1 + RN) % RN, bi]) {
      const A = road[j], B = road[(j + 1) % RN];
      const dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz;
      const t = clamp(((x - A.x) * dx + (z - A.z) * dz) / L2, 0, 1);
      const dd = Math.hypot(x - (A.x + dx * t), z - (A.z + dz * t));
      if (dd < d) { d = dd; h = lerp(A.h, B.h, t); }
    }
    return { d, h, i: bi };
  }

  /* ---------- final height ---------- */
  function finalHeight(x, z) {
    let h = withSites(x, z);
    const rv = riverInfo(x, z), rd = roadInfo(x, z);
    if (rd.d < 13 && rv.d > 15) h = lerp(rd.h - 0.12, h, smoothstep(4.5, 12, rd.d));
    const widen = smoothstep(200, 560, rv.s) * 6;
    h = Math.min(h, lerp(-2.6, h, smoothstep(4 + widen, 22 + widen, rv.d)));
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    h = Math.min(h, lerp(-4.5, h, smoothstep(LAKE.r * 0.5, LAKE.r + 25, dl)));
    return h;
  }

  const V = SEGS + 1;
  const heights = new Float32Array(V * V), roadD = new Float32Array(V * V), riverD = new Float32Array(V * V);
  for (let iz = 0; iz < V; iz++) for (let ix = 0; ix < V; ix++) {
    const x = -HALF + ix * CELL, z = -HALF + iz * CELL, k = iz * V + ix;
    heights[k] = finalHeight(x, z);
    roadD[k] = roadInfo(x, z).d;
    riverD[k] = riverInfo(x, z).d;
  }

  // height on the same triangles the terrain mesh is drawn with
  function heightAt(x, z) {
    const gx = (x + HALF) / CELL, gz = (z + HALF) / CELL;
    if (gx < 0 || gz < 0 || gx >= SEGS || gz >= SEGS) return -14;
    const ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz;
    const a = heights[iz * V + ix], b = heights[(iz + 1) * V + ix], c = heights[(iz + 1) * V + ix + 1], d = heights[iz * V + ix + 1];
    if (fx + fz <= 1) return a + (d - a) * fx + (b - a) * fz;
    return c + (b - c) * (1 - fx) + (d - c) * (1 - fz);
  }
  function normalAt(x, z) {
    const e = 1.5, hx = heightAt(x + e, z) - heightAt(x - e, z), hz = heightAt(x, z + e) - heightAt(x, z - e);
    const nx = -hx / (2 * e), nz = -hz / (2 * e), l = Math.hypot(nx, 1, nz);
    return { x: nx / l, y: 1 / l, z: nz / l };
  }

  return { N, heights, roadD, riverD, heightAt, normalAt, roadInfo, riverInfo, riverPoint, riverLength: riverLen[riverLen.length - 1], road, bridge, siteH };
}
