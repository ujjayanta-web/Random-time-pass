// The five story missions, the golden idols and everything the player can use with E.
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

export function createMissions(scene, W, A, game) {
  const P = A.player;
  const save = game.save;
  const nextIndex = () => MISSIONS.findIndex(m => !save.done.includes(m.id));
  const startPoints = { supply: W.markers.supply, river: W.markers.dock, birds: W.markers.cages, relic: W.markers.temple, camp: W.markers.camp };

  /* ---------- markers in the world ---------- */
  const startMarker = makeMarker(0xffd23f);
  scene.add(startMarker);
  const goalMarker = makeMarker(0x4fe08a);
  goalMarker.visible = false;
  scene.add(goalMarker);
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

  let active = null;
  const ui = { title: '', text: '', timer: null, targets: [], count: null };

  function begin(i) {
    const def = MISSIONS[i];
    active = { def, i, stage: 0, t: 0, timer: null, data: {} };
    game.missionStart(def);
    startMarker.visible = false;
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
    if (ok) {
      save.done.push(def.id);
      game.missionPassed(def, nextIndex() < 0);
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
    ui.timer = a.timer;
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
    for (const m of [startMarker, goalMarker]) {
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
    const i = nextIndex();
    if (i >= 0) {
      const sp = startPoints[MISSIONS[i].id];
      ui.targets.push(sp);
      const dy = Math.abs(P.y - (sp.y ?? W.heightAt(sp.x, sp.z)));
      if (d2(P, sp) < 3.6 && dy < 3 && !game.busy()) begin(i);
    }
  }

  return {
    ui, idols, update, interactions,
    get active() { return active; },
    get next() { const i = nextIndex(); return i >= 0 ? { ...MISSIONS[i], at: startPoints[MISSIONS[i].id] } : null; },
    startPoints,
    caught() { if (active) finish(false, 'The poachers caught you.'); },
    abandon() { if (active) finish(false, 'Mission abandoned.'); },
    onJeepDisabled(v) { if (active?.def.id === 'camp' && active.stage === 0 && v.camp === 'campE') { active.data.rammed++; game.sfx('ok'); } },
    refresh: refreshStart,
  };
}
