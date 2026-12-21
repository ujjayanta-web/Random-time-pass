/* Brick Storm: paddle, ball, walls of bricks, falling capsules. */
'use strict';

Arcade.add({
  id: 'brick',
  title: 'Brick Storm',
  cat: 'Arcade',
  ctl: 'mouse, touch or keys',
  color: '#e8433f',
  ar: 480 / 640,
  realtime: true,
  blurb: 'Bounce the ball, smash every brick and catch the capsules that fall out. A new wall waits after each one.',
  howto: [
    'Move the paddle with the mouse, a finger, or <kbd>←</kbd> <kbd>→</kbd>.',
    'Click, tap or press <kbd>Space</kbd> to launch the ball.',
    'Capsules: <b>W</b> widens the paddle, <b>M</b> splits the ball, <b>S</b> slows it down, <b>+</b> adds a life.',
    'Grey steel bricks never break. Clear the rest to reach the next wall.',
  ],
  art: `<svg viewBox="0 0 320 200" aria-hidden="true">
    <rect width="320" height="200" fill="#b8302f"/>
    <circle cx="300" cy="190" r="110" fill="#c63a36"/>
    <g>
      ${[0, 1, 2, 3].map(r => [0, 1, 2, 3, 4, 5].map(c => (r === 2 && (c === 1 || c === 4)) ? '' :
        `<rect x="${22 + c * 47}" y="${22 + r * 22}" width="42" height="17" rx="4" fill="${['#ff5b3a', '#ff8a3a', '#ffd23f', '#fff6ea'][r]}"/><rect x="${22 + c * 47}" y="${22 + r * 22}" width="42" height="4" rx="2" fill="#fff" opacity=".35"/>`).join('')).join('')}
    </g>
    <circle cx="186" cy="138" r="7" fill="#fff6ea"/>
    <circle cx="176" cy="146" r="4" fill="#fff6ea" opacity=".35"/><circle cx="169" cy="152" r="2.5" fill="#fff6ea" opacity=".2"/>
    <rect x="128" y="168" width="70" height="12" rx="6" fill="#1d1530"/>
    <rect x="128" y="168" width="70" height="4" rx="2" fill="#5a4a8c"/>
    <g transform="translate(250 120)"><rect x="-16" y="-8" width="32" height="16" rx="8" fill="#7fd3ff"/><text x="0" y="5" text-anchor="middle" font-family="Bungee, sans-serif" font-size="12" fill="#1d1530">M</text></g>
  </svg>`,

  create(api) {
    const { ctx, cv, pos } = api.canvas(480, 640);
    const W = 480, H = 640, COLS = 9, BW = 48, BH = 20, GAP = 4, LEFT = 8, TOP = 96, TAU = Math.PI * 2;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const LEVELS = [
      ['111111111', '111111111', '222222222', '111111111'],
      ['....3....', '...323...', '..32123..', '.3211123.', '321111123'],
      ['2.2.2.2.2', '.1.1.1.1.', '2.2.2.2.2', '.1.1.1.1.', 'x.x.x.x.x'],
      ['333333333', '1.......1', '1.22222.1', '1.2...2.1', '1.22222.1', '1.......1', 'xxx...xxx'],
      ['3x3x3x3x3', '222222222', '111111111', '222222222', '1x1x1x1x1'],
    ];
    const HUE = { 1: '#ffd23f', 2: '#ff8a3a', 3: '#ff4f6d' };
    const CAPS = { W: '#ffd23f', M: '#7fd3ff', S: '#7be0c0', '+': '#ff6fa3' };

    let lvl = 0, lives = 3, score = 0, bricks = [], balls = [], caps = [], parts = [], wideT = 0, slowT = 0, banner = 0, live = false, done = false, t = 0;
    const keys = { l: false, r: false };
    let aim = null;
    const pad = { x: W / 2, y: 604, w: 86, h: 14, squash: 0 };

    function gen() {
      const rows = Math.min(8, 5 + Math.floor((lvl - 5) / 2));
      const out = [];
      for (let r = 0; r < rows; r++) {
        let half = '';
        for (let c = 0; c < 5; c++) {
          const x = Math.random();
          half += x < .16 ? '.' : x < .22 && r > 0 ? 'x' : String(1 + Math.floor(Math.random() * Math.min(3, 1 + lvl / 4)));
        }
        out.push(half + [...half.slice(0, 4)].reverse().join(''));
      }
      return out;
    }
    function build() {
      const rows = lvl < LEVELS.length ? LEVELS[lvl] : gen();
      bricks = [];
      rows.forEach((row, r) => [...row].forEach((ch, c) => {
        if (ch === '.') return;
        const steel = ch === 'x', hp = steel ? 1 : +ch;
        bricks.push({ x: LEFT + c * (BW + GAP), y: TOP + r * (BH + GAP), hp, max: hp, steel, flash: 0 });
      }));
      if (!bricks.some(b => !b.steel)) build();
    }
    function serve() { balls = [{ x: pad.x, y: pad.y - 14, vx: 0, vy: 0, r: 7, stuck: true, trail: [] }]; }
    const speed = () => Math.min(560, 330 + lvl * 22) * (slowT > 0 ? .68 : 1);

    function launch() {
      if (!live || done) return;
      let any = false;
      for (const b of balls) if (b.stuck) {
        const a = rnd(-.35, .35), s = speed();
        b.vx = s * Math.sin(a); b.vy = -s * Math.cos(a); b.stuck = false; any = true;
      }
      if (any) api.sfx.tap();
    }

    function burst(x, y, color, n) {
      for (let i = 0; i < n; i++) {
        const a = rnd(0, TAU), v = rnd(60, 240);
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: rnd(.35, .8), color, s: rnd(2.5, 5) });
      }
    }

    function hitBrick(k) {
      k.flash = .12;
      if (k.steel) { api.sfx.hit(); return; }
      k.hp--;
      if (k.hp <= 0) {
        score += 25 * k.max;
        burst(k.x + BW / 2, k.y + BH / 2, HUE[k.max], 12);
        bricks.splice(bricks.indexOf(k), 1);
        api.sfx.merge(k.max * 2);
        if (Math.random() < .14) caps.push({ x: k.x + BW / 2, y: k.y + BH / 2, k: 'WMS+'[Math.floor(Math.random() * 4)] });
      } else { score += 5; api.sfx.hit(); }
      api.score(score);
    }

    function sub(b, dt) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
      if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }
      if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); }
      if (b.vy > 0 && b.y + b.r >= pad.y - pad.h / 2 && b.y - b.r <= pad.y + pad.h / 2 && Math.abs(b.x - pad.x) <= pad.w / 2 + b.r) {
        const rel = clamp((b.x - pad.x) / (pad.w / 2), -1, 1), ang = rel * 1.05, s = Math.hypot(b.vx, b.vy);
        b.vx = s * Math.sin(ang);
        b.vy = -s * Math.cos(ang);
        b.y = pad.y - pad.h / 2 - b.r;
        pad.squash = .12;
        api.sfx.tap();
      }
      if (b.y - b.r > H) { b.out = true; return; }
      for (const k of bricks) {
        const cx = clamp(b.x, k.x, k.x + BW), cy = clamp(b.y, k.y, k.y + BH), dx = b.x - cx, dy = b.y - cy;
        if (dx * dx + dy * dy > b.r * b.r) continue;
        const ox = (b.x - (k.x + BW / 2)) / (BW / 2 + b.r), oy = (b.y - (k.y + BH / 2)) / (BH / 2 + b.r);
        if (Math.abs(ox) > Math.abs(oy)) {
          const s = ox >= 0 ? 1 : -1;
          b.vx = s * Math.abs(b.vx);
          b.x = s > 0 ? k.x + BW + b.r : k.x - b.r;
        } else {
          const s = oy >= 0 ? 1 : -1;
          b.vy = s * Math.abs(b.vy);
          b.y = s > 0 ? k.y + BH + b.r : k.y - b.r;
        }
        hitBrick(k);
        break;
      }
    }

    function catchCap(c) {
      api.sfx.pick();
      if (c.k === 'W') wideT = 12;
      if (c.k === 'S') slowT = 8;
      if (c.k === '+') { lives = Math.min(5, lives + 1); api.stat('lives', 'Lives', lives); }
      if (c.k === 'M') {
        const moving = balls.filter(b => !b.stuck);
        if (!moving.length) launch();
        balls.filter(b => !b.stuck).slice(0, 3).forEach(b => {
          [-.38, .38].forEach(th => {
            if (balls.length >= 7) return;
            const c2 = Math.cos(th), s2 = Math.sin(th);
            balls.push({ x: b.x, y: b.y, vx: b.vx * c2 - b.vy * s2, vy: b.vx * s2 + b.vy * c2, r: 7, trail: [] });
          });
        });
      }
    }

    function step(dt) {
      const pw = wideT > 0 ? 134 : 86;
      pad.w += (pw - pad.w) * Math.min(1, dt * 10);
      if (keys.l) pad.x -= 560 * dt;
      if (keys.r) pad.x += 560 * dt;
      if (aim != null) pad.x += (aim - pad.x) * Math.min(1, dt * 28);
      pad.x = clamp(pad.x, pad.w / 2 + 4, W - pad.w / 2 - 4);
      pad.squash = Math.max(0, pad.squash - dt);
      wideT = Math.max(0, wideT - dt);
      slowT = Math.max(0, slowT - dt);

      for (const b of balls) {
        if (b.stuck) { b.x = pad.x; b.y = pad.y - pad.h / 2 - b.r; continue; }
        const s = speed(), m = Math.hypot(b.vx, b.vy) || 1;
        b.vx *= s / m; b.vy *= s / m;
        if (Math.abs(b.vy) < s * .25) { b.vy = (b.vy < 0 ? -1 : 1) * s * .25; b.vx = Math.sign(b.vx || 1) * Math.sqrt(s * s - b.vy * b.vy); }
        const n = Math.ceil(s * dt / 4);
        for (let i = 0; i < n && !b.out; i++) sub(b, dt / n);
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 8) b.trail.shift();
      }
      balls = balls.filter(b => !b.out);
      if (!balls.length) {
        lives--;
        api.stat('lives', 'Lives', Math.max(0, lives));
        api.sfx.bad();
        wideT = slowT = 0;
        caps = [];
        if (lives <= 0) {
          done = true;
          api.after(700, () => api.over(score, { text: `You reached wall ${lvl + 1}.` }));
        } else serve();
      }

      for (const c of caps) {
        c.y += 150 * dt;
        if (c.y + 8 >= pad.y - pad.h / 2 && c.y - 8 <= pad.y + pad.h / 2 && Math.abs(c.x - pad.x) < pad.w / 2 + 16) { c.got = true; catchCap(c); }
      }
      caps = caps.filter(c => !c.got && c.y < H + 20);

      if (!done && !bricks.some(k => !k.steel)) {
        score += 200 * (lvl + 1);
        api.score(score);
        lvl++;
        api.stat('level', 'Wall', lvl + 1);
        api.sfx.win();
        banner = 1.8;
        caps = [];
        build();
        serve();
      }
    }

    /* ---------- drawing ---------- */
    function rr(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    function draw() {
      ctx.fillStyle = '#1a1230';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#21183d';
      ctx.beginPath(); ctx.arc(W, 40, 230, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1e1638';
      ctx.beginPath(); ctx.arc(0, H, 200, 0, TAU); ctx.fill();

      for (const k of bricks) {
        if (k.steel) {
          ctx.fillStyle = '#8f88a6'; rr(k.x, k.y, BW, BH, 4); ctx.fill();
          ctx.fillStyle = '#b9b3cc'; ctx.fillRect(k.x + 3, k.y + 2, BW - 6, 3);
          ctx.fillStyle = '#5f5878'; ctx.fillRect(k.x + 3, k.y + BH - 4, BW - 6, 2);
          ctx.fillStyle = '#5f5878';
          [[6, 10], [BW - 6, 10]].forEach(([dx, dy]) => { ctx.beginPath(); ctx.arc(k.x + dx, k.y + dy, 2, 0, TAU); ctx.fill(); });
        } else {
          ctx.fillStyle = HUE[k.max]; rr(k.x, k.y, BW, BH, 4); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.38)'; ctx.fillRect(k.x + 3, k.y + 2, BW - 6, 3);
          ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(k.x + 3, k.y + BH - 4, BW - 6, 3);
          if (k.hp < k.max) {
            ctx.strokeStyle = 'rgba(29,21,48,.6)'; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(k.x + 14, k.y + 2); ctx.lineTo(k.x + 20, k.y + 10); ctx.lineTo(k.x + 16, k.y + 18);
            if (k.max - k.hp > 1) { ctx.moveTo(k.x + 34, k.y + 3); ctx.lineTo(k.x + 30, k.y + 11); ctx.lineTo(k.x + 37, k.y + 17); }
            ctx.stroke();
          }
        }
        if (k.flash > 0) { ctx.fillStyle = `rgba(255,255,255,${k.flash * 5})`; rr(k.x, k.y, BW, BH, 4); ctx.fill(); }
      }

      for (const c of caps) {
        ctx.fillStyle = CAPS[c.k]; rr(c.x - 16, c.y - 8, 32, 16, 8); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.4)'; rr(c.x - 12, c.y - 6, 24, 4, 2); ctx.fill();
        ctx.fillStyle = '#1d1530'; ctx.font = '12px Bungee, "Arial Black", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(c.k, c.x, c.y + 5);
      }

      const sq = pad.squash * 20;
      ctx.fillStyle = '#fff6ea'; rr(pad.x - pad.w / 2 - sq / 2, pad.y - pad.h / 2 + sq / 4, pad.w + sq, pad.h - sq / 4, 7); ctx.fill();
      ctx.fillStyle = '#ff5b3a';
      rr(pad.x - pad.w / 2 - sq / 2, pad.y - pad.h / 2 + sq / 4, 16, pad.h - sq / 4, 7); ctx.fill();
      rr(pad.x + pad.w / 2 + sq / 2 - 16, pad.y - pad.h / 2 + sq / 4, 16, pad.h - sq / 4, 7); ctx.fill();
      ctx.fillStyle = '#d9cdb8'; ctx.fillRect(pad.x - pad.w / 2 + 16, pad.y + 2, pad.w - 32, 4);

      for (const b of balls) {
        b.trail.forEach((p, i) => { ctx.globalAlpha = i / b.trail.length * .35; ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(p.x, p.y, b.r * i / b.trail.length, 0, TAU); ctx.fill(); });
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff6ea'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
        ctx.fillStyle = '#d9cdb8'; ctx.beginPath(); ctx.arc(b.x + 2, b.y + 2, b.r * .55, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x - 2.2, b.y - 2.2, 2, 0, TAU); ctx.fill();
      }

      for (const p of parts) { ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2.5)); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
      ctx.globalAlpha = 1;

      ctx.textAlign = 'left';
      ctx.font = '600 14px Rubik, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,246,234,.75)';
      ctx.fillText('Wall ' + (lvl + 1), 14, 30);
      for (let i = 0; i < lives; i++) { ctx.fillStyle = '#ff6fa3'; ctx.beginPath(); ctx.arc(W - 20 - i * 20, 25, 6, 0, TAU); ctx.fill(); }
      let fx = 14;
      if (wideT > 0) { ctx.fillStyle = CAPS.W; ctx.fillText('Wide ' + Math.ceil(wideT), fx, 52); fx += 80; }
      if (slowT > 0) { ctx.fillStyle = CAPS.S; ctx.fillText('Slow ' + Math.ceil(slowT), fx, 52); }

      if (live && !done && balls.some(b => b.stuck) && Math.floor(t * 2) % 2 === 0) {
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,246,234,.85)';
        ctx.font = '500 16px Rubik, system-ui, sans-serif';
        ctx.fillText('Click, tap or press Space to launch', W / 2, 560);
      }
      if (banner > 0) {
        ctx.globalAlpha = Math.min(1, banner);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd23f';
        ctx.font = '40px Bungee, "Arial Black", sans-serif';
        ctx.fillText('Wall ' + (lvl + 1), W / 2, 380);
        ctx.globalAlpha = 1;
      }
    }

    api.on(cv, 'pointermove', e => { aim = pos(e).x; });
    api.on(cv, 'pointerdown', e => {
      e.preventDefault();
      aim = pos(e).x;
      if (cv.setPointerCapture) try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      launch();
    });
    api.on(window, 'keydown', e => {
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.l = true; aim = null; e.preventDefault(); }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.r = true; aim = null; e.preventDefault(); }
      else if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); launch(); }
    });
    api.on(window, 'keyup', e => {
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.l = false;
      if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.r = false;
    });

    build();
    serve();
    api.stat('lives', 'Lives', lives);
    api.stat('level', 'Wall', 1);

    api.loop(dt => {
      t += dt;
      if (live) step(dt);
      for (const k of bricks) k.flash = Math.max(0, k.flash - dt);
      for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt; p.life -= dt; }
      parts = parts.filter(p => p.life > 0);
      banner = Math.max(0, banner - dt);
      draw();
    });

    function go() { api.hide(); api.begin(); live = true; }
    if (api.again) go();
    else api.overlay({ title: 'Brick Storm', text: 'Steer with the mouse, a finger or the arrow keys. Launch with a click, a tap or Space.', buttons: [{ label: 'Start', fn: go }] });
  },
});
