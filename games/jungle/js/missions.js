// The five story missions, two side missions on each outer island, the golden idols and everything the player can use with E.
import * as THREE from '../lib/three.min.js';
import { makeMarker, makeRing, makeIdol, makeBird, makeBoat, makePerson, posePerson, piece, bakedMesh } from './models.js';
import { WATER } from './terrain.js';
import { clamp, lerp } from './noise.js';

const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const TAU = Math.PI * 2;

export const MISSIONS = [
  { id: 'supply', name: 'Supply Run', reward: 200, where: 'Ranger Base', blurb: 'The village clinic is out of medicine. Drive the crate to Riverside Village before time runs out.' },
  { id: 'river', name: 'River Patrol', reward: 250, where: 'Riverside Village dock', blurb: 'Take the patrol boat up the river to Blue Lake. Pass through every ring to check the banks.' },
  { id: 'birds', name: 'Free the Birds', reward: 300, where: 'near North Camp', blurb: 'Poachers have caged rare parrots at North Camp. Open all three cages, then lose anyone who follows you.' },
  { id: 'relic', name: 'The Jade Mask', reward: 400, where: 'Old Temple', blurb: 'Poachers want to sell the temple’s jade mask. Get it first and bring it safely to the Ranger Base.' },
  { id: 'camp', name: 'Shut Down East Camp', reward: 500, where: 'near East Camp', blurb: 'Stop the poachers for good: ram three of their jeeps, then take their logbook back to the Ranger Base.' },
];
// side missions on the outer islands: the first on each starts at its island's dock, any time
export const ISLE_MISSIONS = [
  { id: 'samples', isle: 'ember', name: 'Volcano Samples', reward: 350, where: 'Ember Isle dock', blurb: 'Volcano Watch needs three glowing crystals from the crater rim. Keep away from the lava and the steam vents.' },
  { id: 'salvage', isle: 'coral', name: 'Shipwreck Salvage', reward: 350, where: 'Coral Atoll dock', blurb: 'A storm scattered cargo from the old wreck. Take a boat, pick up all five floating crates and bring them to the dock.' },
  { id: 'climber', isle: 'frost', name: 'The Lost Climber', reward: 400, where: 'Frost Peak dock', blurb: 'A climber is stuck near the summit. Find them and lead them down to the Mountain Hut.' },
  { id: 'spores', isle: 'glow', name: 'Glow Spores', reward: 400, where: 'Glowcap Hollow dock', blurb: 'Collect six glowing spores floating over the giant mushrooms. Jump on a small spotted mushroom by the green beam, then bounce up from cap to cap to reach them.' },
  // the second mission on each island opens once its first is done, and starts somewhere else on the island
  { id: 'eruption', isle: 'ember', after: 'samples', at: 'start2', name: 'Eruption!', reward: 450, where: 'Volcano Watch', blurb: 'The volcano is waking up! Grab the two seismic sensors on the slopes, run for a boat through the falling lava rocks, and sail clear.' },
  { id: 'regatta', isle: 'coral', after: 'salvage', at: 'start2', boat: true, name: 'Atoll Regatta', reward: 450, where: 'the yellow beam off Coral Atoll dock, by boat', blurb: 'Race the lighthouse keeper once round the atoll. Steer through every ring and cross the finish first.' },
  { id: 'coldsnap', isle: 'frost', after: 'climber', at: 'start2', name: 'Cold Snap', reward: 450, where: 'Mountain Hut', blurb: 'A blizzard is coming. Gather five bundles of firewood for the hut, and warm up at the campfires before the cold gets you.' },
  { id: 'wisp', isle: 'glow', after: 'spores', at: 'start2', name: 'Catch the Wisp', reward: 450, where: 'Spore Keeper’s House', blurb: 'A glowing wisp has stolen the light from the keeper’s lamps. Chase it through the hollow and catch it three times.' },
];
export const ALL_MISSIONS = [...MISSIONS, ...ISLE_MISSIONS];
const CLIMBER_LOOK = { shirt: 0xff7a1a, pants: 0x2a3a5a, hat: 'cap', hatColor: 0x2a6fd6, pack: 0xd8322c, scarf: 0xf2c230, skin: 0xd9a77a, boots: 0x3b2a1e };

export function createMissions(scene, W, A, game) {
  const P = A.player;
  const save = game.save;
  const nextIndex = () => MISSIONS.findIndex(m => !save.done.includes(m.id));
  const startPoints = { supply: W.markers.supply, river: W.markers.dock, birds: W.markers.cages, relic: W.markers.temple, camp: W.markers.camp };
  const isleOf = k => W.isles.find(s => s.key === k);
  const isleMarkers = {};
  for (const def of ISLE_MISSIONS) startPoints[def.id] = isleOf(def.isle)[def.at || 'start'];
  // an island's second mission opens once its first is done
  const open = def => !def.after || save.done.includes(def.after);

  /* ---------- markers in the world ---------- */
  const startMarker = makeMarker(0xffd23f);
  scene.add(startMarker);
  const goalMarker = makeMarker(0x4fe08a);
  goalMarker.visible = false;
  scene.add(goalMarker);
  for (const def of ISLE_MISSIONS) { const m = makeMarker(0xffd23f); m.visible = false; scene.add(m); isleMarkers[def.id] = m; }
  function place(m, p, y) {
    m.position.set(p.x, y ?? (p.water ? WATER - 0.4 : W.groundAt(p.x, p.z, (p.y ?? W.heightAt(p.x, p.z)) + 1)), p.z);
  }

  /* ---------- golden idols ---------- */
  const idols = W.idolSpots.map(s => {
    const m = makeIdol();
    const y = s.y ?? W.groundAt(s.x, s.z, W.heightAt(s.x, s.z) + 1);
    m.position.set(s.x, y + 0.35, s.z);
    m.scale.setScalar(1.25);
    scene.add(m);
    const taken = save.idols.includes(s.id);
    m.visible = !taken;
    return { ...s, y, mesh: m, taken };
  });

  /* ---------- mission props ---------- */
  const crate = bakedMesh([piece(new THREE.BoxGeometry(1.1, 0.8, 0.9), 0xf2f0e6, 0, 0.4, 0), piece(new THREE.BoxGeometry(0.7, 0.22, 0.92), 0xd8322c, 0, 0.45, 0), piece(new THREE.BoxGeometry(0.22, 0.7, 0.92), 0xd8322c, 0, 0.45, 0)]);
  const rings = [];
  const relic = W.props.relic, logbook = W.props.logbook;
  const carried = new THREE.Group();
  carried.position.set(0, 1.05, -0.38);
  P.mesh.add(carried);

  let active = null, armed = true, hintT = 0;   // after a mission ends, step out of the beam before another can start
  const ui = { title: '', text: '', timer: null, targets: [], count: null };

  /* ---------- things to pick up on the island missions ---------- */
  const items = [];
  function item(mesh, x, y, z, r, dy) {
    mesh.position.set(x, y, z);
    scene.add(mesh);
    const it = { x, y, z, mesh, r, dy, taken: false };
    items.push(it);
    return it;
  }
  const crystalMesh = () => {
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xff9a3a });
    for (const [x, z, h, rz] of [[0, 0, 1.5, 0], [0.32, 0.1, 1, 0.4], [-0.28, -0.12, 0.9, -0.45]]) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), m); c.scale.set(1, h * 1.6, 1); c.position.set(x, h * 0.42, z); c.rotation.z = rz; g.add(c); }
    return g;
  };
  const cargoMesh = () => {
    const g = bakedMesh([piece(new THREE.BoxGeometry(1.4, 1.0, 1.4), 0x9a7446, 0, 0, 0), piece(new THREE.BoxGeometry(1.45, 0.14, 1.45), 0x6a4a2a, 0, 0.3, 0), piece(new THREE.BoxGeometry(1.45, 0.14, 1.45), 0x6a4a2a, 0, -0.3, 0), piece(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 8), 0xff6a2a, 0, 0.75, 0)]);
    return g;
  };
  const sporeMesh = () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), new THREE.MeshBasicMaterial({ color: 0xd8fff4 })));
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), new THREE.MeshBasicMaterial({ color: 0x46e8ff, transparent: true, opacity: 0.3, depthWrite: false })));
    return g;
  };

  const soft = (() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  })();
  const sensorMesh = () => {
    const g = new THREE.Group();
    g.add(bakedMesh([
      piece(new THREE.CylinderGeometry(0.04, 0.05, 1.3, 5), 0x9a9a9a, 0.3, 0.6, 0, 0, 0, -0.25), piece(new THREE.CylinderGeometry(0.04, 0.05, 1.3, 5), 0x9a9a9a, -0.15, 0.6, 0.26, 0.22, 0, 0.12),
      piece(new THREE.CylinderGeometry(0.04, 0.05, 1.3, 5), 0x9a9a9a, -0.15, 0.6, -0.26, -0.22, 0, 0.12), piece(new THREE.BoxGeometry(0.6, 0.38, 0.45), 0xf2c230, 0, 1.3, 0),
      piece(new THREE.BoxGeometry(0.62, 0.08, 0.47), 0x2b2b2b, 0, 1.15, 0), piece(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 4), 0x2b2b2b, 0.2, 1.8, 0),
    ]));
    const led = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshBasicMaterial({ color: 0xff3a2a }));
    led.position.set(0.2, 2.18, 0);
    g.add(led);
    return g;
  };
  const woodMesh = () => bakedMesh([
    piece(new THREE.CylinderGeometry(0.16, 0.16, 1.2, 6), 0x7a5232, -0.17, 0.17, 0, 0, 0, Math.PI / 2), piece(new THREE.CylinderGeometry(0.16, 0.16, 1.2, 6), 0x6a4a2a, 0.17, 0.17, 0, 0, 0, Math.PI / 2),
    piece(new THREE.CylinderGeometry(0.16, 0.16, 1.2, 6), 0x845a38, 0, 0.45, 0, 0, 0, Math.PI / 2), piece(new THREE.TorusGeometry(0.34, 0.04, 4, 10), 0xd8322c, 0.35, 0.28, 0, 0, Math.PI / 2, 0),
    piece(new THREE.TorusGeometry(0.34, 0.04, 4, 10), 0xd8322c, -0.35, 0.28, 0, 0, Math.PI / 2, 0),
  ]);
  const bombGeo = new THREE.DodecahedronGeometry(0.55, 0), bombMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a });
  const warnGeo = new THREE.RingGeometry(2.4, 3.1, 24).rotateX(-Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.42, 1.3, 7), flameMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a }), flameMat2 = new THREE.MeshBasicMaterial({ color: 0xffe07a });
  // shared weather: fog and a white dome close in for the blizzard, and ash for the eruption
  const fog0 = { color: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far };
  const weather = { k: 0, want: 0, color: new THREE.Color(0xe8eef2), near: 6, far: 80, snow: true };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 16, 8), new THREE.MeshBasicMaterial({ color: 0xe8eef2, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  dome.renderOrder = -1;
  dome.visible = false;
  scene.add(dome);
  const SN = 1500, snowPos = new Float32Array(SN * 3), snowOff = new Float32Array(SN * 3);
  for (let k = 0; k < SN; k++) { snowOff[k * 3] = (Math.random() - 0.5) * 60; snowOff[k * 3 + 1] = Math.random() * 30 - 6; snowOff[k * 3 + 2] = (Math.random() - 0.5) * 60; }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ size: 0.42, map: soft, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  snow.frustumCulled = false;
  snow.visible = false;
  scene.add(snow);
  function setWeather(on, look) {
    weather.want = on ? 1 : 0;
    if (on) Object.assign(weather, look);
  }
  function updateWeather(dt) {
    weather.k += clamp(weather.want - weather.k, -dt / 3, dt / 3);
    const k = weather.k;
    if (k <= 0 && !dome.visible) return;
    scene.fog.color.copy(fog0.color).lerp(weather.color, k);
    scene.fog.near = lerp(fog0.near, weather.near, k);
    scene.fog.far = lerp(fog0.far, weather.far, k);
    dome.visible = k > 0;
    dome.material.color.copy(weather.color);
    dome.material.opacity = k * 0.88;
    dome.position.set(P.x, P.y, P.z);
    snow.visible = k > 0 && weather.snow;
    if (snow.visible) {
      snow.material.opacity = k * 0.9;
      for (let i = 0; i < SN; i++) {
        let x = snowOff[i * 3] + dt * 6, y = snowOff[i * 3 + 1] - dt * 5.5, z = snowOff[i * 3 + 2] + dt * 2;
        if (y < -6) { y += 30; x = (Math.random() - 0.5) * 60; z = (Math.random() - 0.5) * 60; }
        if (x > 30) x -= 60;
        if (z > 30) z -= 60;
        snowOff[i * 3] = x; snowOff[i * 3 + 1] = y; snowOff[i * 3 + 2] = z;
        snowPos[i * 3] = P.x + x; snowPos[i * 3 + 1] = P.y + y; snowPos[i * 3 + 2] = P.z + z;
      }
      snowGeo.attributes.position.needsUpdate = true;
    }
  }

  function begin(def) {
    const i = MISSIONS.indexOf(def);
    active = { def, i, stage: 0, t: 0, timer: null, data: {} };
    game.missionStart(def);
    startMarker.visible = false;
    for (const k in isleMarkers) isleMarkers[k].visible = false;
    const D = active.data;
    if (def.isle) D.isle = isleOf(def.isle);
    if (def.id === 'samples') { D.got = 0; D.items = D.isle.samples.map(p => item(crystalMesh(), p.x, p.y - 0.1, p.z, 1.9, 2.4)); active.timer = 240; }
    if (def.id === 'salvage') { D.got = 0; D.items = D.isle.crateSpots.map(p => item(cargoMesh(), p.x, WATER + 0.2, p.z, 4.6, 4)); active.timer = 200; }
    if (def.id === 'spores') { D.got = 0; D.items = D.isle.sporeSpots.map(p => Object.assign(item(sporeMesh(), p.x, p.y, p.z, 1.9, 1.9), { pad: p.pad })); active.timer = 180; }
    if (def.id === 'climber') { const c = D.isle.climberSpot; D.npc = A.addFollower(CLIMBER_LOOK, c.x, c.z); }
    D.extra = [];
    if (def.id === 'eruption') {
      D.got = 0; D.items = D.isle.sensors.map(p => item(sensorMesh(), p.x, p.y, p.z, 2.0, 2.6));
      D.bombs = []; D.bombT = 2.5; D.pv = { x: 0, z: 0 }; D.last = { x: P.x, z: P.z };
      active.timer = 110;
      setWeather(true, { color: new THREE.Color(0xb9a89a), near: 30, far: 240, snow: false });
      game.sfx('boom');
    }
    if (def.id === 'regatta') {
      const s = D.isle, N = s.course.length;
      D.boat = P.vehicle; D.boat.reserved = true;
      s.course.forEach((p, k) => {
        const a = s.course[(k + N - 1) % N], b = s.course[(k + 1) % N];
        const r = makeRing(k === N - 1 ? 0x4fe08a : 0x46c8ff);
        r.position.set(p.x, WATER + 2.6, p.z);
        r.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        scene.add(r);
        rings.push(r);
      });
      D.next = 0; D.count = 3.99; D.go = false; D.lastBeep = 4;
      // the keeper's boat follows a smooth line through the rings
      const side = { x: Math.cos(Math.atan2(s.start2.z - s.z, s.start2.x - s.x) + Math.PI / 2), z: Math.sin(Math.atan2(s.start2.z - s.z, s.start2.x - s.x) + Math.PI / 2) };
      const from = { x: s.start2.x - side.x * 6, z: s.start2.z - side.z * 6 };
      const curve = new THREE.CatmullRomCurve3([from, ...s.course].map(p => new THREE.Vector3(p.x, 0, p.z)));
      const pts = curve.getSpacedPoints(600), cum = [0];
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1]));
      const ringS = s.course.map(p => { let bi = 0, bd = 1e9; pts.forEach((q, k) => { const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < bd) { bd = d; bi = k; } }); return cum[bi]; });
      const mesh = makeBoat({ hull: 0x2a6fd6, stripe: 0xf6f2ea });
      const pilot = makePerson(s.keeperLook);
      pilot.position.copy(mesh.userData.seat);
      posePerson(pilot, 'sit', 0);
      mesh.add(pilot);
      mesh.rotation.order = 'YXZ';
      scene.add(mesh);
      D.extra.push(mesh);
      D.rival = { mesh, curve, len: cum[cum.length - 1], ringS, s: 0, v: 0, x: from.x, z: from.z, yaw: 0, done: 0 };
      placeRival(D.rival, 0);
    }
    if (def.id === 'coldsnap') {
      D.got = 0; D.items = D.isle.wood.map(p => item(woodMesh(), p.x, p.y + 0.12, p.z, 2.0, 2.6));
      D.warm = 100; D.windT = 2;
      D.flames = D.isle.fires.map(f => {
        const g = new THREE.Group(), a = new THREE.Mesh(flameGeo, flameMat), b = new THREE.Mesh(flameGeo, flameMat2);
        a.position.y = 0.75; b.position.y = 0.6; b.scale.setScalar(0.6);
        g.add(a, b);
        g.position.set(f.x, f.y, f.z);
        scene.add(g);
        D.extra.push(g);
        return { g, a, b, f };
      });
      setWeather(true, { color: new THREE.Color(0xe8eef2), near: 6, far: 80, snow: true });
    }
    if (def.id === 'wisp') {
      D.caught = 0;
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), new THREE.MeshBasicMaterial({ color: 0xf2fffb })));
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0x7df9ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(2.6);
      g.add(halo);
      scene.add(g);
      D.extra.push(g);
      D.w = { g, halo, x: 0, z: 0, y: 0, vx: 0, vz: 0, state: 'rest', t: 0, speed: 6.4, rest: 1.7, dodgeT: 0, dodgeCd: 0 };
      wispJump(D, 34);
      active.timer = 150;
    }
    if (def.id === 'river') {
      const boat = A.boats.find(b => b.spawn.home === 'dock');
      boat.reserved = true;
      if (!boat.driver && d2(boat, boat.spawn) > 6) boat.reset();
      active.data.boat = boat;
    }
    if (def.id === 'birds') active.data.opened = 0;
    if (def.id === 'camp') {
      active.data.rammed = 0;
      for (const v of A.poJeeps) if (v.camp === 'campE') { v.pinned = true; if (v.ai === 'disabled') { v.ai = 'chase'; v.stars.visible = false; } }
      A.raise(3);
    }
  }

  function finish(ok, why) {
    const def = active.def;
    cleanup(ok);
    active = null;
    armed = false;
    if (ok) {
      save.done.push(def.id);
      game.missionPassed(def, !def.isle && nextIndex() < 0, ALL_MISSIONS.every(m => save.done.includes(m.id)));
    } else game.missionFailed(def, why);
    refreshStart();
  }
  function cleanup(ok) {
    const def = active.def;
    crate.removeFromParent();
    for (const r of rings) scene.remove(r);
    rings.length = 0;
    carried.clear();
    goalMarker.visible = false;
    if (active.data.boat) active.data.boat.reserved = false;
    for (const it of items) scene.remove(it.mesh);
    items.length = 0;
    if (active.data.npc) A.removeFollower(active.data.npc);
    for (const m of active.data.extra || []) scene.remove(m);
    for (const b of active.data.bombs || []) { scene.remove(b.mesh); scene.remove(b.ring); }
    if (def.id === 'coldsnap' || def.id === 'eruption') setWeather(false);
    if (def.id === 'relic' && !ok) { relic.taken = false; relic.mesh.visible = true; }
    if (def.id === 'relic' && ok) showRelicAtBase();
    if (def.id === 'camp') {
      for (const v of A.poJeeps) if (v.camp === 'campE') { v.pinned = false; if (ok) { v.ai = 'disabled'; v.disabledT = 1e9; } }
      if (!ok) { logbook.taken = false; logbook.mesh.visible = true; }
    }
    if (def.id === 'birds' && !ok) for (const c of W.props.cages) resetCage(c);
  }
  function resetCage(c) {
    if (!c.open) return;
    c.open = false;
    c.g.userData.door.rotation.y = 0;
    const birds = [];
    for (const [x, col] of [[-0.4, [0xd8322c, 0x2a6fd6, 0xf2c230]], [0.45, [0x2fb34a, 0xf2c230, 0x2a6fd6]]]) {
      const b = makeBird(...col);
      b.position.set(x, 0.55, 0);
      c.g.add(b);
      birds.push(b);
    }
    c.g.userData.birds = birds;
  }

  function refreshStart() {
    const i = nextIndex();
    startMarker.visible = i >= 0 && !active;
    if (i >= 0) place(startMarker, startPoints[MISSIONS[i].id]);
    for (const def of ISLE_MISSIONS) { const m = isleMarkers[def.id]; m.visible = !active && !save.done.includes(def.id) && open(def); place(m, startPoints[def.id]); }
    // after the camp is shut down for good, its jeeps stay broken
    if (save.done.includes('camp')) for (const v of A.poJeeps) if (v.camp === 'campE') { v.ai = 'disabled'; v.disabledT = 1e9; v.pinned = true; }
    if (save.done.includes('relic') && !relic.shown) showRelicAtBase();
    if (save.done.includes('birds')) for (const c of W.props.cages) if (!c.open) { c.open = true; c.g.userData.door.rotation.y = -1.9; for (const b of c.g.userData.birds) c.g.remove(b); }
    if (save.done.includes('camp')) { logbook.taken = true; logbook.mesh.visible = false; }
  }
  // the mask goes on a little stand at the base once it has been saved
  const stand = W.markers.maskStand, standY = W.heightAt(stand.x, stand.z);
  scene.add(bakedMesh([piece(new THREE.CylinderGeometry(0.45, 0.6, 1.1, 8), 0x8f8a78, stand.x, standY + 0.55, stand.z), piece(new THREE.BoxGeometry(1.4, 0.2, 1.4), 0x7f7b69, stand.x, standY + 0.1, stand.z)]));
  function showRelicAtBase() {
    relic.taken = true; relic.shown = true; relic.mesh.visible = true;
    relic.mesh.position.set(stand.x, standY + 1.6, stand.z);
  }
  refreshStart();

  /* ---------- the mission steps ---------- */
  function setGoal(p, y) { goalMarker.visible = true; place(goalMarker, p, y); }
  const inJeep = () => P.vehicle && P.vehicle.kind === 'jeep';

  function step(dt) {
    const a = active, def = a.def, D = a.data;
    a.t += dt; a.dt = dt;
    if (a.timer != null) { a.timer -= dt; if (a.timer <= 0) return finish(false, 'Out of time.'); }
    ui.title = def.name; ui.count = null; ui.targets = []; ui.meter = null;
    goalMarker.visible = false;
    if (def.id === 'supply') {
      if (a.stage === 0) {
        ui.text = 'Get in a jeep.';
        const j = A.jeeps.filter(v => !v.flooded).sort((x, y) => d2(x, P) - d2(y, P))[0];
        if (j) ui.targets.push(j);
        if (inJeep()) { D.jeep = P.vehicle; D.jeep.reserved = true; D.jeep.mesh.add(crate); crate.position.set(0, 1.12, -1.4); a.stage = 1; a.timer = 60; game.sfx('ok'); }
      } else {
        if (P.vehicle !== D.jeep) { ui.text = 'Get back in the jeep with the crate.'; ui.targets.push(D.jeep); }
        else { ui.text = 'Drive the medicine to Riverside Village.'; ui.targets.push(W.markers.villageDrop); setGoal(W.markers.villageDrop); }
        if (D.jeep.flooded) return finish(false, 'The medicine got soaked.');
        if (P.vehicle === D.jeep && d2(P, W.markers.villageDrop) < 10) { D.jeep.reserved = false; return finish(true); }
      }
    } else if (def.id === 'river') {
      if (a.stage === 0) {
        ui.text = 'Get in the patrol boat at the dock.';
        ui.targets.push(D.boat);
        if (P.vehicle === D.boat) {
          a.stage = 1; a.timer = 40;
          const sDock = nearestRiverS(D.boat.x, D.boat.z), sEnd = 18, n = 8;
          for (let k = 1; k <= n; k++) {
            const s = sDock - (sDock - sEnd) * k / n, p = W.T.riverPoint(s);
            const r = makeRing(k === n ? 0x4fe08a : 0xff8a3a);
            r.position.set(p.x, WATER + 2.6, p.z);
            r.rotation.y = p.dir;
            scene.add(r);
            rings.push(r);
          }
          D.next = 0;
          game.sfx('ok');
        }
      } else {
        if (P.vehicle !== D.boat) { ui.text = 'Get back in the boat.'; ui.targets.push(D.boat); }
        else ui.text = 'Pass through the rings up to Blue Lake.';
        ui.count = `${D.next}/${rings.length}`;
        rings.forEach((r, k) => { r.visible = k >= D.next; r.rotation.z = a.t * (k === D.next ? 1.5 : 0.4); r.scale.setScalar(k === D.next ? 1 + Math.sin(a.t * 5) * 0.05 : 0.85); });
        const r = rings[D.next];
        if (r) {
          ui.targets.push({ x: r.position.x, z: r.position.z });
          if (P.vehicle === D.boat && Math.hypot(P.x - r.position.x, P.z - r.position.z) < 5.2) {
            D.next++; a.timer += 4; game.sfx('ring');
            A.fx.emit(r.position.x, r.position.y, r.position.z, 16, { color: 0xffb36b, speed: 4, up: 2, life: 0.7, grav: 2, spread: 3 });
            if (D.next >= rings.length) return finish(true);
          }
        }
      }
    } else if (def.id === 'birds') {
      if (a.stage === 0) {
        ui.text = 'Open the three cages at North Camp.';
        ui.count = `${D.opened}/3`;
        for (const c of W.props.cages) if (!c.open) ui.targets.push(c);
        if (D.opened >= 3) { a.stage = 1; A.raise(3); game.banner('The parrots are free!', 'Now lose the poachers.'); }
      } else {
        ui.text = A.alert.level ? 'Lose the poachers. Hide or head for the Ranger Base.' : '';
        if (!A.alert.level) return finish(true);
      }
    } else if (def.id === 'relic') {
      if (!relic.taken) {
        ui.text = 'Climb the temple and take the jade mask.';
        ui.targets.push(relic);
        setGoal(relic, relic.y - 0.6);
      } else {
        ui.text = 'Bring the mask safely to the Ranger Base.';
        ui.targets.push(W.markers.baseDrop);
        setGoal(W.markers.baseDrop);
        if (d2(P, W.markers.baseDrop) < 9) return finish(true);
      }
    } else if (def.id === 'camp') {
      if (a.stage === 0) {
        ui.text = P.vehicle?.kind === 'jeep' ? 'Ram the East Camp jeeps hard.' : 'Get a jeep and ram the East Camp jeeps.';
        ui.count = `${D.rammed}/3`;
        for (const v of A.poJeeps) if (v.camp === 'campE' && v.ai !== 'disabled') ui.targets.push(v);
        if (D.rammed >= 3) { a.stage = 1; game.banner('Their jeeps are out!', 'Grab the logbook from the camp.'); }
      } else if (!logbook.taken) {
        ui.text = 'Grab the logbook from East Camp.';
        ui.targets.push(logbook);
      } else {
        ui.text = 'Take the logbook to the Ranger Base.';
        ui.targets.push(W.markers.baseDrop);
        setGoal(W.markers.baseDrop);
        if (d2(P, W.markers.baseDrop) < 9) return finish(true);
      }
    }
    else if (def.isle) { const r = isleStep(a, def, D); if (r) return r; }
    ui.timer = a.timer;
  }
  function pickUps(a, D, needBoat) {
    for (const it of D.items) {
      if (it.taken) continue;
      it.mesh.rotation.y = a.t * 1.6 + it.x;
      if (needBoat) it.mesh.position.y = WATER + 0.25 + W.waveAt(it.x, it.z) * 0.8 + Math.sin(a.t * 2 + it.z) * 0.06;
      else it.mesh.position.y = it.y + Math.sin(a.t * 2.4 + it.x) * 0.15;
      if (needBoat && P.vehicle?.kind !== 'boat') continue;
      if (Math.hypot(it.x - P.x, it.z - P.z) < it.r && Math.abs(P.y + 0.9 - it.mesh.position.y) < it.dy) {
        it.taken = true; scene.remove(it.mesh); D.got++;
        game.sfx('pickup');
        A.fx.emit(it.x, it.mesh.position.y + 0.4, it.z, 18, { color: needBoat ? 0xffd23f : 0xbaffef, speed: 3, up: 3, life: 0.8, grav: 5, spread: 0.5 });
      }
    }
  }
  function isleStep(a, def, D) {
    const s = D.isle;
    if (def.id === 'samples') {
      pickUps(a, D, false);
      if (a.stage === 0) {
        ui.text = 'Collect the glowing crystals on the crater rim.';
        ui.count = `${D.got}/3`;
        for (const it of D.items) if (!it.taken) ui.targets.push(it);
        if (D.got >= 3) { a.stage = 1; a.timer += 30; game.banner('Crystals collected!', 'Take them down to Volcano Watch.'); }
      } else {
        ui.text = 'Bring the crystals to Volcano Watch.';
        ui.targets.push(s.station); setGoal(s.station);
        if (d2(P, s.station) < 6 && Math.abs(P.y - s.station.y) < 3) return finish(true);
      }
    } else if (def.id === 'salvage') {
      pickUps(a, D, true);
      if (D.got < D.items.length) {
        const inBoat = P.vehicle?.kind === 'boat';
        ui.text = inBoat ? 'Steer over the floating crates to pick them up.' : 'Get in a boat, then pick up the floating crates.';
        ui.count = `${D.got}/${D.items.length}`;
        if (!inBoat) { const b = A.boats.filter(v => !v.driver).sort((x, y) => d2(x, P) - d2(y, P))[0]; if (b) ui.targets.push(b); }
        for (const it of D.items) if (!it.taken) ui.targets.push(it);
      } else {
        ui.text = 'Bring the cargo back to the Coral Atoll dock.';
        ui.targets.push(s.dock); setGoal(s.dock, s.dock.y);
        if (d2(P, s.dock) < 16) return finish(true);
      }
    } else if (def.id === 'climber') {
      if (!D.npc.following) {
        ui.text = 'Find the lost climber near the summit.';
        ui.targets.push(D.npc);
        if (!P.vehicle && d2(P, D.npc) < 3.4 && Math.abs(P.y - D.npc.y) < 2.5) { D.npc.following = true; game.sfx('hey'); game.banner('You found the climber!', 'Lead them down to the Mountain Hut.'); }
      } else {
        ui.text = P.vehicle ? 'Get out and lead the climber to the Mountain Hut.' : 'Lead the climber to the Mountain Hut.';
        ui.targets.push(s.hut); setGoal(s.hut);
        if (d2(D.npc, s.hut) < 8 && d2(P, s.hut) < 9) return finish(true);
      }
    } else if (def.id === 'spores') {
      pickUps(a, D, false);
      // on the ground, show where the nearest climb starts; up on the caps, how to keep going
      const left = D.items.filter(it => !it.taken), low = P.y < W.heightAt(P.x, P.z) + 2.5;
      ui.text = !low ? 'Steer to the next cap. Hold Jump as you land to bounce higher.' : 'Jump on the small spotted mushroom, then bounce up cap to cap.';
      ui.count = `${D.got}/${D.items.length}`;
      for (const it of left) ui.targets.push(it);
      if (low && left.length) { const pd = left.map(it => it.pad).sort((x, y) => d2(x, P) - d2(y, P))[0]; setGoal(pd, pd.top); }
      if (D.got >= D.items.length) return finish(true);
    } else if (def.id === 'eruption') {
      lavaBombs(a.dt, s, D, true);
      pickUps(a, D, false);
      const inBoat = P.vehicle?.kind === 'boat';
      if (a.stage === 0) {
        ui.text = 'Grab the seismic sensors on the slopes. Watch for falling lava rocks!';
        ui.count = `${D.got}/${D.items.length}`;
        for (const it of D.items) if (!it.taken) ui.targets.push(it);
        if (D.got >= D.items.length) { a.stage = 1; game.banner('Sensors saved!', 'Now run for the boat at the dock and sail clear.'); }
      } else if (!inBoat) {
        ui.text = 'Run to the dock and get in a boat!';
        const b = A.boats.filter(v => !v.driver).sort((x, y) => d2(x, P) - d2(y, P))[0];
        if (b) ui.targets.push(b);
      } else {
        ui.text = 'Sail out to open water, away from the volcano!';
        ui.targets.push(s.escape); setGoal(s.escape, WATER - 0.4);
        if (d2(P, s.escape) < 16) return finish(true);
      }
    } else if (def.id === 'regatta') {
      const R = D.rival, N = rings.length;
      if (!D.go) {
        D.count -= a.dt;
        const n = Math.ceil(D.count);
        if (n < D.lastBeep && n > 0) { D.lastBeep = n; game.sfx('beep'); }
        ui.text = `Get ready… ${Math.max(1, n)}`;
        if (D.count <= 0) { D.go = true; game.sfx('go'); game.banner('Go!', 'Steer through every ring and beat the keeper home.'); }
      } else {
        // the keeper keeps a steady pace, easing off a little when far ahead and pushing when behind
        const mine = D.next >= N ? R.len : R.ringS[D.next] - d2(P, s.course[Math.min(D.next, N - 1)]);
        const gap = R.s - mine, want = gap > 50 ? 10.2 : gap < -40 ? 12.2 : 11.0;
        R.v = Math.min(want, R.v + a.dt * 3.5);
        R.s = Math.min(R.len, R.s + R.v * a.dt);
        while (R.done < N && R.s >= R.ringS[R.done] - 2) R.done++;
        if (R.s >= R.len && D.next < N) return finish(false, 'The keeper won the race.');
        const inMine = P.vehicle === D.boat || P.vehicle?.kind === 'boat';
        const r = rings[D.next];
        if (r && inMine && Math.hypot(P.x - r.position.x, P.z - r.position.z) < 6.5) {
          D.next++; game.sfx('ring');
          A.fx.emit(r.position.x, r.position.y, r.position.z, 16, { color: 0x9be8ff, speed: 4, up: 2, life: 0.7, grav: 2, spread: 3 });
          if (D.next >= N) return finish(true);
        }
        const ahead = D.next > R.done || (D.next === R.done && mine >= R.s);
        ui.text = !inMine ? 'Get back in your boat!' : ahead ? 'You are in front! Keep going through the rings.' : 'The keeper is ahead! Steer through the rings.';
      }
      placeRival(R, a.dt);
      // the two boats bump instead of passing through each other
      const v = P.vehicle;
      if (v?.kind === 'boat') {
        const dx = v.x - R.x, dz = v.z - R.z, d = Math.hypot(dx, dz);
        if (d < 3.4 && d > 0.01) { v.x += dx / d * (3.4 - d) * 0.6; v.z += dz / d * (3.4 - d) * 0.6; v.speed *= 0.97; }
      }
      ui.count = `${D.next}/${N}`;
      ui.meter = { label: 'Keeper', v: R.s / R.len, color: '#46c8ff' };
      rings.forEach((rr, k) => { rr.visible = k >= D.next; rr.rotation.z = a.t * (k === D.next ? 1.5 : 0.3); rr.scale.setScalar(k === D.next ? 1 + Math.sin(a.t * 5) * 0.05 : 0.85); });
      if (rings[D.next]) ui.targets.push({ x: rings[D.next].position.x, z: rings[D.next].position.z });
      ui.targets.push(R);
    } else if (def.id === 'coldsnap') {
      pickUps(a, D, false);
      // the cold bites harder up the mountain and in the water; fires and the hut warm you up
      const hut = s.hut, atHut = d2(P, hut) < 9 && Math.abs(P.y - hut.y) < 4;
      const fire = s.fires.find(f => d2(P, f) < 6.5 && Math.abs(P.y - f.y) < 3);
      const cold = P.swimming ? 7 : 2.2 + clamp((P.y - 25) / 50, 0, 1) * 1.6;
      D.warm = clamp(D.warm + (fire || atHut ? 26 : -cold) * a.dt, 0, 100);
      if (D.warm <= 0) return finish(false, 'You got too cold.');
      for (const fl of D.flames) { const k = 1 + Math.sin(a.t * 13 + fl.f.x) * 0.12 + Math.sin(a.t * 7.3 + fl.f.z) * 0.08; fl.a.scale.set(1, k, 1); fl.b.scale.set(0.6, k * 0.6, 0.6); if (Math.random() < a.dt * 4 && d2(P, fl.f) < 90) A.fx.emit(fl.f.x, fl.f.y + 1.2, fl.f.z, 1, { color: 0xffb347, speed: 0.4, up: 2.5, life: 0.9, grav: -0.5 }); }
      D.windT -= a.dt;
      if (D.windT <= 0) { D.windT = 5 + Math.random() * 4; game.sfx('whoosh'); }
      const cold35 = D.warm < 35;
      const nearest = s.fires.slice().sort((x, y) => d2(x, P) - d2(y, P))[0];
      if (D.got < D.items.length) {
        ui.text = cold35 ? 'You’re freezing! Warm up at a campfire.' : fire || atHut ? 'Warming up… then gather the firewood.' : 'Gather the firewood. Stay warm!';
        ui.count = `${D.got}/${D.items.length}`;
        if (cold35) ui.targets.push(nearest);
        for (const it of D.items) if (!it.taken) ui.targets.push(it);
      } else {
        ui.text = 'Bring the firewood to the Mountain Hut.';
        ui.targets.push(hut); setGoal(hut);
        if (atHut) return finish(true);
      }
      ui.meter = { label: 'Warmth', v: D.warm / 100, color: D.warm > 50 ? '#ffb347' : D.warm > 25 ? '#f2c230' : '#8fd8ff', low: D.warm < 25 };
    } else if (def.id === 'wisp') {
      const w = D.w;
      wispMove(a.dt, s, D);
      if (d2(P, w) < 2.0 && Math.abs(P.y + 0.9 - w.y) < 2.0) {
        D.caught++;
        game.sfx('pickup');
        A.fx.emit(w.x, w.y, w.z, 26, { color: 0x9bfcff, speed: 4, up: 3, life: 0.9, grav: 2, spread: 0.6 });
        if (D.caught >= 3) return finish(true);
        game.banner('Caught it!', D.caught === 1 ? 'It slipped away again. Find it!' : 'One more time!');
        w.speed += 0.6; w.rest = Math.max(0.9, w.rest - 0.35);
        wispJump(D, 45);
      }
      ui.text = w.state === 'flee' ? 'Catch the wisp! Corner it before it gets away.' : 'Find the glowing wisp and catch it.';
      ui.count = `${D.caught}/3`;
      ui.targets.push(w);
    }
    return null;
  }

  /* ---------- Eruption!: glowing rocks thrown from the crater land around you ---------- */
  function lavaBombs(dt, s, D, spawning) {
    // aim a little ahead of where you are going
    const vel = P.vehicle ? P.vehicle.vel : { x: (P.x - D.last.x) / Math.max(dt, 1e-3), z: (P.z - D.last.z) / Math.max(dt, 1e-3) };
    D.last = { x: P.x, z: P.z };
    D.pv.x = lerp(D.pv.x, clamp(vel.x, -20, 20), clamp(dt * 3, 0, 1));
    D.pv.z = lerp(D.pv.z, clamp(vel.z, -20, 20), clamp(dt * 3, 0, 1));
    const near = d2(P, s) < 250;
    if (spawning && near) {
      D.bombT -= dt;
      if (D.bombT <= 0) {
        D.bombT = 0.85 + Math.random() * 0.65;
        const T = 1.7, close = Math.random() < 0.22, ang = Math.random() * TAU, rr = close ? Math.random() * 2 : 3.5 + Math.random() * 8;
        const tx = P.x + D.pv.x * T * 0.8 + Math.cos(ang) * rr, tz = P.z + D.pv.z * T * 0.8 + Math.sin(ang) * rr;
        const ty = Math.max(W.groundAt(tx, tz, 300), WATER);
        const mesh = new THREE.Mesh(bombGeo, bombMat), ring = new THREE.Mesh(warnGeo, new THREE.MeshBasicMaterial({ color: 0xff4a2a, transparent: true, opacity: 0.4, depthWrite: false }));
        ring.position.set(tx, ty + 0.12, tz);
        scene.add(mesh, ring);
        D.bombs.push({ x0: s.crater.x, y0: s.crater.y, z0: s.crater.z, tx, ty, tz, t: 0, T, mesh, ring });
      }
    }
    if (near) for (let k = 0; k < 2; k++) A.fx.emit(s.crater.x + (Math.random() - 0.5) * 8, s.crater.y, s.crater.z + (Math.random() - 0.5) * 8, 1, { color: Math.random() < 0.5 ? 0xff7a2a : 0xffc23a, speed: 4, up: 16, life: 1.6, grav: 9 });
    for (let i = D.bombs.length - 1; i >= 0; i--) {
      const b = D.bombs[i];
      b.t += dt;
      const k = Math.min(1, b.t / b.T);
      b.mesh.position.set(lerp(b.x0, b.tx, k), lerp(b.y0, b.ty, k) + 34 * k * (1 - k) + 0.4, lerp(b.z0, b.tz, k));
      b.mesh.rotation.set(b.t * 5, b.t * 3, 0);
      b.ring.scale.setScalar(0.45 + k * 0.55);
      b.ring.material.opacity = 0.25 + k * 0.5;
      if (Math.random() < 0.6) A.fx.emit(b.mesh.position.x, b.mesh.position.y, b.mesh.position.z, 1, { color: 0xff9a3a, speed: 0.3, up: 0.3, life: 0.45, grav: 0 });
      if (k < 1) continue;
      scene.remove(b.mesh); scene.remove(b.ring);
      D.bombs.splice(i, 1);
      const wet = b.ty <= WATER + 0.05;
      A.fx.emit(b.tx, b.ty + 0.3, b.tz, 18, { color: wet ? 0xe8f6ff : 0xff7a2a, speed: 5, up: 5, life: 0.8, grav: 9, spread: 1 });
      A.fx.emit(b.tx, b.ty + 0.5, b.tz, 6, { color: 0x4a4440, speed: 1.5, up: 2.5, life: 1.4, grav: -0.5, spread: 1 });
      const dp = Math.hypot(P.x - b.tx, P.z - b.tz);
      if (dp < 45) game.sfx(wet ? 'splash' : 'boom');
      if (dp < 3.1 && Math.abs(P.y - b.ty) < 3) A.hurtPlayer(15, b.tx, b.tz, 7, 'bomb');
    }
  }

  /* ---------- Atoll Regatta: the keeper's boat ---------- */
  const _tan = new THREE.Vector3();
  function placeRival(R, dt) {
    const u = clamp(R.s / R.len, 0, 1), p = R.curve.getPointAt(u);
    R.curve.getTangentAt(u, _tan);
    R.x = p.x; R.z = p.z;
    R.yaw = R.v > 0.2 || dt === 0 ? Math.atan2(_tan.x, _tan.z) : R.yaw;
    const m = R.mesh, wave = W.waveAt(R.x, R.z);
    m.position.set(R.x, WATER - 0.25 + wave, R.z);
    m.rotation.set(-Math.min(0.12, R.v * 0.008), R.yaw, Math.sin(R.s * 0.05) * 0.04);
    if (m.userData.prop) m.userData.prop.rotation.z += (2 + R.v * 3) * dt;
    if (R.v > 4 && Math.random() < 0.7) { const b = { x: R.x - Math.sin(R.yaw) * 2.6, z: R.z - Math.cos(R.yaw) * 2.6 }; A.fx.emit(b.x, WATER + 0.2, b.z, 1, { color: 0xf2fbff, speed: 1, up: 1, life: 0.8, grav: 2 }); }
  }

  /* ---------- Catch the Wisp: it rests, flees when you come close, and dodges at the last moment ---------- */
  function wispJump(D, minD) {
    const s = D.isle, spots = s.wispSpots.filter(q => d2(q, P) > minD);
    const q = spots.length ? spots[Math.floor(Math.random() * spots.length)] : s.wispSpots[0];
    Object.assign(D.w, { x: q.x, z: q.z, vx: 0, vz: 0, state: 'rest', t: 0 });
    D.w.y = W.heightAt(q.x, q.z) + 1.3;
    D.w.g.position.set(D.w.x, D.w.y, D.w.z);
  }
  function wispMove(dt, s, D) {
    const w = D.w, dx = w.x - P.x, dz = w.z - P.z, d = Math.hypot(dx, dz) || 1;
    w.t += dt; w.dodgeCd -= dt; w.dodgeT -= dt;
    let sp = 0, dirx = dx / d, dirz = dz / d;
    if (w.state === 'rest') {
      if (d < 13 && w.t > w.rest) { w.state = 'flee'; w.t = 0; game.sfx('whoosh'); }
    } else {
      // tires after a while, and rests once it has some room
      if (w.t > 4.2 || (d > 22 && w.t > 1.5)) { w.state = 'rest'; w.t = 0; }
      const wander = Math.sin(w.t * 1.4 + w.x * 0.1) * 0.7, c = Math.cos(wander), sn = Math.sin(wander);
      [dirx, dirz] = [dirx * c - dirz * sn, dirx * sn + dirz * c];
      if (d < 4 && w.dodgeCd <= 0) { w.dodgeT = 0.45; w.dodgeCd = 2.6; w.side = Math.random() < 0.5 ? 1 : -1; game.sfx('whoosh'); }
      if (w.dodgeT > 0) [dirx, dirz] = [-dirz * w.side, dirx * w.side];
      sp = w.speed * (w.dodgeT > 0 ? 1.7 : 1);
    }
    // stay over the island: turn back toward the middle near the shore
    const cx = s.x - w.x, cz = s.z - w.z, rc = Math.hypot(cx, cz), edge = clamp((rc - s.R * 0.62) / 25, 0, 1);
    if (edge > 0) { dirx = lerp(dirx, cx / rc, edge); dirz = lerp(dirz, cz / rc, edge); const l = Math.hypot(dirx, dirz) || 1; dirx /= l; dirz /= l; }
    const kk = clamp(dt * 6, 0, 1);
    w.vx = lerp(w.vx, dirx * sp, kk); w.vz = lerp(w.vz, dirz * sp, kk);
    const q = { x: w.x + w.vx * dt, z: w.z + w.vz * dt };
    const gy = W.heightAt(q.x, q.z);
    if (gy < 1.2) { w.vx *= -0.5; w.vz *= -0.5; } else { W.collide(q, 0.45, gy + 0.6, 1.4); w.x = q.x; w.z = q.z; }
    w.y = lerp(w.y, W.heightAt(w.x, w.z) + 1.3 + Math.sin(w.t * 3) * 0.25, clamp(dt * 5, 0, 1));
    w.g.position.set(w.x, w.y, w.z);
    w.halo.material.opacity = 0.75 + Math.sin(w.t * 9) * 0.2;
    w.halo.scale.setScalar(w.state === 'flee' ? 3 : 2.4);
    if (Math.random() < 0.8) A.fx.emit(w.x, w.y, w.z, 1, { color: 0x9bfcff, speed: 0.4, up: 0.4, life: 0.7, grav: -0.3 });
  }
  function nearestRiverS(x, z) {
    let best = 0, bd = 1e9;
    for (let s = 0; s < W.T.riverLength; s += 2) { const p = W.T.riverPoint(s); const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = s; } }
    return best;
  }

  /* ---------- things to use with E ---------- */
  function interactions() {
    const list = [];
    if (P.vehicle) return list;
    if (active?.def.id === 'birds' && active.stage === 0) {
      for (const c of W.props.cages) if (!c.open) list.push({ x: c.x, y: c.y, z: c.z, r: 2.7, label: 'open the cage', act() {
        c.open = true; c.t = 0; A.releaseBirds(c); active.data.opened++; game.sfx('cage');
        if (active.data.opened === 1) A.raise(2);
        game.addPoints(25, 'Parrots freed');
      } });
    }
    if (active?.def.id === 'relic' && !relic.taken) list.push({ x: relic.x, y: relic.y - 1.6, z: relic.z, r: 2.8, label: 'take the jade mask', act() {
      relic.taken = true; relic.mesh.visible = false;
      const m = relic.mesh.clone(); m.visible = true; m.position.set(0, 0.1, 0); m.scale.setScalar(0.6); carried.add(m);
      game.sfx('pickup'); A.raise(2); game.banner('You have the mask!', 'Poachers are on their way. Get to the Ranger Base.');
    } });
    if (active?.def.id === 'camp' && active.stage === 1 && !logbook.taken) list.push({ x: logbook.x, y: logbook.y - 0.9, z: logbook.z, r: 2.6, label: 'take the logbook', act() {
      logbook.taken = true; logbook.mesh.visible = false;
      const m = logbook.mesh.clone(); m.visible = true; m.position.set(0, 0, 0); m.rotation.set(Math.PI / 2, 0, 0); carried.add(m);
      game.sfx('pickup'); A.raise(3);
    } });
    return list;
  }

  /* ---------- per frame ---------- */
  function update(dt, t) {
    // idols spin and are collected by touch
    for (const it of idols) {
      if (it.taken) continue;
      const near = Math.abs(it.x - P.x) < 120 && Math.abs(it.z - P.z) < 120;
      it.mesh.visible = near;
      if (!near) continue;
      it.mesh.rotation.y = t * 1.8 + it.id;
      it.mesh.position.y = it.y + 0.35 + Math.sin(t * 2.2 + it.id) * 0.15;
      const r = P.vehicle ? 3.4 : 1.6, dy = Math.abs(P.y + 0.8 - it.y - 0.6);
      if (Math.hypot(it.x - P.x, it.z - P.z) < r && dy < 2.2) {
        it.taken = true; it.mesh.visible = false;
        save.idols.push(it.id);
        A.fx.emit(it.x, it.y + 0.8, it.z, 22, { color: 0xffd23f, speed: 3, up: 4, life: 0.9, grav: 6, spread: 0.6 });
        game.idolFound(save.idols.length, idols.length);
      }
    }
    // markers bob and glow
    for (const m of [startMarker, goalMarker, ...Object.values(isleMarkers)]) {
      if (!m.visible) continue;
      m.userData.arrow.position.y = 4 + Math.sin(t * 3) * 0.4;
      m.userData.arrow.rotation.y = t * 2;
      m.userData.ring.material.opacity = 0.55 + Math.sin(t * 4) * 0.2;
    }
    // opened cage doors swing
    for (const c of W.props.cages) if (c.open && c.t < 1) { c.t += dt * 2; c.g.userData.door.rotation.y = -1.9 * Math.min(1, c.t); }
    if (relic.shown && relic.mesh.visible) relic.mesh.rotation.y = t * 0.8;
    else if (!relic.taken) relic.mesh.rotation.y = Math.sin(t) * 0.3 + (relic.mesh.userData.baseYaw ??= relic.mesh.rotation.y);
    updateWeather(dt);
    // the volcano rumbles up during Eruption! and settles slowly afterwards
    const em = isleOf('ember'), wantE = active?.def.id === 'eruption' ? 1 : 0;
    em.erupt += clamp(wantE - em.erupt, -dt * 0.12, dt * 0.6);
    hintT -= dt;
    if (active) { step(dt); return; }
    ui.title = ''; ui.text = ''; ui.timer = null; ui.targets = []; ui.count = null; ui.meter = null;
    // on an outer island, point to its own mission; otherwise to the next ranger mission
    const here = A.isleAt(P.x, P.z), local = here && ISLE_MISSIONS.find(m => m.isle === here.key && !save.done.includes(m.id) && open(m));
    const i = nextIndex();
    if (local) ui.targets.push(startPoints[local.id]);
    else if (i >= 0) ui.targets.push(startPoints[MISSIONS[i].id]);
    const inBeam = sp => d2(P, sp) < (sp.r || 3.6) && Math.abs(P.y - (sp.y ?? (sp.water ? WATER : W.heightAt(sp.x, sp.z)))) < 3;
    if (!armed) { armed = !Object.values(startPoints).some(sp => d2(P, sp) < 6); return; }
    const near = sp => inBeam(sp) && !game.busy();
    if (i >= 0 && near(startPoints[MISSIONS[i].id])) begin(MISSIONS[i]);
    else for (const def of ISLE_MISSIONS) {
      if (save.done.includes(def.id) || !open(def) || !near(startPoints[def.id])) continue;
      if (def.boat && P.vehicle?.kind !== 'boat') { if (hintT <= 0) { hintT = 4; game.toast('Bring a boat to the start line.'); } continue; }
      begin(def);
      break;
    }
  }

  return {
    ui, idols, update, interactions,
    get active() { return active; },
    get next() { const i = nextIndex(); return i >= 0 ? { ...MISSIONS[i], at: startPoints[MISSIONS[i].id] } : null; },
    startPoints,
    caught(why) { if (active) finish(false, why || 'The poachers caught you.'); },
    isleMissions: ISLE_MISSIONS,
    abandon() { if (active) finish(false, 'Mission abandoned.'); },
    onJeepDisabled(v) { if (active?.def.id === 'camp' && active.stage === 0 && v.camp === 'campE') { active.data.rammed++; game.sfx('ok'); } },
    refresh: refreshStart,
  };
}
