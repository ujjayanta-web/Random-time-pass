// The five story missions, one side mission on each outer island, the golden idols and everything the player can use with E.
import * as THREE from '../lib/three.min.js';
import { makeMarker, makeRing, makeIdol, makeBird, piece, bakedMesh } from './models.js';
import { WATER } from './terrain.js';

const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const MISSIONS = [
  { id: 'supply', name: 'Supply Run', reward: 200, where: 'Ranger Base', blurb: 'The village clinic is out of medicine. Drive the crate to Riverside Village before time runs out.' },
  { id: 'river', name: 'River Patrol', reward: 250, where: 'Riverside Village dock', blurb: 'Take the patrol boat up the river to Blue Lake. Pass through every ring to check the banks.' },
  { id: 'birds', name: 'Free the Birds', reward: 300, where: 'near North Camp', blurb: 'Poachers have caged rare parrots at North Camp. Open all three cages, then lose anyone who follows you.' },
  { id: 'relic', name: 'The Jade Mask', reward: 400, where: 'Old Temple', blurb: 'Poachers want to sell the temple’s jade mask. Get it first and bring it safely to the Ranger Base.' },
  { id: 'camp', name: 'Shut Down East Camp', reward: 500, where: 'near East Camp', blurb: 'Stop the poachers for good: ram three of their jeeps, then take their logbook back to the Ranger Base.' },
];
// side missions on the outer islands: each starts at its island's dock, any time
export const ISLE_MISSIONS = [
  { id: 'samples', isle: 'ember', name: 'Volcano Samples', reward: 350, where: 'Ember Isle dock', blurb: 'Volcano Watch needs three glowing crystals from the crater rim. Keep away from the lava and the steam vents.' },
  { id: 'salvage', isle: 'coral', name: 'Shipwreck Salvage', reward: 350, where: 'Coral Atoll dock', blurb: 'A storm scattered cargo from the old wreck. Take a boat, pick up all five floating crates and bring them to the dock.' },
  { id: 'climber', isle: 'frost', name: 'The Lost Climber', reward: 400, where: 'Frost Peak dock', blurb: 'A climber is stuck near the summit. Find them and lead them down to the Mountain Hut.' },
  { id: 'spores', isle: 'glow', name: 'Glow Spores', reward: 400, where: 'Glowcap Hollow dock', blurb: 'Collect six glowing spores floating over the giant mushrooms. Bounce on the spotted caps to reach the high ones.' },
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
  for (const def of ISLE_MISSIONS) startPoints[def.id] = isleOf(def.isle).start;

  /* ---------- markers in the world ---------- */
  const startMarker = makeMarker(0xffd23f);
  scene.add(startMarker);
  const goalMarker = makeMarker(0x4fe08a);
  goalMarker.visible = false;
  scene.add(goalMarker);
  for (const def of ISLE_MISSIONS) { const m = makeMarker(0xffd23f); m.visible = false; scene.add(m); isleMarkers[def.id] = m; }
  function place(m, p, y) {
    m.position.set(p.x, y ?? W.groundAt(p.x, p.z, (p.y ?? W.heightAt(p.x, p.z)) + 1), p.z);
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

  let active = null, armed = true;   // after a mission ends, step out of the beam before another can start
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
    if (def.id === 'spores') { D.got = 0; D.items = D.isle.sporeSpots.map(p => item(sporeMesh(), p.x, p.y, p.z, 1.9, 1.9)); active.timer = 180; }
    if (def.id === 'climber') { const c = D.isle.climberSpot; D.npc = A.addFollower(CLIMBER_LOOK, c.x, c.z); }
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
    for (const def of ISLE_MISSIONS) { const m = isleMarkers[def.id]; m.visible = !active && !save.done.includes(def.id); place(m, startPoints[def.id]); }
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
    a.t += dt;
    if (a.timer != null) { a.timer -= dt; if (a.timer <= 0) return finish(false, 'Out of time.'); }
    ui.title = def.name; ui.count = null; ui.targets = [];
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
      ui.text = 'Collect the spores floating over the giant mushrooms.';
      ui.count = `${D.got}/${D.items.length}`;
      for (const it of D.items) if (!it.taken) ui.targets.push(it);
      if (D.got >= D.items.length) return finish(true);
    }
    return null;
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
    if (active) { step(dt); return; }
    ui.title = ''; ui.text = ''; ui.timer = null; ui.targets = []; ui.count = null;
    // on an outer island, point to its own mission; otherwise to the next ranger mission
    const here = A.isleAt(P.x, P.z), local = here && ISLE_MISSIONS.find(m => m.isle === here.key && !save.done.includes(m.id));
    const i = nextIndex();
    if (local) ui.targets.push(startPoints[local.id]);
    else if (i >= 0) ui.targets.push(startPoints[MISSIONS[i].id]);
    const inBeam = sp => d2(P, sp) < 3.6 && Math.abs(P.y - (sp.y ?? W.heightAt(sp.x, sp.z))) < 3;
    if (!armed) { armed = !Object.values(startPoints).some(sp => d2(P, sp) < 6); return; }
    const near = sp => inBeam(sp) && !game.busy();
    if (i >= 0 && near(startPoints[MISSIONS[i].id])) begin(MISSIONS[i]);
    else for (const def of ISLE_MISSIONS) if (!save.done.includes(def.id) && near(startPoints[def.id])) { begin(def); break; }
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
