/* =============================================================
   Time Pass Arcade: the shell.
   Each game file calls Arcade.add({...}) with its details and a
   create(api) function. This file draws the hub, routes on the
   URL hash (#orbit, #brick ...), and gives every game the same
   toolkit: canvas, loop, HUD, overlay, sounds, saved bests.
   ============================================================= */
'use strict';

const Arcade = (() => {
  const $ = s => document.querySelector(s);
  const games = [];

  /* ---------- saved data (this browser only) ---------- */
  const KEY = 'time-pass-arcade';
  const fresh = () => ({ best: {}, plays: {}, secs: {}, extra: {}, last: '', muted: false });
  let data = fresh();
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k in data) if (d && d[k] != null && typeof d[k] === typeof data[k]) data[k] = d[k];
  } catch (e) { /* storage blocked: play without saving */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} };

  /* ---------- formatting ---------- */
  const num = n => Math.round(+n || 0).toLocaleString('en');
  const clock = s => { s = Math.max(0, Math.round(+s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const span = s => {
    s = Math.round(+s || 0);
    if (s < 60) return s + ' s';
    const m = Math.floor(s / 60);
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  };

  /* ---------- sound: tiny synth blips, no files ---------- */
  let ac = null;
  function audio() {
    if (data.muted) return null;
    if (!ac) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { ac = new C(); } catch (e) { return null; }
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  function tone(f, dur, { type = 'square', vol = .04, to = 0, at = 0 } = {}) {
    const a = audio();
    if (!a || a.state !== 'running') return;
    const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + .02);
  }
  const sfx = {
    tap: () => tone(520, .05, { vol: .03 }),
    hit: () => tone(240, .08, { vol: .035, to: 170 }),
    pick: () => { tone(784, .08, { type: 'triangle', vol: .07 }); tone(1175, .1, { type: 'triangle', vol: .06, at: .06 }); },
    merge: (n = 1) => tone(260 + n * 55, .1, { type: 'triangle', vol: .07 }),
    drop: () => tone(330, .1, { type: 'sine', vol: .09, to: 160 }),
    bad: () => tone(160, .3, { type: 'sawtooth', vol: .05, to: 55 }),
    over: () => [440, 349, 262, 196].forEach((f, i) => tone(f, .18, { type: 'triangle', vol: .07, at: i * .13 })),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .16, { type: 'triangle', vol: .07, at: i * .1 })),
  };

  /* ---------- registry ---------- */
  function add(g) {
    games.push(Object.assign({ label: 'Score', bestLabel: 'Best', fmt: num, lower: false, realtime: false, ar: 1, letters: false, retro: false }, g));
  }

  /* ---------- old-phone keypad: 2 4 6 8 are arrows, 5 is select ---------- */
  const DIR = { 2: 'up', up: 'up', 8: 'down', down: 'down', 4: 'left', left: 'left', 6: 'right', right: 'right' };
  const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', ' ': 'ok', Backspace: 'back', Delete: 'back',
                   w: 'up', a: 'left', s: 'down', d: 'right', W: 'up', A: 'left', S: 'down', D: 'right', '*': '*', '#': '#' };
  const keyName = e => (/^[0-9]$/.test(e.key) ? e.key : KEYMAP[e.key] || null);
  const KEYPAD = [['1', ''], ['2', 'abc'], ['3', 'def'], ['4', 'ghi'], ['5', 'jkl'], ['6', 'mno'], ['7', 'pqrs'], ['8', 'tuv'], ['9', 'wxyz'], ['*', '+'], ['0', ''], ['#', '']];
  const KEYHINT = { 2: [0, 'up'], 4: [-90, 'left'], 6: [90, 'right'], 8: [180, 'down'] };

  /* ---------- state ---------- */
  let el = {}, cur = null, filter = 'All', overlayOn = false, primary = null, hubY = 0, ticks = 0;

  /* ---------- overlay (inside the game's housing) ---------- */
  function showOverlay({ title, text = '', big = '', buttons = [] }) {
    el.ov.innerHTML = (big ? `<p class="ov-big">${big}</p>` : '') + `<h2>${title}</h2>` + (text ? `<p>${text}</p>` : '') + '<div class="ov-btns"></div>';
    const box = el.ov.querySelector('.ov-btns');
    primary = null;
    buttons.forEach((b, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ' + (i ? 'btn-ghost' : 'btn-sun');
      btn.textContent = b.label;
      btn.addEventListener('click', () => b.fn());
      box.append(btn);
      if (!i) primary = b.fn;
    });
    el.ov.hidden = false;
    overlayOn = true;
    const a = document.activeElement;
    if (a && a !== document.body && !el.ov.contains(a) && a.blur) a.blur();
  }
  function hideOverlay() { el.ov.hidden = true; el.ov.innerHTML = ''; overlayOn = false; primary = null; }

  /* ---------- the toolkit every game gets ---------- */
  function makeApi(g) {
    const offs = [], timers = [];
    let raf = 0, alive = true, paused = false, running = false, lcd = null, padFn = null;
    const held = new Set();

    const api = {
      again: false,
      screen: el.screen,
      pad: el.pad,
      sfx,
      fmt: { num, clock },
      get alive() { return alive; },
      get paused() { return paused; },
      get running() { return running; },

      on(target, ev, fn, opt) { target.addEventListener(ev, fn, opt); offs.push(() => target.removeEventListener(ev, fn, opt)); },
      after(ms, fn) { const t = setTimeout(() => { if (alive) fn(); }, ms); timers.push(t); return t; },
      every(ms, fn) { const t = setInterval(() => { if (alive && !paused) fn(); }, ms); timers.push(t); return t; },

      canvas(w, h) {
        const cv = document.createElement('canvas');
        const k = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
        cv.width = Math.round(w * k);
        cv.height = Math.round(h * k);
        cv.className = 'cv';
        el.play.style.setProperty('--ar', w / h);
        el.screen.append(cv);
        const ctx = cv.getContext('2d');
        ctx.setTransform(k, 0, 0, k, 0, 0);
        const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * w / r.width, y: (e.clientY - r.top) * h / r.height }; };
        return { cv, ctx, w, h, pos };
      },
      loop(fn) {
        let last = performance.now();
        const step = t => {
          if (!alive) return;
          const dt = Math.min(.05, Math.max(0, (t - last) / 1000));
          last = t;
          if (!paused) { fn(dt); if (lcd) lcd.render(dt); }
          raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      },

      // old-phone games: a 120 x 80 green LCD and the keypad
      lcd(opts) {
        const cv = document.createElement('canvas');
        cv.className = 'lcd';
        el.screen.append(cv);
        lcd = new RetroLCD(cv, opts);
        el.play.style.setProperty('--ar', lcd.w / lcd.h);
        lcd.fit();
        if ('ResizeObserver' in window) {
          const ro = new ResizeObserver(() => { lcd.fit(); lcd.render(0); });
          ro.observe(cv);
          offs.push(() => ro.disconnect());
        }
        return lcd;
      },
      onPad(fn) { padFn = fn; },
      held(name) {
        for (const k of held) if (DIR[k] === name || (name === 'fire' && (k === '5' || k === 'ok'))) return true;
        return false;
      },
      dir: k => DIR[k] || null,
      isFire: k => k === '5' || k === 'ok',
      press(k) { if (paused) return; held.add(k); if (padFn) padFn(k); },
      release(k) { held.delete(k); },
      releaseAll() { held.clear(); },

      begin() {
        running = true;
        data.plays[g.id] = (data.plays[g.id] || 0) + 1;
        save();
        el.pause.disabled = false;
      },
      score(n) { api.stat('score', g.label, g.fmt(n)); },
      stat(key, label, val) {
        let s = el.hud.querySelector(`[data-k="${key}"]`);
        if (!s) {
          s = document.createElement('div');
          s.className = 'stat';
          s.dataset.k = key;
          s.innerHTML = '<span></span><b></b>';
          el.hud.append(s);
        }
        s.firstChild.textContent = label;
        s.lastChild.textContent = val;
      },
      best: () => data.best[g.id],
      saved() { return data.extra[g.id] || (data.extra[g.id] = {}); },
      persist: save,

      overlay: showOverlay,
      hide: hideOverlay,
      restart: () => start(g, true),

      over(score, o = {}) {
        running = false;
        el.pause.disabled = true;
        let note = '';
        if (o.save !== false && Number.isFinite(score) && score > 0) {
          const b = data.best[g.id];
          if (b == null || (g.lower ? score < b : score > b)) {
            data.best[g.id] = score;
            save();
            note = b == null ? 'First record set.' : 'New best!';
          }
        }
        showBest();
        (note === 'New best!' ? sfx.win : o.quiet ? () => {} : sfx.over)();
        showOverlay({
          big: o.big != null ? o.big : g.label + ' ' + g.fmt(score),
          title: o.title || 'Game over',
          text: [note && `<strong>${note}</strong>`, o.text].filter(Boolean).join(' '),
          buttons: [{ label: 'Play again', fn: () => start(g, true) }, { label: 'All games', fn: () => { location.hash = 'games'; } }],
        });
      },

      setPause(v) {
        if (!g.realtime || !running || v === paused) return;
        paused = v;
        el.pause.querySelector('.lbl').textContent = v ? 'Resume' : 'Pause';
        el.pause.setAttribute('aria-label', v ? 'Resume' : 'Pause');
        if (v) showOverlay({ title: 'Paused', text: g.retro ? 'Press 5, Space or Enter to carry on.' : 'Press Space or Enter to carry on.', buttons: [{ label: 'Resume', fn: () => api.setPause(false) }, { label: 'Restart', fn: () => start(g, true) }] });
        else hideOverlay();
      },
      autoPause() { if (running && g.realtime && !paused) api.setPause(true); },

      destroy() {
        alive = false;
        cancelAnimationFrame(raf);
        offs.forEach(f => f());
        timers.forEach(t => { clearTimeout(t); clearInterval(t); });
      },
    };
    return api;
  }

  function showBest() {
    if (!cur) return;
    const b = data.best[cur.g.id];
    cur.api.stat('best', 'Best', b == null ? '–' : cur.g.fmt(b));
  }

  /* ---------- game view ---------- */
  function start(g, again) {
    if (cur) cur.api.destroy();
    el.screen.innerHTML = '';
    el.pad.innerHTML = '';
    el.hud.innerHTML = '';
    hideOverlay();
    el.pause.disabled = true;
    el.pause.querySelector('.lbl').textContent = 'Pause';
    el.play.style.setProperty('--ar', g.ar);
    const api = makeApi(g);
    api.again = !!again;
    cur = { g, api };
    if (g.retro) {
      api.on(window, 'keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        if (t && t.closest && t.closest('button, a, input, textarea, select')) return;
        const k = keyName(e);
        if (!k) return;
        e.preventDefault();
        if (!e.repeat) api.press(k);
      });
      api.on(window, 'keyup', e => { const k = keyName(e); if (k) api.release(k); });
      api.on(window, 'blur', api.releaseAll);
    }
    api.score(0);
    showBest();
    try { g.create(api); }
    catch (err) {
      console.error(err);
      showOverlay({ title: 'This game did not load', text: 'Try another one from the list.', buttons: [{ label: 'All games', fn: () => { location.hash = 'games'; } }] });
    }
  }

  function open(g) {
    if (!cur) hubY = window.scrollY;
    el.hub.hidden = true;
    el.play.hidden = false;
    attract.stop();
    pocketDemo.stop();
    document.title = g.title + ' · Time Pass Arcade';
    el.name.textContent = g.title;
    el.cat.textContent = g.cat;
    el.how.innerHTML = g.howto.map(h => `<li>${h}</li>`).join('');
    el.play.style.setProperty('--gc', g.color);
    el.play.classList.toggle('retro', g.retro);
    el.keypad.hidden = !g.retro;
    el.pause.hidden = !g.realtime;
    data.last = g.id;
    save();
    window.scrollTo(0, 0);
    start(g, false);
  }

  function close() {
    if (cur) { cur.api.destroy(); cur = null; save(); }
    hideOverlay();
  }

  function route() {
    const id = decodeURIComponent(location.hash.slice(1));
    const g = games.find(x => x.id === id);
    if (g) return open(g);
    const was = !!cur;
    close();
    el.play.hidden = true;
    el.hub.hidden = false;
    document.title = 'Time Pass Arcade';
    renderHub();
    attract.start();
    pocketDemo.start();
    const t = id && document.getElementById(id);
    if (t && el.hub.contains(t)) t.scrollIntoView();
    else if (was) window.scrollTo(0, hubY);
  }

  /* ---------- hub ---------- */
  function renderHub() {
    el.chips.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === filter)));
    el.grid.innerHTML = games.filter(g => !g.retro && (filter === 'All' || g.cat === filter)).map(g => {
      const b = data.best[g.id];
      const best = b == null ? '<span class="best none">Not played yet</span>' : `<span class="best">${g.bestLabel} ${g.fmt(b)}</span>`;
      return `<a class="card" href="#${g.id}" style="--gc:${g.color}">
        <div class="thumb">${g.art}</div>
        <div class="cbody">
          <h3>${g.title}</h3>
          <p class="meta">${g.cat} · ${g.ctl}</p>
          <p>${g.blurb}</p>
          <div class="cfoot">${best}<span class="play-tag">Play</span></div>
        </div></a>`;
    }).join('');

    const retro = games.filter(g => g.retro);
    el.pk.innerHTML = retro.map(g => {
      const b = data.best[g.id];
      return `<a class="pk-card" href="#${g.id}" style="--gc:${g.color}">
        <span class="pk-bezel"><canvas class="pk-thumb" data-id="${g.id}"></canvas></span>
        <span class="pk-body"><h3>${g.title}</h3><span class="meta">${g.ctl}</span><span class="pk-blurb">${g.blurb}</span>
        <span class="best${b == null ? ' none' : ''}">${b == null ? 'Not played yet' : g.bestLabel + ' ' + g.fmt(b)}</span></span></a>`;
    }).join('');
    el.pk.querySelectorAll('.pk-thumb').forEach(cv => {
      const g = games.find(x => x.id === cv.dataset.id), l = new RetroLCD(cv, { s: 4, ghost: false });
      l.fit();
      try { if (g.thumb) g.thumb(l); } catch (err) { console.error(err); }
      l.render(0);
    });

    const rows = games.map(g => ({ g, n: +data.plays[g.id] || 0, s: +data.secs[g.id] || 0 }));
    const plays = rows.reduce((a, r) => a + r.n, 0);
    const secs = rows.reduce((a, r) => a + r.s, 0);
    const tried = rows.filter(r => r.n).length;
    rows.sort((a, b) => b.s - a.s);
    const fav = rows[0] && rows[0].s >= 10 ? rows[0].g.title : '–';
    el.figs.innerHTML = [
      [span(secs), 'of time passed in the games'],
      [num(plays), plays === 1 ? 'game started' : 'games started'],
      [tried + ' of ' + games.length, 'games tried'],
      [fav, 'where most of the time went'],
    ].map(([b, s]) => `<div class="fig"><b>${b}</b><span>${s}</span></div>`).join('');

    const max = Math.max(1, rows[0] ? rows[0].s : 1);
    el.bars.innerHTML = secs
      ? '<h3>Time spent in each game</h3>' + rows.map(r => `<div class="row"><span>${r.g.title}</span><div class="bar"><i style="width:${(r.s / max * 100).toFixed(1)}%"></i></div><span>${r.s ? span(r.s) : '–'}</span></div>`).join('')
      : '<p class="empty">Play anything and your numbers show up here.</p>';

    el.reset.innerHTML = secs || plays || Object.keys(data.best).length
      ? '<button class="btn btn-line" type="button" data-a="ask">Clear my scores and times</button>' : '';

    const wl = document.getElementById('wl-prog');
    if (wl) {
      let w = null;
      try { w = JSON.parse(localStorage.getItem('emerald-wilds-v1')); } catch (err) { w = null; }
      wl.textContent = w && Array.isArray(w.done) && (w.done.length || (w.idols || []).length) ? `${w.done.length} of 13 missions · ${(w.idols || []).length} of 40 idols` : '';
    }

    const last = games.find(g => g.id === data.last);
    el.resume.hidden = !last;
    if (last) el.resume.innerHTML = `Last played: <a href="#${last.id}">${last.title}</a>`;
  }

  /* ---------- keyboard: overlay, pause ---------- */
  function onKey(e) {
    if (!cur) return;
    if (overlayOn) {
      if (e.key === 'Tab') return;
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === ' ') {
        const t = e.target;
        if (t && t.closest && t.closest('#ov') && t.matches('button')) return;
        e.preventDefault();
        if (!e.repeat && primary) primary();
      }
      return;
    }
    const pauseKey = e.key === 'Escape' || (!cur.g.letters && (e.key === 'p' || e.key === 'P'));
    if (pauseKey && cur.g.realtime && cur.api.running) {
      e.preventDefault();
      e.stopPropagation();
      cur.api.setPause(true);
    }
  }

  function syncMute() {
    el.mute.classList.toggle('off', data.muted);
    el.mute.querySelector('.w').style.display = data.muted ? 'none' : '';
    el.mute.querySelector('.x').style.display = data.muted ? '' : 'none';
    el.mute.querySelector('.lbl').textContent = data.muted ? 'Sound off' : 'Sound on';
    el.mute.setAttribute('aria-label', data.muted ? 'Sound is off, turn on' : 'Sound is on, turn off');
  }

  function tick() {
    if (!cur || document.hidden || cur.api.paused) return;
    data.secs[cur.g.id] = (data.secs[cur.g.id] || 0) + 1;
    if (++ticks % 5 === 0) save();
  }

  /* ---------- cabinet demo on the hub: a little self-playing Orbit ---------- */
  const attract = (() => {
    let cv, ctx, raf = 0, running = false, visible = true, io;
    const W = 166, H = 146, C = { x: 83, y: 80 }, R = [27, 46], TAU = Math.PI * 2;
    const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let a = -1.6, ri = 1, r = R[1], rocks = [], score = 0, t = 0, last = 0, next = 1;
    const stars = Array.from({ length: 26 }, () => ({ x: Math.random() * W, y: Math.random() * H, p: Math.random() * TAU }));
    const diff = (x, y) => { let d = (x - y) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

    function update(dt) {
      t += dt;
      a += 1.7 * dt;
      score += dt * 4;
      next -= dt;
      if (next <= 0) {
        const ring = Math.random() < .5 ? 0 : 1, at = a + 1.6 + Math.random() * 2.4;
        if (!rocks.some(o => Math.abs(diff(o.a, at)) < .9)) rocks.push({ ri: ring, a: at, t: 0 });
        next = .6 + Math.random() * .7;
      }
      rocks.forEach(o => { o.t += dt; });
      rocks = rocks.filter(o => o.t < 5);
      // autopilot: hop when a rock is close ahead on this ring
      if (rocks.some(o => o.ri === ri && diff(o.a, a) > 0 && diff(o.a, a) < .75)) ri = 1 - ri;
      r += (R[ri] - r) * Math.min(1, dt * 14);
    }
    function draw() {
      ctx.fillStyle = '#17112b';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff6ea';
      stars.forEach(s => { ctx.globalAlpha = .3 + .3 * Math.sin(t * 2 + s.p); ctx.fillRect(s.x, s.y, 1, 1); });
      ctx.globalAlpha = 1;
      ctx.setLineDash([2, 4]);
      ctx.lineWidth = 1;
      R.forEach((rr, i) => { ctx.strokeStyle = i === ri ? 'rgba(255,246,234,.45)' : 'rgba(255,246,234,.18)'; ctx.beginPath(); ctx.arc(C.x, C.y, rr, 0, TAU); ctx.stroke(); });
      ctx.setLineDash([]);
      const g = ctx.createLinearGradient(C.x - 14, C.y - 14, C.x + 14, C.y + 14);
      g.addColorStop(0, '#ffd23f'); g.addColorStop(1, '#ff5b3a');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(C.x, C.y, 14, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1d1530';
      ctx.beginPath(); ctx.arc(C.x - 4, C.y - 1, 1.8, 0, TAU); ctx.arc(C.x + 4, C.y - 1, 1.8, 0, TAU); ctx.fill();
      rocks.forEach(o => {
        const x = C.x + Math.cos(o.a) * R[o.ri], y = C.y + Math.sin(o.a) * R[o.ri];
        ctx.globalAlpha = Math.min(1, o.t * 3, (5 - o.t) * 2);
        ctx.fillStyle = '#a99ccc';
        ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      });
      const sx = C.x + Math.cos(a) * r, sy = C.y + Math.sin(a) * r;
      ctx.fillStyle = '#ffd23f';
      for (let i = 1; i < 7; i++) {
        const b = a - i * .07, rr = r;
        ctx.globalAlpha = .5 - i * .07;
        ctx.beginPath(); ctx.arc(C.x + Math.cos(b) * rr, C.y + Math.sin(b) * rr, 3 - i * .3, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff6ea';
      ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, TAU); ctx.fill();
      ctx.font = '9px Bungee, "Arial Black", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffd23f';
      ctx.fillText('SCORE ' + String(Math.floor(score)).padStart(4, '0'), 7, 14);
      ctx.textAlign = 'center';
      if (Math.floor(t * 1.6) % 2 === 0) { ctx.fillStyle = '#fff6ea'; ctx.fillText('PRESS START', W / 2, H - 8); }
    }
    function frame(now) {
      if (!running) return;
      const dt = Math.min(.05, (now - last) / 1000 || 0);
      last = now;
      if (visible) { update(dt); draw(); }
      raf = requestAnimationFrame(frame);
    }
    return {
      init() {
        cv = $('#attract');
        if (!cv) return;
        ctx = cv.getContext('2d');
        ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
        if ('IntersectionObserver' in window) {
          io = new IntersectionObserver(es => { visible = es[0].isIntersecting; });
          io.observe(cv);
        }
        update(.5); draw();
      },
      start() {
        if (!ctx || running || still) return;
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      },
      stop() { running = false; cancelAnimationFrame(raf); },
    };
  })();

  /* ---------- the phone on the hub: a comet that plays itself on the LCD ---------- */
  const pocketDemo = (() => {
    const CW = 30, CH = 18, DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lcd, raf = 0, running = false, visible = true, last = 0, acc = 0, body, dir, food, score, wait = 0;
    const wrap = (v, n) => (v + n) % n;
    const free = (x, y) => !body.some((b, i) => i < body.length - 1 && b.x === x && b.y === y);
    const dist = (a, b) => { const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y); return Math.min(dx, CW - dx) + Math.min(dy, CH - dy); };
    function place() { do food = { x: Math.floor(Math.random() * CW), y: Math.floor(Math.random() * CH) }; while (body.some(b => b.x === food.x && b.y === food.y)); }
    function reset() { body = [{ x: 9, y: 9 }, { x: 8, y: 9 }, { x: 7, y: 9 }, { x: 6, y: 9 }]; dir = DIRS[0]; score = 0; place(); }
    function step() {
      if (wait > 0) { wait--; if (!wait) reset(); return; }
      const h = body[0];
      let bestD = null, bestS = -1e9;
      for (const d of DIRS) {
        if (d[0] === -dir[0] && d[1] === -dir[1]) continue;
        const n = { x: wrap(h.x + d[0], CW), y: wrap(h.y + d[1], CH) };
        if (!free(n.x, n.y)) continue;
        let room = 0;
        for (const e of DIRS) if (free(wrap(n.x + e[0], CW), wrap(n.y + e[1], CH))) room++;
        const sc = -dist(n, food) * 2 + room + (d === dir ? .5 : 0) + Math.random() * .3;
        if (sc > bestS) { bestS = sc; bestD = d; }
      }
      if (!bestD) { wait = 14; return; }
      dir = bestD;
      const n = { x: wrap(h.x + dir[0], CW), y: wrap(h.y + dir[1], CH) };
      body.unshift(n);
      if (n.x === food.x && n.y === food.y) { score += 10; place(); if (body.length > 60) wait = 14; }
      else body.pop();
    }
    function draw() {
      lcd.clear();
      lcd.text(String(score).padStart(4, '0'), 2, 1);
      lcd.text('POCKET', 118, 1, { align: 'right' });
      lcd.rect(0, 7, 120, 1);
      if (wait && wait % 4 < 2) return;
      body.forEach((b, i) => {
        lcd.rect(b.x * 4, 8 + b.y * 4, 3, 3);
        const nx = body[i + 1];
        if (nx && Math.abs(nx.x - b.x) + Math.abs(nx.y - b.y) === 1) lcd.rect(Math.min(b.x, nx.x) * 4 + (nx.x !== b.x ? 3 : 0), 8 + Math.min(b.y, nx.y) * 4 + (nx.y !== b.y ? 3 : 0), nx.x !== b.x ? 1 : 3, nx.y !== b.y ? 1 : 3);
      });
      const f = food;
      lcd.px(f.x * 4 + 1, 8 + f.y * 4); lcd.rect(f.x * 4, 9 + f.y * 4, 3, 1); lcd.px(f.x * 4 + 1, 10 + f.y * 4);
    }
    function frame(t) {
      if (!running) return;
      const dt = Math.min(.05, (t - last) / 1000);
      last = t;
      if (visible) {
        acc += dt;
        while (acc > .09) { acc -= .09; step(); }
        draw();
        lcd.render(dt);
      }
      raf = requestAnimationFrame(frame);
    }
    return {
      init() {
        const cv = $('#pocket-demo');
        if (!cv || typeof RetroLCD === 'undefined') return;
        lcd = new RetroLCD(cv, { s: 4 });
        if ('IntersectionObserver' in window) {
          const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; });
          io.observe(cv);
        }
        reset();
        for (let i = 0; i < 40; i++) step();
        draw();
        lcd.render(1);
      },
      start() {
        if (!lcd) return;
        lcd.fit();
        if (still) { draw(); lcd.render(1); }
        if (running || still) return;
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      },
      stop() { running = false; cancelAnimationFrame(raf); },
    };
  })();

  /* ---------- boot ---------- */
  function boot() {
    el = {
      hub: $('#hub'), play: $('#play'), grid: $('#grid'), chips: $('#chips'), figs: $('#figs'), bars: $('#bars'), reset: $('#reset'),
      resume: $('#resume'), hud: $('#hud'), screen: $('#screen'), pad: $('#pad'), ov: $('#ov'), how: $('#howto'),
      name: $('#pname'), cat: $('#pcat'), mute: $('#mute'), pause: $('#pause'), keypad: $('#keypad'), pk: $('#pk-grid'),
    };

    // the phone keypad under the LCD
    el.keypad.innerHTML = KEYPAD.map(([k, l]) => {
      const h = KEYHINT[k];
      const icon = h ? `<svg class="kh" viewBox="0 0 10 10" aria-hidden="true" style="transform:rotate(${h[0]}deg)"><path d="M5 1.5l4 6H1z" fill="currentColor"/></svg>` : k === '5' ? '<svg class="kh" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3" fill="currentColor"/></svg>' : '';
      return `<button type="button" tabindex="-1" data-k="${k}" aria-label="Key ${k}${h ? ', ' + h[1] : k === '5' ? ', select' : ''}"><b>${k}</b><small>${l}</small>${icon}</button>`;
    }).join('');
    const touching = new Map();
    const up = e => {
      const b = touching.get(e.pointerId);
      if (!b) return;
      touching.delete(e.pointerId);
      b.classList.remove('down');
      if (cur) cur.api.release(b.dataset.k);
    };
    el.keypad.addEventListener('pointerdown', e => {
      const b = e.target.closest('[data-k]');
      if (!b || !cur) return;
      e.preventDefault();
      const k = b.dataset.k;
      b.classList.add('down');
      touching.set(e.pointerId, b);
      if (navigator.vibrate) try { navigator.vibrate(8); } catch (err) {}
      if (overlayOn) { if ((k === '5' || k === '#') && primary) primary(); return; }
      cur.api.press(k);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => el.keypad.addEventListener(t, up));
    el.keypad.addEventListener('contextmenu', e => e.preventDefault());

    const cats = ['All', ...new Set(games.filter(g => !g.retro).map(g => g.cat))];
    el.chips.innerHTML = cats.map(c => `<button class="chip" type="button" data-c="${c}" aria-pressed="${c === filter}">${c}</button>`).join('');
    el.chips.addEventListener('click', e => {
      const b = e.target.closest('.chip');
      if (!b) return;
      filter = b.dataset.c;
      renderHub();
    });

    $('#rand').addEventListener('click', () => {
      const pool = games.filter(g => g.id !== data.last);
      location.hash = pool[Math.floor(Math.random() * pool.length)].id;
    });
    $('#back').addEventListener('click', () => { location.hash = 'games'; });
    $('#restart').addEventListener('click', () => { if (cur) start(cur.g, true); });
    el.pause.addEventListener('click', () => { if (cur) cur.api.setPause(!cur.api.paused); });
    el.mute.addEventListener('click', () => {
      data.muted = !data.muted;
      save();
      syncMute();
      if (!data.muted) { audio(); setTimeout(sfx.tap, 30); }
    });

    el.reset.addEventListener('click', e => {
      const a = e.target.closest('button') && e.target.closest('button').dataset.a;
      if (a === 'ask') {
        el.reset.innerHTML = '<span>Clear every best score and all play time?</span><button class="btn btn-ink" type="button" data-a="yes">Yes, clear it</button><button class="btn btn-line" type="button" data-a="no">Keep it</button>';
      } else if (a === 'yes') {
        const muted = data.muted;
        data = fresh();
        data.muted = muted;
        save();
        renderHub();
      } else if (a === 'no') renderHub();
    });

    syncMute();
    window.addEventListener('hashchange', route);
    window.addEventListener('keydown', onKey, true);
    const unlock = () => audio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden && cur) cur.api.autoPause(); else if (document.hidden) save(); });
    window.addEventListener('blur', () => { if (cur) cur.api.autoPause(); });
    window.addEventListener('pagehide', save);
    setInterval(tick, 1000);

    attract.init();
    pocketDemo.init();
    route();
  }

  document.addEventListener('DOMContentLoaded', boot);

  return { add };
})();
