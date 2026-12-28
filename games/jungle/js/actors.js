// Everything that moves: the explorer, jeeps, boats, poachers on foot and in jeeps, villagers and animals.
import * as THREE from '../lib/three.min.js';
import { makePerson, posePerson, makeJeep, makeBoat, makeTapir, makeBird, piece, bakedMesh } from './models.js';
import { clamp, lerp, mulberry32 } from './noise.js';
import { WATER, HALF } from './terrain.js';
import { WORLD_R } from './islands.js';

const G = 20, TAU = Math.PI * 2;
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const lerpAngle = (a, b, t) => a + angDiff(a, b) * clamp(t, 0, 1);
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const POACHER_LOOK = { shirt: 0x5b6142, pants: 0x34352a, hat: 'cap', hatColor: 0x2b2b26, scarf: 0x8a1f1f, pack: null, skin: 0xb97f52, boots: 0x222222 };
const ALERT_CHASERS = [0, 1, 2, 4];

/* ---------- a small particle pool: dust, splashes, smoke, sparkles, feathers ---------- */
function createFx(scene) {
  const N = 420;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), P = [];
  for (let i = 0; i < N; i++) { P.push({ life: 0 }); pos[i * 3 + 1] = -999; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const c = cv.getContext('2d'), gr = c.createRadialGradient(16, 16, 2, 16, 16, 15);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = gr; c.fillRect(0, 0, 32, 32);
  const mat = new THREE.PointsMaterial({ size: 0.9, vertexColors: true, map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  let next = 0;
  const tmp = new THREE.Color();
  return {
    emit(x, y, z, n, { color = 0xffffff, speed = 2, up = 2, life = 1, grav = 4, spread = 0.3 } = {}) {
      tmp.set(color);
      for (let k = 0; k < n; k++) {
        const p = P[next];
        next = (next + 1) % N;
        const a = Math.random() * TAU, s = speed * (0.4 + Math.random() * 0.6);
        Object.assign(p, { x: x + (Math.random() - 0.5) * spread, y, z: z + (Math.random() - 0.5) * spread, vx: Math.cos(a) * s, vy: up * (0.5 + Math.random() * 0.7), vz: Math.sin(a) * s, life, max: life, grav, r: tmp.r, g: tmp.g, b: tmp.b });
      }
    },
    update(dt) {
      for (let i = 0; i < N; i++) {
        const p = P[i];
        if (p.life <= 0) { if (pos[i * 3 + 1] !== -999) pos[i * 3 + 1] = -999; continue; }
        p.life -= dt;
        p.vy -= p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.vx *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5;
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        const k = clamp(p.life / p.max * 1.6, 0, 1);
        col[i * 3] = p.r * k; col[i * 3 + 1] = p.g * k; col[i * 3 + 2] = p.b * k;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
  };
}

function makeStars() {
  const g = new THREE.Group();
  for (let k = 0; k < 3; k++) {
    const s = bakedMesh([piece(new THREE.OctahedronGeometry(0.13, 0), 0xffe14a)], undefined, false);
    const a = k / 3 * TAU;
    s.position.set(Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38);
    g.add(s);
  }
  g.position.y = 2.05;
  g.visible = false;
  return g;
}

export function createActors(scene, W, game) {
  const fx = createFx(scene);
  W.fxRef.fx = fx;
  const rng = mulberry32(777);
  const { groundAt, heightAt, collide, depthAt } = W;
  const terrainNormal = W.normalAt;
  // the island an (x, z) point belongs to, if any
  const isleAt = (x, z) => W.isles.find(s => Math.abs(x - s.x) < 230 && Math.abs(z - s.z) < 230) || null;

  function los(a, ah, b, bh) {
    for (let t = 0.12; t < 0.95; t += 0.12) {
      const x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t);
      if (heightAt(x, z) > lerp(a.y + ah, b.y + bh, t)) return false;
    }
    return true;
  }

  /* ================= vehicles ================= */
  class Vehicle {
    constructor(kind, spawn, opts = {}) {
      this.kind = kind;
      this.spawn = { ...spawn };
      this.mesh = kind === 'jeep' ? makeJeep(opts) : makeBoat(opts);
      this.mesh.rotation.order = 'YXZ';
      scene.add(this.mesh);
      this.poacher = !!opts.poacher;
      this.maxMul = opts.maxMul ?? 1;
      this.driver = null;
      this.reset();
    }
    reset() {
      Object.assign(this, { x: this.spawn.x, z: this.spawn.z, yaw: this.spawn.yaw, speed: 0, vy: 0, steer: 0, air: false, airT: 0, pitch: 0, roll: 0, flooded: false, vyGround: 0, bump: 0 });
      this.y = this.kind === 'jeep' ? groundAt(this.x, this.z, heightAt(this.x, this.z) + 1) : WATER - 0.25;
      this.sync(0);
    }
    get fx() { return Math.sin(this.yaw); }
    get fz() { return Math.cos(this.yaw); }
    get vel() { return { x: this.fx * this.speed, z: this.fz * this.speed }; }
    toWorld(lx, lz) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return { x: this.x + lx * c + lz * s, z: this.z - lx * s + lz * c }; }
    drive(dt, throttle, steerIn, brake) { return this.kind === 'jeep' ? this.driveJeep(dt, throttle, steerIn, brake) : this.driveBoat(dt, throttle, steerIn, brake); }

    driveJeep(dt, throttle, steerIn, brake) {
      const ACC = 12, BRAKE = 28, MAXR = 9;
      // how deep the jeep sits in water (the bridge deck keeps it dry)
      const onRoad = W.roadInfo(this.x, this.z).d < 6.5, depth = this.air ? 0 : WATER - this.y;
      if (depth > 1.75 && !this.air) { this.flooded = true; }
      if (this.flooded) { throttle = 0; steerIn = 0; }
      const max = 26 * this.maxMul * (onRoad ? 1 : 0.76) * (depth > 0.35 ? 0.45 : 1);
      this.steer = lerp(this.steer, steerIn, clamp(dt * 7, 0, 1));
      let events = null;
      if (!this.air || this.airT < 0.2) {
        const sp = this.speed;
        if (throttle > 0.05) this.speed += (sp < -0.3 ? BRAKE : ACC * (1 - clamp(sp / max, 0, 1) * 0.55)) * throttle * dt;
        else if (throttle < -0.05) this.speed += (sp > 0.3 ? -BRAKE : -ACC * 0.75) * -throttle * dt;
        else this.speed -= Math.sign(sp) * Math.min(Math.abs(sp), (this.flooded ? 14 : 3.5) * dt);
        if (brake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), BRAKE * 0.7 * dt);
        if (this.speed > max) this.speed = Math.max(max, this.speed - 12 * dt);
        if (this.speed < -MAXR) this.speed = -MAXR;
        const ang = this.steer * lerp(0.62, 0.2, clamp(Math.abs(this.speed) / 26, 0, 1));
        let rate = this.speed * Math.tan(ang) / 2.6;
        if (brake && Math.abs(this.speed) > 6) rate *= 1.55;
        this.yaw -= rate * dt;
      }
      const ox = this.x, oz = this.z;
      this.x += this.fx * this.speed * dt;
      this.z += this.fz * this.speed * dt;
      // too steep to climb
      const n = terrainNormal(this.x, this.z);
      if (n.y < 0.62 && !this.air && Math.abs(this.y - heightAt(ox, oz)) < 0.4 && heightAt(this.x, this.z) > heightAt(ox, oz) + 0.02) {
        this.x = ox; this.z = oz;
        this.speed *= -0.25;
      }
      // solid things
      let hit = null;
      for (const off of [1.25, -1.25]) {
        const c = this.toWorld(0, off), p = { x: c.x, z: c.z };
        const h = collide(p, 1.05, this.y + 0.2, 1.9, 0.55);
        if (h) { this.x += p.x - c.x; this.z += p.z - c.z; hit = h; }
      }
      if (hit) {
        const into = -(hit.nx * this.fx + hit.nz * this.fz) * Math.sign(this.speed);
        const impact = Math.abs(this.speed) * Math.max(0, into);
        if (into > 0.35) this.speed *= -0.28; else this.speed *= 1 - 1.5 * dt;
        if (impact > 3) events = { crash: impact };
      }
      // ground under the four wheels
      const yRef = this.y + 0.3;
      const w = [[0.98, 1.3], [-0.98, 1.3], [0.98, -1.3], [-0.98, -1.3]].map(([a, b]) => { const p = this.toWorld(a, b); return groundAt(p.x, p.z, yRef, 0.6); });
      const hF = (w[0] + w[1]) / 2, hB = (w[2] + w[3]) / 2, hL = (w[0] + w[2]) / 2, hR = (w[1] + w[3]) / 2;
      const target = Math.max((hF + hB) / 2, groundAt(this.x, this.z, yRef, 0.6) - 0.15);
      if (!this.air) {
        this.speed -= G * 0.55 * ((hF - hB) / 2.6) * dt;
        const yb = this.y + this.vyGround * dt - 0.5 * G * dt * dt;
        if ((target < yb - 0.08 && Math.abs(this.speed) > 6) || target < this.y - 0.6) { this.air = true; this.airT = 0; this.vy = this.vyGround; }
        else {
          const lim = Math.abs(this.speed) * 0.7 + 3;
          this.vyGround = clamp((target - this.y) / Math.max(dt, 1e-3), -lim, lim);
          this.y = target;
          this.pitch = lerp(this.pitch, -Math.atan2(hF - hB, 2.6), clamp(dt * 12, 0, 1));
          this.roll = lerp(this.roll, Math.atan2(hL - hR, 1.96), clamp(dt * 12, 0, 1));
        }
      }
      if (this.air) {
        this.airT += dt;
        this.vy -= G * dt;
        this.y += this.vy * dt;
        this.pitch = lerp(this.pitch, 0.12, dt);
        if (this.y <= target) {
          if (this.vy < -6) events = { ...(events || {}), land: -this.vy };
          this.y = target; this.air = false; this.vy = 0; this.vyGround = 0; this.bump = 0.25;
        }
      }
      if (depth > 0.2 && Math.abs(this.speed) > 4 && rng() < 0.6) { const b = this.toWorld(0, -1.6); fx.emit(b.x, WATER + 0.2, b.z, 2, { color: 0xd8f4ff, speed: 2, up: 3.5, life: 0.7, grav: 9 }); }
      else if (!this.air && !onRoad && Math.abs(this.speed) > 8 && rng() < 0.25) { const b = this.toWorld(0, -2); fx.emit(b.x, this.y + 0.3, b.z, 1, { color: 0xa48a62, speed: 1, up: 1.2, life: 1, grav: 0.5 }); }
      else if (onRoad && Math.abs(this.speed) > 12 && rng() < 0.35) { const b = this.toWorld(0, -2); fx.emit(b.x, this.y + 0.3, b.z, 1, { color: 0xc8a676, speed: 1.2, up: 1.4, life: 1.1, grav: 0.4 }); }
      this.bound();
      this.sync(dt);
      return events;
    }

    driveBoat(dt, throttle, steerIn, brake) {
      const ACC = 9, MAX = 20;
      this.steer = lerp(this.steer, steerIn, clamp(dt * 5, 0, 1));
      if (throttle > 0.05) this.speed += ACC * throttle * dt * (1 - clamp(this.speed / MAX, 0, 1) * 0.7);
      else if (throttle < -0.05) this.speed += (this.speed > 0 ? -ACC * 1.6 : -ACC * 0.6) * -throttle * dt;
      this.speed -= this.speed * (brake ? 2.4 : 0.35) * dt;
      this.speed = clamp(this.speed, -6, MAX);
      // nearly stopped (say, nosed into a bank), the boat pivots the way the throttle asks
      const turnDir = Math.abs(this.speed) > 0.6 ? Math.sign(this.speed) : throttle < -0.05 ? -1 : 1;
      this.yaw -= this.steer * 1.25 * clamp(Math.abs(this.speed) / 5, 0.4, 1) * turnDir * dt;
      const ox = this.x, oz = this.z;
      this.x += this.fx * this.speed * dt;
      this.z += this.fz * this.speed * dt;
      let events = null;
      const nose = this.toWorld(0, 2.3 * Math.sign(this.speed || 1));
      if (depthAt(nose.x, nose.z) < 0.55 || depthAt(this.x, this.z) < 0.7) {
        this.x = ox; this.z = oz;
        if (Math.abs(this.speed) > 3) events = { crash: Math.abs(this.speed) * 0.6 };
        this.speed = Math.abs(this.speed) > 2 ? this.speed * -0.3 : 0;
      }
      for (const off of [1.2, -1.2]) {
        const c = this.toWorld(0, off), p = { x: c.x, z: c.z };
        const h = collide(p, 1.0, WATER - 1, 2.2, 0);
        if (h) {
          this.x += p.x - c.x; this.z += p.z - c.z;
          // a head-on knock stops the boat; a glancing one lets it slide along
          const into = Math.max(0, -(this.fx * h.nx + this.fz * h.nz) * Math.sign(this.speed || 1));
          if (Math.abs(this.speed) > 4 && into > 0.5) events = { crash: Math.abs(this.speed) * 0.5 * into };
          this.speed *= 1 - 0.85 * into * into - 0.04;
        }
      }
      this.y = WATER - 0.25 + W.waveAt(this.x, this.z);
      this.pitch = lerp(this.pitch, -clamp(this.speed, 0, 20) * 0.011 - (W.waveAt(nose.x, nose.z) - W.waveAt(this.x, this.z)) * 0.3, clamp(dt * 4, 0, 1));
      this.roll = lerp(this.roll, this.steer * clamp(this.speed, 0, 20) * 0.012, clamp(dt * 4, 0, 1));
      if (Math.abs(this.speed) > 5) {
        const b = this.toWorld(0, -2.4);
        if (rng() < 0.8) fx.emit(b.x, WATER + 0.1, b.z, 2, { color: 0xe8fbff, speed: 1.6, up: 2.2, life: 0.8, grav: 7 });
        if (rng() < 0.4) { const s = this.toWorld(rng() < 0.5 ? 1 : -1, 1.6); fx.emit(s.x, WATER + 0.1, s.z, 1, { color: 0xe8fbff, speed: 1.2, up: 1.6, life: 0.6, grav: 7 }); }
      }
      this.bound();
      this.sync(dt);
      return events;
    }
    bound() {
      const r = Math.hypot(this.x, this.z), lim = WORLD_R;
      if (r > lim) { this.x *= lim / r; this.z *= lim / r; this.speed *= 0.5; }
    }
    sync(dt) {
      const m = this.mesh;
      this.bump = Math.max(0, this.bump - dt);
      m.position.set(this.x, this.y + (this.bump > 0 ? Math.sin(this.bump * 25) * 0.05 : 0), this.z);
      m.rotation.set(this.pitch, this.yaw, this.roll);
      const u = m.userData;
      if (u.wheels) {
        for (const w of u.wheels) w.rotation.x += this.speed * dt / 0.45;
        for (const p of u.pivots) p.rotation.y = -this.steer * 0.5;
      }
      if (u.prop) u.prop.rotation.z += (2 + Math.abs(this.speed) * 3) * dt;
    }
    dropOffPoint() {
      for (const side of [1, -1, 0]) {
        const p = side ? this.toWorld(side * 2.1, -0.2) : this.toWorld(0, -3.4);
        if (!W.blocked(p.x, p.z, 0.4, groundAt(p.x, p.z) + 0.1)) return p;
      }
      return this.toWorld(2.2, 0);
    }
  }

  const jeeps = W.spawns.jeeps.map(s => new Vehicle('jeep', s));
  const boats = W.spawns.boats.map(s => new Vehicle('boat', s));
  const poJeeps = [];
  for (const key of ['campN', 'campE']) {
    for (const s of W.spawns.poJeeps[key]) {
      const v = new Vehicle('jeep', s, { body: 0x5a4a3a, trim: 0x2a2420, poacher: true, maxMul: 0.86 });
      Object.assign(v, { ai: 'parked', camp: key, stuck: 0, reverseT: 0, disabledT: 0, pinned: false, smokeT: 0, rammed: 0 });
      const d = makePerson(POACHER_LOOK);
      d.position.copy(v.mesh.userData.seat);
      posePerson(d, 'sit', 0);
      v.mesh.add(d);
      v.stars = makeStars();
      d.add(v.stars);
      v.driverMesh = d;
      poJeeps.push(v);
    }
  }
  const vehicles = [...jeeps, ...boats, ...poJeeps];
  const landVehicles = [...jeeps, ...poJeeps];

  /* ================= people ================= */
  class Person {
    constructor(look, x, z) {
      this.mesh = makePerson(look);
      scene.add(this.mesh);
      this.x = x; this.z = z; this.y = heightAt(x, z); this.yaw = rng() * TAU;
      this.vx = 0; this.vz = 0; this.vy = 0; this.phase = rng() * 10; this.mode = 'idle';
      this.stars = makeStars();
      this.mesh.add(this.stars);
    }
    walk(dt, tx, tz, speed) {
      const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
      if (d < 0.3) { this.vx = this.vz = 0; return d; }
      this.vx = lerp(this.vx, dx / d * speed, clamp(dt * 8, 0, 1));
      this.vz = lerp(this.vz, dz / d * speed, clamp(dt * 8, 0, 1));
      return d;
    }
    step(dt, { swimOK = false } = {}) {
      const ox = this.x, oz = this.z;
      this.x += this.vx * dt; this.z += this.vz * dt;
      if (!swimOK && depthAt(this.x, this.z) > 0.9) { this.x = ox; this.z = oz; this.vx *= -0.5; this.vz *= -0.5; }
      const p = { x: this.x, z: this.z };
      collide(p, 0.38, this.y, 1.75);
      this.x = p.x; this.z = p.z;
      const g = groundAt(this.x, this.z, this.y);
      if (this.vy > 0 || this.y > g + 0.05) { this.vy -= G * dt; this.y += this.vy * dt; if (this.y <= g) { this.y = g; this.vy = 0; } }
      else this.y = g;
      const sp = Math.hypot(this.vx, this.vz);
      if (sp > 0.3) this.yaw = lerpAngle(this.yaw, Math.atan2(this.vx, this.vz), dt * 10);
      this.phase += dt * (sp > 5 ? sp * 1.9 : sp * 2.6);
      return sp;
    }
    sync() {
      this.mesh.position.set(this.x, this.y, this.z);
      this.mesh.rotation.y = this.yaw;
      posePerson(this.mesh, this.mode, this.phase);
      if (this.stars.visible) { this.stars.rotation.y += 0.12; this.stars.position.y = this.mode === 'down' ? 0.75 : 2.05; }
    }
    knock(fromX, fromZ, power) {
      const dx = this.x - fromX, dz = this.z - fromZ, d = Math.hypot(dx, dz) || 1;
      this.vx = dx / d * power; this.vz = dz / d * power; this.vy = power * 0.55;
      this.y += 0.05;
    }
  }

  /* ---------- the player ---------- */
  const player = new Person({}, W.spawns.player.x, W.spawns.player.z);
  Object.assign(player, { yaw: W.spawns.player.yaw, health: 100, hurtT: 9, downT: 0, vehicle: null, swimming: false, grounded: true, invuln: 0, airT: 0, seenT: 99 });
  player.mesh.traverse(o => { o.castShadow = true; });

  function enterVehicle(v) {
    player.vehicle = v;
    player.swimming = false; player.climb = null;
    v.driver = 'player';
    v.flooded = v.kind === 'jeep' ? v.flooded : false;
    v.mesh.add(player.mesh);
    player.mesh.position.copy(v.mesh.userData.seat);
    player.mesh.rotation.set(0, 0, 0);
    posePerson(player.mesh, 'sit', 0);
    game.sfx(v.kind === 'jeep' ? 'door' : 'splash');
  }
  function exitVehicle() {
    const v = player.vehicle;
    v.mesh.remove(player.mesh);
    scene.add(player.mesh);
    v.driver = null;
    let p;
    if (v.kind === 'boat') {
      // step onto a nearby dock or land if there is some, otherwise into the water
      p = null;
      for (let r = 2; r <= 8 && !p; r += 0.5) for (let a = 0; a < TAU; a += Math.PI / 12) {
        const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r, g = groundAt(x, z, WATER + 1.5);
        if ((depthAt(x, z) < 0.6 || g > WATER + 0.3) && !W.blocked(x, z, 0.4, g + 0.1)) { p = { x, z }; break; }
      }
      if (!p) p = v.toWorld(1.8, 0);
    } else p = v.dropOffPoint();
    player.x = p.x; player.z = p.z; player.y = groundAt(p.x, p.z, v.kind === 'boat' ? WATER + 1.5 : v.y + 1);
    player.vx = player.vz = player.vy = 0;
    player.swimming = player.y < WATER - 0.6;
    player.yaw = v.yaw;
    player.vehicle = null;
    game.sfx('door');
  }

  function nearestVehicle() {
    let best = null, bd = 1e9;
    for (const v of [...jeeps, ...boats]) {
      if (v.driver) continue;
      const d = dist2(v, player), lim = v.kind === 'boat' ? 4.6 : 3.6;
      if (d < lim && d < bd && !(v.kind === 'jeep' && v.flooded)) { bd = d; best = v; }
    }
    return best;
  }

  function hurtPlayer(amount, fromX, fromZ, power = 7, why = 'hit') {
    if (player.invuln > 0 || game.paused) return;
    player.health -= amount;
    player.hurtT = 0;
    player.invuln = 1.5;
    game.onHurt(amount, why);
    if (!player.vehicle && power > 0) { player.climb = null; player.knock(fromX, fromZ, power); player.downT = 0.8; }
  }

  function updatePlayer(dt, input, camYaw) {
    player.invuln = Math.max(0, player.invuln - dt);
    player.hurtT += dt;
    if (player.hurtT > 5 && player.health < 100) player.health = Math.min(100, player.health + 6 * dt);
    if (player.vehicle) return updateDriving(dt, input);
    const m = input.move();
    const cfx = Math.sin(camYaw), cfz = Math.cos(camYaw), rx = -cfz, rz = cfx;
    let dx = cfx * m.y + rx * m.x, dz = cfz * m.y + rz * m.x;
    // ladders: walk into one to climb it, walk away from it to climb down, jump to let go
    if (player.climb) return climbLadder(dt, player.climb, dx, dz, input);
    if (player.downT <= 0 && !player.swimming && m.mag > 0.3) {
      const ml = Math.hypot(dx, dz) || 1;
      for (const L of W.ladders) {
        const toward = -(dx * L.ox + dz * L.oz) / ml;
        const below = Math.hypot(player.x - L.x, player.z - L.z) < 0.95 && player.y < L.top - 1 && toward > 0.5;
        const above = Math.hypot(player.x - L.edge.x, player.z - L.edge.z) < 0.85 && Math.abs(player.y - L.top) < 0.35 && toward < -0.6;
        if (below || above) { player.climb = L; player.vx = player.vz = player.vy = 0; if (above) player.y = L.top - 0.5; return climbLadder(dt, L, dx, dz, input); }
      }
    }
    const sprint = input.down('sprint') || (input.isTouch && m.mag > 0.92);
    const depth = depthAt(player.x, player.z);
    player.swimming = depth > 1.3 && player.y < WATER - 0.6 || (player.swimming && depth > 1.05 && player.y < WATER - 0.3);
    // a bounce off a springy cap carries you at full speed with a good grip on the air, so the next cap is in reach
    player.bounceT = Math.max(0, (player.bounceT || 0) - dt);
    let speed = player.swimming ? 3.4 : sprint || player.bounceT > 0 ? 8.2 : 4.6;
    speed *= Math.min(1, m.mag * 1.15);
    if (player.downT > 0) { player.downT -= dt; dx = dz = 0; speed = 0; }
    const grounded = player.y <= groundAt(player.x, player.z, player.y) + 0.05;
    const here = isleAt(player.x, player.z), ice = here?.ice;
    const onIce = !!ice && grounded && Math.abs(player.y - ice.y) < 0.4 && Math.hypot(player.x - ice.x, player.z - ice.z) < ice.r;
    if (onIce) speed *= 1.15;
    player.launchT = Math.max(0, (player.launchT || 0) - dt);
    const k = player.launchT > 0 ? 0 : player.downT > 0 ? 2 : onIce ? 1.4 : grounded || player.swimming ? 12 : player.bounceT > 0 ? 5 : 2.5;
    player.vx = lerp(player.vx, dx * speed, clamp(k * dt, 0, 1));
    player.vz = lerp(player.vz, dz * speed, clamp(k * dt, 0, 1));
    const ox = player.x, oz = player.z;
    player.x += player.vx * dt; player.z += player.vz * dt;
    // the island ends somewhere
    const r = Math.hypot(player.x, player.z);
    if (r > WORLD_R - 20) { player.x *= (WORLD_R - 20) / r; player.z *= (WORLD_R - 20) / r; game.toast('The currents are too strong out here. Head back toward the islands.'); }
    // steep slopes are too much to walk up
    const n = terrainNormal(player.x, player.z);
    // (only bare ground: stairs, ramps and decks built over a steep bank can always be climbed)
    const bare = (x, z) => groundAt(x, z, player.y) <= heightAt(x, z) + 0.02;
    if (n.y < 0.6 && !player.swimming && Math.abs(player.y - heightAt(ox, oz)) < 0.3 && heightAt(player.x, player.z) > heightAt(ox, oz) + 0.01 && bare(ox, oz) && bare(player.x, player.z)) {
      // too steep to climb: keep only the sideways part of the step, so you slide along the slope and can find a way round
      const hl = Math.hypot(n.x, n.z) || 1, ux = -n.x / hl, uz = -n.z / hl;
      let mx = player.x - ox, mz = player.z - oz;
      const up = mx * ux + mz * uz;
      if (up > 0) { mx -= ux * up; mz -= uz * up; }
      player.x = ox + mx + n.x * 0.02; player.z = oz + mz + n.z * 0.02;
      if (heightAt(player.x, player.z) > heightAt(ox, oz) + 0.05) { player.x = ox + n.x * 0.04; player.z = oz + n.z * 0.04; }
    }
    // a swimmer can pull up onto a dock, deck or stairs that is close above the water
    if (player.swimming && player.downT <= 0 && Math.hypot(player.vx, player.vz) > 0.8) {
      const sp = Math.hypot(player.vx, player.vz), qx = player.x + player.vx / sp * 0.6, qz = player.z + player.vz / sp * 0.6;
      const gq = groundAt(qx, qz, WATER + 1.6);
      if (gq > WATER + 0.3 && gq > heightAt(qx, qz) + 0.3 && !W.blocked(qx, qz, 0.38, gq + 0.05)) {
        player.x = qx; player.z = qz; player.y = gq; player.vy = 0; player.swimming = false;
        game.sfx('jump');
        fx.emit(qx, WATER + 0.1, qz, 6, { color: 0xe8fbff, speed: 1.2, up: 1.6, life: 0.6, grav: 6 });
      }
    }
    const p = { x: player.x, z: player.z };
    collide(p, 0.38, player.y, 1.75);
    player.x = p.x; player.z = p.z;
    const g = groundAt(player.x, player.z, player.y);
    if (player.swimming) {
      const sy = WATER - 1.05 + W.waveAt(player.x, player.z) * 0.6;
      player.y = Math.max(g, lerp(player.y, sy, clamp(dt * 6, 0, 1)));
      player.vy = 0;
      if (Math.hypot(player.vx, player.vz) > 1 && rng() < 0.2) fx.emit(player.x, WATER + 0.1, player.z, 1, { color: 0xe8fbff, speed: 0.8, up: 1.2, life: 0.5, grav: 6 });
    } else {
      if (grounded && player.vy <= 0) {
        if (g < player.y - 0.35) player.vy = 0; // walked off an edge: start falling
        else { player.y = g; player.vy = 0; player.airT = 0; }
        if (input.pressed('jump') && player.downT <= 0) { player.vy = 7.2; player.y += 0.02; game.sfx('jump'); }
        // springy mushroom caps throw you up high
        const pad = here?.pads.find(q => Math.abs(player.y - q.top) < 0.3 && Math.abs(player.x - q.x) < q.hw && Math.abs(player.z - q.z) < q.hw);
        if (pad && player.downT <= 0) {
          player.vy = pad.v * (input.down('jump') ? 1.12 : 1); player.y += 0.05; player.bounceT = 2.2;
          game.sfx('bounce');
          fx.emit(player.x, player.y + 0.2, player.z, 10, { color: 0xbaffef, speed: 2.6, up: 2.5, life: 0.8, grav: 3 });
        }
      }
      if (player.y > g + 0.001 || player.vy > 0) {
        player.vy -= G * dt;
        player.y += player.vy * dt;
        player.airT += dt;
        if (player.y <= g) {
          const soft = here?.pads.some(q => Math.abs(g - q.top) < 0.3 && Math.abs(player.x - q.x) < q.hw && Math.abs(player.z - q.z) < q.hw);
          // the spongy moss of Glowcap Hollow takes most of the sting out of a fall from a cap
          const cushion = here?.key === 'glow' ? 0.4 : 1;
          if (player.vy < -14 && !soft) hurtPlayer(Math.round((-player.vy - 14) * 4 * cushion), player.x, player.z, 0, 'fall');
          if (player.vy < -6) fx.emit(player.x, g + 0.1, player.z, 5, { color: 0xb59a72, speed: 1.5, up: 0.8, life: 0.6, grav: 2 });
          player.y = g; player.vy = 0;
        }
      }
    }
    if (here) hazards(here);
    const sp = Math.hypot(player.vx, player.vz);
    if (sp > 0.3 && player.downT <= 0) player.yaw = lerpAngle(player.yaw, Math.atan2(player.vx, player.vz), dt * 12);
    player.phase += dt * (player.swimming ? 4 : sp > 5.5 ? sp * 1.75 : sp * 2.5);
    player.mode = player.downT > 0 ? 'down' : player.swimming ? 'swim' : player.airT > 0.12 ? 'jump' : sp > 5.5 ? 'run' : sp > 0.4 ? 'walk' : 'idle';
    player.mesh.position.set(player.x, player.y, player.z);
    player.mesh.rotation.set(0, player.yaw, 0);
    posePerson(player.mesh, player.mode, player.phase);
    if (player.mode === 'down') { player.mesh.userData.rig.hips.rotation.x = -1.35; player.mesh.userData.rig.hips.position.y = 0.35; }
    if (player.mode === 'run' && grounded && rng() < 0.08) fx.emit(player.x, player.y + 0.1, player.z, 1, { color: 0xb59a72, speed: 0.6, up: 0.5, life: 0.5, grav: 0.5 });
    return null;
  }

  // lava and steam vents hurt; lava also throws you back out toward the rim
  function hazards(isle) {
    for (const h of isle.hazards) {
      const d = Math.hypot(player.x - h.x, player.z - h.z);
      if (d > h.r || player.y > h.top) continue;
      if (h.kind === 'vent' && !h.vent.on) continue;
      if (player.invuln > 0) continue;
      if (h.kind === 'lava') {
        hurtPlayer(h.hit, h.x, h.z, 0, 'lava');
        // the lava spits you up and out over the rim
        const a = Math.atan2(player.z - h.z, player.x - h.x) + (Math.hypot(player.x - h.x, player.z - h.z) < 0.5 ? rng() * TAU : 0);
        player.vx = Math.cos(a) * 9.5; player.vz = Math.sin(a) * 9.5; player.vy = 17.5; player.y += 0.1; player.downT = 0; player.launchT = 2.2;
        fx.emit(player.x, player.y, player.z, 14, { color: 0xff7a2a, speed: 3, up: 4, life: 0.7, grav: 8 });
      } else {
        hurtPlayer(h.hit, h.x, h.z, 6, h.why);
        player.vy = 6;
      }
    }
  }

  function climbLadder(dt, L, dx, dz, input) {
    player.x = L.x + L.ox * 0.42; player.z = L.z + L.oz * 0.42;
    player.yaw = Math.atan2(-L.ox, -L.oz);
    const up = clamp(-(dx * L.ox + dz * L.oz), -1, 1);   // toward the tower climbs up
    player.y += up * 2.8 * dt;
    player.phase += Math.abs(up) * dt * 7;
    player.airT = 0; player.vy = 0;
    if (player.y >= L.top) { player.climb = null; player.x = L.deck.x; player.z = L.deck.z; player.y = L.top; }
    else if (up < 0 && player.y <= heightAt(player.x, player.z) + 0.05) { player.climb = null; player.y = groundAt(player.x, player.z, player.y + 0.3); }
    else if (input.pressed('jump')) { player.climb = null; player.vx = L.ox * 3; player.vz = L.oz * 3; player.vy = 2.5; }
    player.mode = up ? 'walk' : 'idle';
    player.mesh.position.set(player.x, player.y, player.z);
    player.mesh.rotation.set(0, player.yaw, 0);
    posePerson(player.mesh, player.mode, player.phase);
    return null;
  }

  function updateDriving(dt, input) {
    const v = player.vehicle, m = input.move();
    const ev = v.drive(dt, m.y, m.x, input.down('jump'));
    player.x = v.x; player.z = v.z; player.y = v.y;
    if (ev?.crash > 6) game.sfx('crash', ev.crash);
    if (ev?.land) game.sfx('thud', ev.land);
    if (v.flooded) game.toast('The jeep is stuck in deep water. Press E to climb out.');
    return ev;
  }

  /* ---------- poachers on foot ---------- */
  const foot = [];
  for (const key of ['campN', 'campE']) for (const s of W.spawns.poachers[key]) {
    const p = new Person(POACHER_LOOK, s.x, s.z);
    Object.assign(p, { camp: key, home: { x: s.x, z: s.z }, ai: 'patrol', t: rng() * 3, tx: s.x, tz: s.z, dizzy: 0, tackleCD: 0 });
    foot.push(p);
  }

  /* ---------- villagers and animals ---------- */
  const villagers = W.spawns.villagers.map(s => {
    const p = new Person(s.look || { shirt: s.color, pants: 0x5a4a3a, hat: rng() < 0.5 ? 'wrap' : null, hatColor: 0xe8d8b0, pack: null, scarf: null, skin: 0xa8714a }, s.x, s.z);
    Object.assign(p, { home: { x: s.x, z: s.z }, t: rng() * 4, tx: s.x, tz: s.z, dodge: 0, roam: s.roam ?? 5 });
    return p;
  });
  const animals = [];
  {
    const r2 = mulberry32(31);
    let tries = 0;
    while (animals.length < 14 && tries++ < 2000) {
      const x = (r2() - 0.5) * HALF * 1.6, z = (r2() - 0.5) * HALF * 1.6, h = heightAt(x, z);
      if (h < 3 || terrainNormal(x, z).y < 0.85 || W.roadInfo(x, z).d < 10) continue;
      const m = makeTapir();
      scene.add(m);
      animals.push({ mesh: m, x, z, y: h, yaw: r2() * TAU, home: { x, z }, tx: x, tz: z, t: r2() * 5, speed: 0, phase: 0, flee: 0 });
    }
  }
  const flocks = [];
  for (const [x, z, h, n] of [[-60, 40, 28, 7], [200, -120, 62, 6], [-200, -60, 40, 7], [100, 260, 26, 6], [330, -60, 30, 5], [-120, 300, 24, 6]]) {
    const birds = [];
    for (let k = 0; k < n; k++) {
      const palette = [[0xd8322c, 0x2a6fd6, 0xf2c230], [0x2fb34a, 0xf2c230, 0x2a6fd6], [0x2a6fd6, 0xf2c230, 0xd8322c]][k % 3];
      const b = makeBird(...palette);
      b.scale.setScalar(1.6);
      scene.add(b);
      birds.push({ mesh: b, r: 10 + rng() * 14, a: rng() * TAU, w: (0.25 + rng() * 0.25) * (rng() < 0.5 ? 1 : -1), dy: rng() * 6, ph: rng() * 10 });
    }
    flocks.push({ x, z, h: heightAt(x, z) + h * 0.5 + 18, birds });
  }
  const freed = [];   // birds flying out of opened cages
  function releaseBirds(cage) {
    for (const b of cage.g.userData.birds) {
      const wp = new THREE.Vector3();
      b.getWorldPosition(wp);
      cage.g.remove(b);
      b.position.copy(wp);
      b.scale.setScalar(1.5);
      scene.add(b);
      freed.push({ mesh: b, vx: (rng() - 0.5) * 6, vy: 5 + rng() * 3, vz: (rng() - 0.5) * 6, t: 0, ph: rng() * 10 });
    }
    fx.emit(cage.x, cage.y + 1.2, cage.z, 18, { color: 0xffe9a0, speed: 3, up: 3, life: 1, grav: 2, spread: 1 });
  }

  /* ================= the alert level ================= */
  const alert = { level: 0, unseen: 0, safe: false };
  function raise(level) {
    if (level > alert.level) { alert.level = Math.min(3, level); game.onAlert(alert.level); }
    alert.unseen = 0;
  }
  function seen() { alert.unseen = 0; if (alert.level === 0) raise(1); }
  function clearAlert() { alert.level = 0; alert.unseen = 0; for (const v of poJeeps) if (v.ai === 'chase') v.ai = 'return'; for (const p of foot) if (p.ai === 'chase') p.ai = 'return'; }

  /* ================= poacher jeep driving ================= */
  const road = W.T.road, RN = road.length;
  function nearestRoadIndex(x, z) { const r = W.roadInfo(x, z); return { i: r.i, d: r.d }; }
  function steerTo(v, tx, tz) {
    const want = Math.atan2(tx - v.x, tz - v.z);
    return { diff: angDiff(v.yaw, want), d: Math.hypot(tx - v.x, tz - v.z) };
  }
  const probeBad = (x, z, y) => {
    const g = groundAt(x, z, y + 0.3, 0.6);
    return WATER - g > 0.9 || (g < y + 0.3 && terrainNormal(x, z).y < 0.64 && Math.abs(g - heightAt(x, z)) < 0.01) || W.blocked(x, z, 1.1, y + 0.25);
  };
  function aiDrive(v, dt, tx, tz, { far = true, stopAt = 0 } = {}) {
    // follow the road when the target is far away and the road is close
    let gx = tx, gz = tz;
    if (far) {
      const me = nearestRoadIndex(v.x, v.z), tg = nearestRoadIndex(tx, tz);
      const direct = Math.hypot(tx - v.x, tz - v.z);
      if (direct > 70 && me.d < 26 && me.i >= 0 && tg.i >= 0) {
        let di = (tg.i - me.i + RN) % RN;
        const dir = di <= RN / 2 ? 1 : -1;
        di = Math.min(di, RN - di);
        const wp = road[(me.i + dir * Math.min(7, di) + RN) % RN];
        gx = wp.x; gz = wp.z;
      } else if (direct > 70 && me.d >= 26 && me.i >= 0) { const wp = road[me.i]; gx = wp.x; gz = wp.z; }
    }
    let { diff, d } = steerTo(v, gx, gz);
    let steer = clamp(-diff * 2.2, -1, 1), throttle = 1;
    // look ahead for trees, steep ground and water
    const y = v.y, look = 5 + Math.abs(v.speed) * 0.45;
    const probe = a => { const yaw = v.yaw + a; return probeBad(v.x + Math.sin(yaw) * look, v.z + Math.cos(yaw) * look, y); };
    if (probe(0) || probe(0.18) || probe(-0.18)) {
      const L = probe(0.55) + probe(0.9), Rr = probe(-0.55) + probe(-0.9);
      steer = L <= Rr ? -1 : 1;   // a positive yaw offset is to the left, so steer left there
      if (L > 0 && Rr > 0) throttle = 0.45;
    }
    if (Math.abs(diff) > 2.0 && d < 30) throttle = 0.55;
    if (stopAt && d < stopAt) throttle = v.speed > 1 ? -1 : 0;
    // unstick: back up if not getting anywhere
    if (v.reverseT > 0) { v.reverseT -= dt; throttle = -1; steer = -v.revSteer; }
    else if (Math.abs(v.speed) < 1.2 && throttle > 0) { v.stuck += dt; if (v.stuck > 1.4) { v.reverseT = 1.3; v.revSteer = steer || 1; v.stuck = 0; } }
    else v.stuck = Math.max(0, v.stuck - dt);
    return v.drive(dt, throttle, steer, false);
  }

  function updatePoachers(dt) {
    const pv = player.vehicle, target = pv || player;
    const inBase = Math.hypot(player.x - W.SITES.base.x, player.z - W.SITES.base.z) < W.SITES.base.r + 4;
    alert.safe = inBase;
    // who can see the explorer?
    let spotted = false;
    for (const v of poJeeps) {
      if (v.ai === 'disabled') continue;
      const d = dist2(v, target);
      if (d < (v.ai === 'chase' ? 70 : 34) && los(v, 2, player, 1.6)) spotted = true;
    }
    for (const p of foot) {
      if (p.dizzy > 0) continue;
      const d = dist2(p, player);
      if (d < 24 && los(p, 1.6, player, 1.4)) spotted = true;
    }
    for (const k of ['campN', 'campE']) { const s = W.SITES[k]; if (Math.hypot(player.x - s.x, player.z - s.z) < s.r - 4 && alert.level < 2) raise(2); }
    if (spotted && !inBase) seen();
    if (alert.level > 0) {
      alert.unseen += dt * (inBase ? 3 : 1);
      const limit = [0, 7, 9, 12][alert.level];
      if (alert.unseen > limit) { alert.level--; alert.unseen = 0; game.onAlert(alert.level, true); if (!alert.level) clearAlert(); }
    }
    // assign chasers
    const want = inBase ? 0 : ALERT_CHASERS[alert.level];
    const chasing = poJeeps.filter(v => v.ai === 'chase');
    const forced = poJeeps.filter(v => v.pinned && v.ai !== 'disabled');
    for (const v of forced) if (v.ai !== 'chase' && !inBase) v.ai = 'chase';
    if (chasing.length < want) {
      const free = poJeeps.filter(v => (v.ai === 'parked' || v.ai === 'return')).sort((a, b) => dist2(a, target) - dist2(b, target));
      for (const v of free.slice(0, want - chasing.length)) v.ai = 'chase';
    } else if (chasing.length > want) {
      chasing.filter(v => !v.pinned || inBase).sort((a, b) => dist2(b, target) - dist2(a, target)).slice(0, chasing.length - want).forEach(v => { v.ai = 'return'; });
    }
    for (const v of poJeeps) {
      if (v.ai === 'disabled') {
        v.drive(dt, 0, 0, true);
        const wreck = v.disabledT > 1e8;
        v.stars.visible = !wreck;
        v.stars.rotation.y += dt * 4;
        if (!wreck && (v.smokeT -= dt) <= 0) { v.smokeT = 0.12; const p = v.toWorld(0, 1.4); fx.emit(p.x, v.y + 1.3, p.z, 1, { color: 0x555555, speed: 0.4, up: 1.6, life: 1.8, grav: -0.3 }); }
        if (!v.pinned && (v.disabledT -= dt) <= 0) {
          v.stars.visible = false;
          if (v.flooded) { v.reset(); v.ai = 'parked'; } else v.ai = 'return';
        }
        continue;
      }
      v.stars.visible = false;
      if (v.ai === 'chase') {
        const tv = pv ? pv.vel : { x: player.vx, z: player.vz }, d = dist2(v, target);
        const lead = clamp(d / 30, 0, 1) * 0.8;
        const ev = aiDrive(v, dt, target.x + tv.x * lead, target.z + tv.z * lead, { far: true });
        if (ev?.crash > 9) game.sfx('crash', ev.crash * 0.5);
        if (v.flooded) { if (v.pinned) disablePoacherJeep(v, true); else { v.ai = 'disabled'; v.disabledT = 8; } }
      } else if (v.ai === 'return') {
        const d = dist2(v, v.spawn);
        if (d < 7) { v.ai = 'parked'; }
        else aiDrive(v, dt, v.spawn.x, v.spawn.z, { far: true, stopAt: 6 });
        if (v.flooded) { v.reset(); v.ai = 'parked'; }
      } else {
        v.drive(dt, 0, 0, true);
        if (dist2(v, v.spawn) > 60 && dist2(v, player) > 120) { v.reset(); }
      }
    }
    // poachers on foot
    for (const p of foot) {
      p.tackleCD = Math.max(0, p.tackleCD - dt);
      if (p.dizzy > 0) {
        p.dizzy -= dt;
        p.stars.visible = true;
        p.vx *= 1 - dt * 3; p.vz *= 1 - dt * 3;
        p.step(dt);
        p.mode = p.vy !== 0 ? 'jump' : 'down';
        p.sync();
        if (p.mode === 'down') { p.mesh.userData.rig.hips.rotation.x = -1.35; p.mesh.userData.rig.hips.position.y = 0.35; }
        if (p.dizzy <= 0) { p.stars.visible = false; p.ai = 'return'; }
        continue;
      }
      const home = W.SITES[p.camp], dHome = Math.hypot(p.x - home.x, p.z - home.z), dp = dist2(p, player);
      if (p.ai !== 'chase' && alert.level > 0 && dp < 34 && !pv && !inBase) p.ai = 'chase';
      let speed = 0;
      if (p.ai === 'chase') {
        if (pv || inBase || dHome > 80 || alert.level === 0) p.ai = 'return';
        else if (p.tackleCD > 1.2) { speed = 0; }
        else {
          p.walk(dt, player.x, player.z, 5.7);
          speed = 5.7;
          if (dp < 1.35 && Math.abs(p.y - player.y) < 1.3 && p.tackleCD <= 0 && player.invuln <= 0) { p.tackleCD = 2.8; hurtPlayer(14, p.x, p.z, 7, 'tackle'); game.sfx('tackle'); p.mode = 'tackle'; }
        }
      } else if (p.ai === 'return') {
        if (p.walk(dt, p.home.x, p.home.z, 3.4) < 1) p.ai = 'patrol';
        speed = 3.4;
      } else {
        p.t -= dt;
        if (p.t <= 0) { p.t = 3 + rng() * 5; const a = rng() * TAU, r = rng() * 16; p.tx = home.x + Math.cos(a) * r; p.tz = home.z + Math.sin(a) * r; }
        if (p.walk(dt, p.tx, p.tz, 1.8) < 0.5) { p.vx = p.vz = 0; }
        speed = 1.8;
      }
      if (speed === 0) { p.vx *= 0.8; p.vz *= 0.8; }
      const sp = p.step(dt);
      p.mode = p.tackleCD > 1.8 ? 'tackle' : sp > 4.5 ? 'run' : sp > 0.4 ? 'walk' : 'idle';
      if (p.ai === 'chase' && pv && dp < 18) p.mode = 'wave';
      p.sync();
    }
  }

  /* ================= contact between vehicles and everyone else ================= */
  function contacts(dt) {
    // vehicle against vehicle
    for (let i = 0; i < landVehicles.length; i++) for (let j = i + 1; j < landVehicles.length; j++) {
      const a = landVehicles[i], b = landVehicles[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d > 3.4 || d < 1e-4 || Math.abs(a.y - b.y) > 2.5) continue;
      const nx = dx / d, nz = dz / d, push = (3.4 - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const va = a.vel, vb = b.vel, vn = (va.x - vb.x) * nx + (va.z - vb.z) * nz;
      if (vn <= 0) continue;
      const j2 = vn * 0.65;
      const nax = va.x - nx * j2, naz = va.z - nz * j2, nbx = vb.x + nx * j2, nbz = vb.z + nz * j2;
      a.speed = nax * a.fx + naz * a.fz; b.speed = nbx * b.fx + nbz * b.fz;
      const mine = a.driver === 'player' ? a : b.driver === 'player' ? b : null, other = mine === a ? b : a;
      if (vn > 3) game.sfx('crash', vn);
      if (mine && other.poacher && other.ai !== 'disabled') {
        if (vn > 7.5) disablePoacherJeep(other);
        else if (vn > 3) hurtPlayer(Math.round(vn * 1.6), other.x, other.z, 0, 'ram');
      } else if (mine && other.poacher && vn > 3) { /* already out of action */ }
    }
    // vehicles against people and animals
    for (const v of vehicles) {
      const sp = Math.abs(v.speed);
      if (sp < 3.5) continue;
      const near = (o, r = 2.3) => Math.abs(o.y - v.y) < 2.5 && Math.hypot(o.x - v.x, o.z - v.z) < r;
      if (v.driver !== 'player' && !player.vehicle && near(player) && v.kind === 'jeep') {
        hurtPlayer(v.poacher ? Math.round(8 + sp * 0.6) : 8, v.x, v.z, 9, 'ram');
        game.sfx('tackle');
      }
      if (v.driver === 'player') {
        for (const p of foot) if (p.dizzy <= 0 && near(p)) { p.dizzy = 12; p.knock(v.x, v.z, 8); game.sfx('bonk'); game.onDizzy(p); }
        for (const p of villagers) if (near(p, 2.6) && p.dodge <= 0) { p.dodge = 1.2; p.knock(v.x, v.z, 6); game.sfx('hey'); game.onVillagerScare(); }
        for (const a of animals) if (near(a, 2.6)) { a.flee = 4; a.yaw = Math.atan2(a.x - v.x, a.z - v.z); a.x += Math.sin(a.yaw) * 1.5; a.z += Math.cos(a.yaw) * 1.5; }
      }
    }
  }
  function disablePoacherJeep(v, flooded = false) {
    v.ai = 'disabled';
    v.disabledT = 45;
    v.speed *= 0.3;
    v.rammed++;
    if (!flooded) {
      game.sfx('bonk');
      fx.emit(v.x, v.y + 1.5, v.z, 14, { color: 0xffe14a, speed: 3, up: 3, life: 0.8, grav: 5, spread: 1.5 });
      raise(Math.min(3, alert.level + 1));
    }
    game.onPoacherJeepDisabled(v, flooded);
  }

  /* ================= villagers and animals ================= */
  const followers = [];
  function addFollower(look, x, z) {
    const p = new Person(look, x, z);
    Object.assign(p, { following: false, lost: 0 });
    followers.push(p);
    p.sync();
    return p;
  }
  function removeFollower(p) {
    const i = followers.indexOf(p);
    if (i >= 0) followers.splice(i, 1);
    scene.remove(p.mesh);
  }
  function updateFollowers(dt) {
    for (const p of followers) {
      const d = dist2(p, player);
      if (p.following && !player.vehicle) {
        // keep up: walk when a little behind, hurry when far, and catch up if left a long way back
        if (d > 28 || Math.abs(p.y - player.y) > 9) {
          const a = player.yaw + Math.PI;
          p.x = player.x + Math.sin(a) * 2; p.z = player.z + Math.cos(a) * 2; p.y = groundAt(p.x, p.z, player.y + 1); p.vx = p.vz = 0;
        } else if (d > 2.6) p.walk(dt, player.x, player.z, d > 7 ? 7.5 : 4.4);
        else { p.vx *= 0.8; p.vz *= 0.8; }
      } else { p.vx *= 0.8; p.vz *= 0.8; if (d < 8) p.yaw = lerpAngle(p.yaw, Math.atan2(player.x - p.x, player.z - p.z), dt * 4); }
      const sp = p.step(dt, { swimOK: true });
      p.mode = !p.following && d < 10 ? 'wave' : sp > 5 ? 'run' : sp > 0.3 ? 'walk' : 'idle';
      p.sync();
    }
  }

  function updateLife(dt, t) {
    updateFollowers(dt);
    for (const p of villagers) {
      p.dodge = Math.max(0, p.dodge - dt);
      const dp = dist2(p, player);
      p.t -= dt;
      if (p.t <= 0) { p.t = 4 + rng() * 6; const a = rng() * TAU, r = rng() * p.roam; p.tx = p.home.x + Math.cos(a) * r; p.tz = p.home.z + Math.sin(a) * r; }
      if (dp < 7 && !player.vehicle) { p.vx *= 0.8; p.vz *= 0.8; p.yaw = lerpAngle(p.yaw, Math.atan2(player.x - p.x, player.z - p.z), dt * 5); }
      else if (p.dodge <= 0) p.walk(dt, p.tx, p.tz, 1.3);
      const sp = p.step(dt);
      p.mode = dp < 7 && !player.vehicle ? 'wave' : sp > 0.3 ? 'walk' : 'idle';
      p.sync();
    }
    for (const a of animals) {
      const dp = dist2(a, player);
      if (dp < 11 && a.flee <= 0) { a.flee = 3; }
      let speed = 0;
      if (a.flee > 0) {
        a.flee -= dt;
        const want = Math.atan2(a.x - player.x, a.z - player.z);
        a.yaw = lerpAngle(a.yaw, want, dt * 6);
        speed = 6.5;
      } else {
        a.t -= dt;
        if (a.t <= 0) { a.t = 4 + rng() * 8; const ang = rng() * TAU, r = rng() * 25; a.tx = a.home.x + Math.cos(ang) * r; a.tz = a.home.z + Math.sin(ang) * r; }
        const d = Math.hypot(a.tx - a.x, a.tz - a.z);
        if (d > 1) { a.yaw = lerpAngle(a.yaw, Math.atan2(a.tx - a.x, a.tz - a.z), dt * 3); speed = 1.4; }
      }
      if (speed) {
        const nx = a.x + Math.sin(a.yaw) * speed * dt, nz = a.z + Math.cos(a.yaw) * speed * dt;
        if (depthAt(nx, nz) < 0.4 && terrainNormal(nx, nz).y > 0.7 && !W.blocked(nx, nz, 0.7, heightAt(nx, nz) + 0.1)) { a.x = nx; a.z = nz; }
        else { a.yaw += 1.2; a.tx = a.home.x; a.tz = a.home.z; }
      }
      if (dp > 260) continue;
      a.y = groundAt(a.x, a.z, a.y + 0.5);
      a.phase += dt * speed * 3;
      a.mesh.position.set(a.x, a.y, a.z);
      a.mesh.rotation.y = a.yaw;
      a.mesh.userData.legs.forEach((l, i) => { l.rotation.x = Math.sin(a.phase + (i === 0 || i === 3 ? 0 : Math.PI)) * (speed > 3 ? 0.7 : 0.35) * (speed ? 1 : 0); });
    }
    for (const f of flocks) {
      for (const b of f.birds) {
        b.a += b.w * dt;
        const x = f.x + Math.cos(b.a) * b.r, z = f.z + Math.sin(b.a) * b.r, y = f.h + b.dy + Math.sin(t * 0.7 + b.ph) * 1.5;
        b.mesh.position.set(x, y, z);
        b.mesh.rotation.y = Math.atan2(-Math.sin(b.a) * b.w, Math.cos(b.a) * b.w);
        const flap = Math.sin(t * 10 + b.ph) * 0.7;
        b.mesh.userData.wings[0].rotation.z = flap; b.mesh.userData.wings[1].rotation.z = -flap;
      }
    }
    for (let i = freed.length - 1; i >= 0; i--) {
      const b = freed[i];
      b.t += dt;
      b.mesh.position.x += b.vx * dt; b.mesh.position.y += b.vy * dt; b.mesh.position.z += b.vz * dt;
      b.mesh.rotation.y = Math.atan2(b.vx, b.vz);
      const flap = Math.sin(t * 14 + b.ph) * 0.8;
      b.mesh.userData.wings[0].rotation.z = flap; b.mesh.userData.wings[1].rotation.z = -flap;
      if (b.t > 12) { scene.remove(b.mesh); freed.splice(i, 1); }
    }
  }

  /* ================= vehicles left lying around go home ================= */
  let tidyT = 0;
  function tidy(dt) {
    if ((tidyT -= dt) > 0) return;
    tidyT = 2;
    for (const v of [...jeeps, ...boats]) {
      if (v.driver || v.reserved) continue;
      const away = dist2(v, v.spawn) > 30 || v.flooded;
      // a boat may be someone's only way home, so it only goes back when you are far from it and from its pier
      const far = v.kind === 'boat' ? 380 : 150;
      if (away && dist2(player, v) > far && dist2(player, v.spawn) > 90) v.reset();
    }
  }

  return {
    fx, player, jeeps, boats, poJeeps, foot, villagers, animals, vehicles, alert,
    raise, clearAlert, releaseBirds, enterVehicle, exitVehicle, nearestVehicle, hurtPlayer, disablePoacherJeep,
    addFollower, removeFollower, followers, isleAt,
    update(dt, input, camYaw, t) {
      updatePlayer(dt, input, camYaw);
      for (const v of [...jeeps, ...boats]) if (!v.driver) { if (v.kind === 'jeep') { if (Math.abs(v.speed) > 0.05 || v.air) v.drive(dt, 0, 0, true); } else v.drive(dt, 0, 0, true); }
      updatePoachers(dt);
      contacts(dt);
      updateLife(dt, t);
      tidy(dt);
      fx.update(dt);
    },
    respawnPlayer(at) {
      if (player.vehicle) exitVehicle();
      player.climb = null;
      player.x = at.x; player.z = at.z; player.y = groundAt(at.x, at.z, heightAt(at.x, at.z) + 0.5); player.vx = player.vz = player.vy = 0;
      player.health = 100; player.downT = 0; player.invuln = 2; player.swimming = false;
      for (const p of foot) { p.x = p.home.x; p.z = p.home.z; p.y = heightAt(p.x, p.z); p.ai = 'patrol'; p.dizzy = 0; p.stars.visible = false; }
      for (const v of poJeeps) { if (!v.pinned) { v.reset(); v.ai = 'parked'; } }
      clearAlert();
    },
    resetPoachers() { for (const v of poJeeps) { v.pinned = false; v.reset(); v.ai = 'parked'; v.rammed = 0; v.stars.visible = false; } },
  };
}
