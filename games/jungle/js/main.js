// Emerald Wilds: sets up the renderer, menus and the game loop.
import * as THREE from '../lib/three.min.js';
import { buildWorld } from './world.js';
import { createActors, lerpAngle } from './actors.js';
import { createMissions, MISSIONS, ISLE_MISSIONS, ALL_MISSIONS } from './missions.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { WATER } from './terrain.js';
import { clamp, lerp } from './noise.js';

window.__ewBoot = 1; // the page's start-up check: the game's code runs in this browser
const $ = s => document.querySelector(s);
const KEY = 'emerald-wilds-v1';

/* ---------- sharing, installing and the offline copy ---------- */
const GAME_URL = 'https://ujjayanta-web.github.io/Random-time-pass/games/jungle/';
const ARCADE_URL = 'https://ujjayanta-web.github.io/Random-time-pass/games/';
// on the game's own site; inside a game portal's frame there is no offline copy or install, and links open the arcade
const HOME = /(^|\.)github\.io$/.test(location.hostname) || ['localhost', '127.0.0.1'].includes(location.hostname);
if (HOME && 'serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
if (!HOME) for (const a of document.querySelectorAll('a[href^="../"]')) { a.href = ARCADE_URL; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'More free games at Time Pass Arcade ↗'; }
const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
let installEvent = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; if (HOME) $('#b-install').hidden = false; });
addEventListener('appinstalled', () => { installEvent = null; $('#b-install').hidden = true; });
$('#b-install').addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  try { await installEvent.userChoice; } catch { /* closed */ }
  installEvent = null; $('#b-install').hidden = true;
});
const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (HOME && iOS && !standalone) $('#t-ios').hidden = false;
$('#b-share').addEventListener('click', async () => {
  const b = $('#b-share'), data = { title: 'Emerald Wilds', text: 'Play Emerald Wilds, a free 3D island adventure in your browser: jeeps, boats, poachers and golden idols.', url: GAME_URL };
  const said = t => { b.textContent = t; setTimeout(() => { b.textContent = 'Share'; }, 2200); };
  if (navigator.share) { try { await navigator.share(data); } catch { /* closed the share sheet */ } return; }
  try { await navigator.clipboard.writeText(GAME_URL); said('Link copied!'); return; } catch { /* no clipboard */ }
  const t = document.createElement('textarea');
  t.value = GAME_URL; t.style.position = 'fixed'; t.style.opacity = '0';
  document.body.append(t); t.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { /* old browser */ }
  t.remove();
  said(ok ? 'Link copied!' : GAME_URL);
});

function loadSave() {
  const fresh = { done: [], idols: [], points: 0, settings: {} };
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.done) && Array.isArray(s.idols)) return { ...fresh, ...s, settings: { ...(s.settings || {}) } };
  } catch { /* no saved game */ }
  return fresh;
}
const save = loadSave();
let erasing = false;
const persist = () => { if (erasing) return; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage full or blocked */ } };

const canvas = $('#view');
const input = createInput(document.body, canvas);
if (input.isTouch) document.body.classList.add('touch');
const S = save.settings;
S.quality ??= input.isTouch ? 'low' : 'high';
S.sound ??= true;
S.sens ??= 1;
S.invert ??= false;
input.setSettings(S);

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: S.quality === 'high' && devicePixelRatio < 2, powerPreference: 'high-performance' });
} catch (e) {
  $('#p-load').hidden = true;
  $('#p-error').hidden = false;
  throw e;
}
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.3, 420);
function applyQuality() {
  const high = S.quality === 'high';
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, high ? 2 : 1));
  renderer.shadowMap.enabled = high;
  renderer.shadowMap.needsUpdate = true;
  scene.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); } });
  W?.setShadows(high);
  W?.setDetail(high ? 'high' : 'low');
  resize();
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 74 : 62;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
// phones report the new size a moment after they turn
addEventListener('orientationchange', () => setTimeout(resize, 300));
window.visualViewport?.addEventListener('resize', resize);

const audio = createAudio();
audio.setEnabled(S.sound);

let W = null, A = null, M = null, hud = null;
let state = 'load', caughtT = 0, t = 0;

const game = {
  save,
  get paused() { return state !== 'play'; },
  sfx: (n, a) => audio.play(n, a),
  toast: m => hud.toast(m),
  banner: (a, b, k) => hud.banner(a, b, k),
  busy: () => caughtT > 0,
  addPoints(n) { save.points = Math.max(0, save.points + n); },
  onHurt(amount, why) {
    hud.flash();
    audio.play(why === 'lava' || why === 'steam' || why === 'bomb' ? 'sizzle' : 'hurt');
    if (why === 'lava') hud.toast('Too hot! Stay out of the lava.');
    else if (why === 'bomb' && A.player.health > 0) hud.toast('Hit by a lava rock! Watch for the red circles.');
    else if (why === 'steam' && A.player.health > 0) hud.toast('Steam vent! Wait for it to calm down.');
    if (A.player.health <= 0 && caughtT <= 0) { caughtWhy = why; caught(); }
  },
  onAlert(level, down) {
    if (!down) { audio.play('alert'); hud.toast(level >= 3 ? 'The whole gang is after you!' : level === 2 ? 'More poachers are coming!' : 'A poacher spotted you!'); }
    else if (level === 0) { audio.play('calm'); hud.toast('You lost them.'); }
  },
  onDizzy() { game.addPoints(20); hud.toast('Poacher knocked dizzy · +20'); },
  onVillagerScare() { hud.toast('Careful! Villagers walk here.'); },
  onPoacherJeepDisabled(v, flooded) { game.addPoints(60); hud.toast(flooded ? 'A poacher jeep got stuck in the water · +60' : 'Poacher jeep stopped · +60'); M.onJeepDisabled(v); },
  missionStart(def) { hud.banner(def.name, def.blurb); audio.play('ok'); },
  missionPassed(def, all, every) {
    game.addPoints(def.reward);
    hud.banner('Mission passed!', `${def.name} · +${def.reward} points`, 'good');
    audio.play('pass');
    persist();
    const opened = ISLE_MISSIONS.find(m => m.after === def.id);
    if (every) setTimeout(() => hud.banner('Every mission done!', 'All five islands are safe. Keep looking for golden idols.', 'good'), 4200);
    else if (all) setTimeout(() => hud.banner('Emerald Isle is safe!', 'All five ranger missions done. Take a boat to the outer islands for more.', 'good'), 4200);
    else if (opened) setTimeout(() => hud.banner('New mission open', `${opened.name} · start at ${opened.where}`, 'good'), 4200);
  },
  missionFailed(def, why) { hud.banner('Mission failed', `${why} Go back to the yellow beam to try again.`, 'bad'); audio.play('fail'); persist(); },
  idolFound(n, total) {
    game.addPoints(50);
    audio.play('idol');
    if (n === total) { game.addPoints(500); hud.banner('Every idol found!', '+500 bonus points', 'good'); }
    else hud.toast(`Golden idol ${n} of ${total} · +50`);
    persist();
  },
};

let caughtWhy = 'hit', caughtAt = null;
function caught() {
  caughtT = 2.4;
  caughtAt = A.isleAt(A.player.x, A.player.z);
  $('#fade').classList.add('on');
  audio.play('fail');
}

/* ---------- camera ---------- */
const cam = { yaw: 0, pitch: 0.3, dist: 5.6, lastLook: -9, ty: 0, init: false };
const _t = new THREE.Vector3(), _w = new THREE.Vector3();
function updateCamera(dt) {
  const L = input.takeLook();
  if (L.x || L.y) { cam.yaw -= L.x * 0.0028; cam.pitch = clamp(cam.pitch + L.y * 0.0024, -0.4, 1.2); cam.lastLook = t; }
  const P = A.player, v = P.vehicle;
  let tx, ty, tz, dist, h;
  if (v) {
    tx = v.x; ty = v.y; tz = v.z; dist = v.kind === 'boat' ? 9.5 : 10; h = 2.4;
    if (t - cam.lastLook > 1.4 && Math.abs(v.speed) > 1.5) {
      const want = v.speed < -2 ? v.yaw + Math.PI : v.yaw;
      cam.yaw = lerpAngle(cam.yaw, want, dt * 2.4);
      cam.pitch = lerp(cam.pitch, 0.22, dt * 1.2);
    }
  } else { tx = P.x; ty = P.y; tz = P.z; dist = 5.4; h = P.swimming ? 0.9 : 1.55; }
  if (camera.aspect < 1) dist *= 1.3;
  if (input.pressed('cam')) { cam.yaw = v ? v.yaw : P.yaw; cam.pitch = 0.3; }
  cam.dist = lerp(cam.dist, dist, clamp(dt * 3, 0, 1));
  cam.ty = cam.init ? lerp(cam.ty, ty + h, clamp(dt * 12, 0, 1)) : ty + h;
  cam.init = true;
  const yaw = cam.yaw + (input.down('lookback') ? Math.PI : 0);
  _t.set(tx, cam.ty, tz);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  let d = cam.dist;
  const at = dd => _w.set(tx - Math.sin(yaw) * cp * dd, cam.ty + sp * dd, tz - Math.cos(yaw) * cp * dd);
  at(d);
  // pull the camera in when a hill is in the way
  for (let k = 1; k <= 10; k++) {
    const f = k / 10, x = lerp(_t.x, _w.x, f), y = lerp(_t.y, _w.y, f), z = lerp(_t.z, _w.z, f);
    if (W.heightAt(x, z) + 0.45 > y || (k > 1 && W.solidAt(x, y, z))) { d = Math.max(1.2, d * (f - 0.1)); at(d); break; }
  }
  _w.y = Math.max(_w.y, W.heightAt(_w.x, _w.z) + 0.45, WATER + 0.7);   // wave crests reach about 0.5
  camera.position.copy(_w);
  camera.lookAt(_t);
}

/* ---------- menus ---------- */
const menu = $('#menu');
let panelStack = [];
function showPanel(id, push = true) {
  document.querySelectorAll('#menu .panel').forEach(p => { p.hidden = p.id !== id; });
  if (push) panelStack.push(id);
  menu.classList.toggle('clear', id === 'p-title');
  menu.scrollTop = 0;
  const first = $(`#${id} .btn, #${id} button`);
  if (first && !input.isTouch) first.focus({ preventScroll: true });
  if (id === 'p-set') syncSettings();
  if (id === 'p-pause') fillPause();
  if (id === 'p-title') fillTitle();
}
function back() { panelStack.pop(); showPanel(panelStack[panelStack.length - 1] || (state === 'title' ? 'p-title' : 'p-pause'), false); }
menu.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  audio.resume();
  if (b.dataset.panel) showPanel(b.dataset.panel);
  if ('back' in b.dataset) back();
});
function fillTitle() {
  const any = save.done.length || save.idols.length || save.points;
  $('#b-play').textContent = any ? 'Continue' : 'Play';
  $('#t-progress').textContent = any ? `${save.done.length} of ${ALL_MISSIONS.length} missions · ${save.idols.length} of ${M.idols.length} idols · ${save.points} points` : '';
}
function fillPause() {
  const next = M.next, act = M.active;
  $('#b-abandon').hidden = !act;
  $('#mlist').innerHTML = MISSIONS.map(m => {
    const done = save.done.includes(m.id), isNext = next && next.id === m.id;
    const on = act && act.def.id === m.id;
    return `<li class="${done ? 'done' : isNext ? 'next' : 'locked'}"><span>${m.name} <small>· ${done ? 'done' : on ? 'in progress' : isNext ? 'start ' + m.where : 'later'}</small></span></li>`;
  }).join('') + ISLE_MISSIONS.map(m => {
    const done = save.done.includes(m.id), on = act && act.def.id === m.id, first = m.after && ISLE_MISSIONS.find(o => o.id === m.after);
    const locked = first && !save.done.includes(first.id);
    return `<li class="${done ? 'done' : locked ? 'locked' : 'next'}"><span>${m.name} <small>· ${done ? 'done' : on ? 'in progress' : locked ? 'after ' + first.name : 'start at ' + m.where}</small></span></li>`;
  }).join('') + `<li class="${save.idols.length >= M.idols.length ? 'done' : ''}"><span>Golden idols <small>· ${save.idols.length} of ${M.idols.length} found</small></span></li>`;
}
function syncSettings() {
  document.querySelectorAll('#s-quality button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === S.quality)));
  document.querySelectorAll('#s-sound button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.v === 'on') === S.sound)));
  $('#s-sens').value = S.sens;
  $('#s-invert').checked = S.invert;
  $('#s-reset').textContent = 'Start over';
}
$('#s-quality').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.quality = b.dataset.v; applyQuality(); persist(); syncSettings(); });
$('#s-sound').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.sound = b.dataset.v === 'on'; audio.setEnabled(S.sound); persist(); syncSettings(); });
$('#s-sens').addEventListener('input', e => { S.sens = +e.target.value; input.setSettings(S); persist(); });
$('#s-invert').addEventListener('change', e => { S.invert = e.target.checked; input.setSettings(S); persist(); });
$('#s-reset').addEventListener('click', e => {
  const b = e.currentTarget;
  if (b.textContent !== 'Tap again to erase') { b.textContent = 'Tap again to erase'; return; }
  erasing = true;
  try { localStorage.setItem(KEY, JSON.stringify({ done: [], idols: [], points: 0, settings: S })); } catch { /* ignore */ }
  location.reload();
});
$('#b-play').addEventListener('click', () => play());
$('#b-resume').addEventListener('click', () => resume());
// the big map frees the mouse so its buttons can be clicked, and takes it back when it closes
function setMap(on) {
  hud.showMap(on);
  if (on) document.exitPointerLock?.();
  else if (state === 'play') input.lock();
}
$('#b-map').addEventListener('click', () => { resume(); setMap(true); });
$('#b-title').addEventListener('click', () => { persist(); toTitle(); });
$('#b-abandon').addEventListener('click', () => { M.abandon(); resume(); });
$('#bm-close').addEventListener('click', () => setMap(false));

function play() {
  audio.resume();
  menu.classList.add('off');
  hud.show(true);
  $('#touch').hidden = !input.isTouch;
  state = 'play';
  input.enable(true);
  input.lock();
  cam.init = false;
  if (!play.once) {
    play.once = true;
    cam.yaw = A.player.yaw;
    const next = M.next;
    hud.banner('Emerald Wilds', next ? `Walk into the yellow beam to start “${next.name}”.` : 'Explore the island and find the golden idols.');
  }
}
function pause() {
  if (state !== 'play') return;
  state = 'pause';
  input.enable(false);
  hud.showMap(false);
  menu.classList.remove('off');
  panelStack = [];
  showPanel('p-pause');
  persist();
}
function resume() {
  menu.classList.add('off');
  state = 'play';
  input.enable(true);
  input.lock();
}
function toTitle() {
  state = 'title';
  input.enable(false);
  hud.show(false);
  hud.showMap(false);
  $('#touch').hidden = true;
  menu.classList.remove('off');
  panelStack = [];
  showPanel('p-title');
}
input.onUnlock = () => { if (state === 'play' && !hud.mapOpen) pause(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('keydown', e => {
  if (state === 'pause' && (e.code === 'Escape' || e.code === 'KeyP') && panelStack.length <= 1) { e.preventDefault(); resume(); }
  else if (state !== 'play' && e.code === 'Escape' && panelStack.length > 1) back();
});

/* ---------- using things ---------- */
function currentUse() {
  const P = A.player;
  if (P.vehicle) return Math.abs(P.vehicle.speed) < 7 ? { label: P.vehicle.kind === 'boat' ? 'get out of the boat' : 'get out', act: () => A.exitVehicle() } : null;
  let best = null, bd = 1e9;
  for (const it of M.interactions()) {
    const d = Math.hypot(it.x - P.x, it.z - P.z);
    if (d < it.r && Math.abs(P.y - it.y) < 2.6 && d < bd) { bd = d; best = it; }
  }
  if (best) return { label: best.label, act: () => best.act() };
  const v = A.nearestVehicle();
  if (v) return { label: v.kind === 'boat' ? 'take the boat' : 'drive the jeep', act: () => A.enterVehicle(v) };
  return null;
}

/* ---------- start up ---------- */
async function start() {
  await new Promise(r => setTimeout(r, 30));
  W = buildWorld(scene, { shadows: S.quality === 'high' });
  A = createActors(scene, W, game);
  M = createMissions(scene, W, A, game);
  hud = createHud(W);
  applyQuality();
  // warm up shaders so the first frame of play doesn't stutter
  camera.position.set(-200, 60, 260);
  camera.lookAt(-250, 15, 205);
  W.update(0.016, { x: -250, y: 15, z: 205 }, camera.position);
  renderer.compile(scene, camera);
  window.__jungle = { W, A, M, game, cam, input, camera, renderer, scene, save, tick: dt => tick(dt), render: () => renderer.render(scene, camera), get state() { return state; } };
  toTitle();
  requestAnimationFrame(frame);
}

function hudState(use) {
  return {
    points: save.points, idolCount: save.idols.length, idols: M.idols, alert: A.alert, player: A.player, ui: M.ui, prompt: use?.label,
    touch: input.isTouch, camYaw: cam.yaw, jeeps: A.jeeps, boats: A.boats, poJeeps: A.poJeeps, foot: A.foot, targets: M.ui.targets, mission: !!M.active,
  };
}
addEventListener('pagehide', persist);

let last = performance.now(), slow = 0, lastErr = '';
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  // one bad frame must not freeze the picture or the controls: carry on, and report each new problem once
  try { tick(dt); } catch (err) { input.endFrame(); report(err); }
  try { renderer.render(scene, camera); } catch (err) { report(err); }
}
function report(err) {
  const k = String(err?.stack || err);
  if (k !== lastErr) { lastErr = k; console.error(err); }
}

/* ---------- if the phone takes the 3D graphics away ---------- */
let lostTimer = 0;
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();   // ask for them back
  pause();
  persist();
  clearTimeout(lostTimer);
  lostTimer = setTimeout(() => { menu.classList.remove('off'); panelStack = []; showPanel('p-lost'); }, 2500);
});
canvas.addEventListener('webglcontextrestored', () => {
  clearTimeout(lostTimer);
  applyQuality();
  if (!$('#p-lost').hidden) { panelStack = []; showPanel(state === 'title' ? 'p-title' : 'p-pause'); }
});
$('#b-reload').addEventListener('click', () => { persist(); location.reload(); });
function tick(dt) {
  if (state === 'play') {
    t += dt;
    if (input.pressed('pause')) { pause(); input.endFrame(); return; }
    if (input.pressed('map')) setMap(!hud.mapOpen);
    // the island waits while the big map is open
    if (hud.mapOpen) { hud.update(0, hudState(null)); input.takeLook(); input.endFrame(); return; }
    if (input.pressed('horn') && A.player.vehicle) audio.play('horn');
    const use = caughtT > 0 ? null : currentUse();
    if (use && input.pressed('use')) use.act();
    A.update(dt, input, cam.yaw, t);
    M.update(dt, t);
    if (caughtT > 0) {
      const was = caughtT;
      caughtT -= dt;
      if (was > 1.2 && caughtT <= 1.2) {
        M.caught(caughtAt || !['tackle', 'hit', 'ram'].includes(caughtWhy) ? 'You fainted.' : null);
        A.respawnPlayer(caughtAt ? caughtAt.respawn : W.markers.respawn);
        game.addPoints(-50);
        cam.yaw = A.player.yaw; cam.init = false;
        persist();
      }
      if (caughtT <= 0) {
        $('#fade').classList.remove('on');
        if (caughtAt) hud.banner('You fainted!', `A ranger carried you back to the ${caughtAt.name} dock. −50 points`, 'bad');
        else if (caughtWhy === 'tackle' || caughtWhy === 'hit' || caughtWhy === 'ram') hud.banner('Caught!', 'The poachers left you at the Ranger Base. −50 points', 'bad');
        else hud.banner('You fainted!', 'The rangers carried you back to the Ranger Base. −50 points', 'bad');
      }
    }
    updateCamera(dt);
    W.update(dt, A.player, camera.position);
    const P = A.player;
    hud.update(dt, hudState(use));
    audio.update(dt, { vehicle: P.vehicle, swimming: P.swimming, inJungle: !A.isleAt(P.x, P.z) && W.roadInfo(P.x, P.z).d > 12 });
    // drop to low quality on its own if frames are slow
    if (S.quality === 'high') {
      slow = dt > 0.042 ? slow + dt : Math.max(0, slow - dt * 0.5);
      if (slow > 4) { S.quality = 'low'; applyQuality(); persist(); hud.toast('Switched to low graphics so the game runs smoother.'); slow = 0; }
    }
  } else if (state === 'title') {
    t += dt;
    const a = t * 0.045, cx = 60, cz = 70;
    camera.position.set(cx + Math.cos(a) * 150, 70, cz + Math.sin(a) * 150);
    camera.lookAt(cx, 6, cz);
    W.update(dt, { x: cx + Math.cos(a) * 60, y: 10, z: cz + Math.sin(a) * 60 }, camera.position);
  }
  input.endFrame();
}

start().catch(err => {
  console.error(err);
  $('#p-load').hidden = true;
  $('#p-error').hidden = false;
  $('#err-msg').textContent = 'Something went wrong while building the island: ' + (err?.message || err);
});
