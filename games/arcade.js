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
    games.push(Object.assign({ label: 'Score', bestLabel: 'Best', fmt: num, lower: false, realtime: false, ar: 1, letters: false }, g));
  }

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
    let raf = 0, alive = true, paused = false, running = false;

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
          if (!paused) fn(dt);
          raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      },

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
        if (v) showOverlay({ title: 'Paused', text: 'Press Space or Enter to carry on.', buttons: [{ label: 'Resume', fn: () => api.setPause(false) }, { label: 'Restart', fn: () => start(g, true) }] });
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
    document.title = g.title + ' · Time Pass Arcade';
    el.name.textContent = g.title;
    el.cat.textContent = g.cat;
    el.how.innerHTML = g.howto.map(h => `<li>${h}</li>`).join('');
    el.play.style.setProperty('--gc', g.color);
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
    const t = id && document.getElementById(id);
    if (t && el.hub.contains(t)) t.scrollIntoView();
    else if (was) window.scrollTo(0, hubY);
  }

  /* ---------- hub ---------- */
  function renderHub() {
    el.chips.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === filter)));
    el.grid.innerHTML = games.filter(g => filter === 'All' || g.cat === filter).map(g => {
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

  /* ---------- boot ---------- */
  function boot() {
    el = {
      hub: $('#hub'), play: $('#play'), grid: $('#grid'), chips: $('#chips'), figs: $('#figs'), bars: $('#bars'), reset: $('#reset'),
      resume: $('#resume'), hud: $('#hud'), screen: $('#screen'), pad: $('#pad'), ov: $('#ov'), how: $('#howto'),
      name: $('#pname'), cat: $('#pcat'), mute: $('#mute'), pause: $('#pause'),
    };

    const cats = ['All', ...new Set(games.map(g => g.cat))];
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
    route();
  }

  document.addEventListener('DOMContentLoaded', boot);

  return { add };
})();
