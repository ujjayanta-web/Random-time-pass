/* Comet: steer a growing comet around a wrap-around sky. Eat stardust, avoid black holes and your own tail. */
'use strict';

Arcade.add({
  id: 'comet',
  title: 'Comet',
  cat: 'Arcade',
  ctl: 'arrows, swipe or d-pad',
  color: '#127a86',
  ar: 1,
  realtime: true,
  blurb: 'Steer a hungry comet across a sky that wraps at the edges. Every bite makes it longer, and black holes keep opening.',
  howto: [
    'Steer with <kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> or <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>. On a phone, swipe on the sky or use the pad.',
    'Stardust scores 1 and adds a segment. Gold stars score 5 but fade after a few seconds.',
    'Going off one edge brings you in at the other. Your tail and black holes end the run.',
    'A new black hole opens after every five bites.',
  ],
  art: `<svg viewBox="0 0 320 200" aria-hidden="true">
    <rect width="320" height="200" fill="#0e5a64"/>
    <g fill="#106571">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(c => [0, 1, 2, 3, 4, 5, 6, 7].map(r => (c + r) % 2 ? `<rect x="${c * 25}" y="${r * 25}" width="25" height="25"/>` : '').join('')).join('')}</g>
    <g stroke-linecap="round" fill="none">
      <path d="M62 162 L62 112 L112 112 L112 62 L187 62" stroke="#c23a6a" stroke-width="16"/>
      <path d="M112 112 L112 62 L187 62" stroke="#ff5b3a" stroke-width="18"/>
      <path d="M137 62 L187 62" stroke="#ffd23f" stroke-width="20"/>
    </g>
    <circle cx="192" cy="62" r="14" fill="#fff6ea"/>
    <circle cx="196" cy="56" r="4" fill="#1d1530"/><circle cx="196" cy="68" r="4" fill="#1d1530"/>
    <circle cx="250" cy="62" r="8" fill="#ffd23f"/><circle cx="247" cy="59" r="3" fill="#fff6ea"/>
    <g transform="translate(240 140)"><circle r="20" fill="#071a20"/><ellipse rx="26" ry="9" fill="none" stroke="#ff8a3a" stroke-width="4" transform="rotate(-20)"/><circle r="9" fill="#020a0d"/></g>
    <path d="M88 32l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#ffd23f"/>
  </svg>`,

  create(api) {
    const { ctx, cv, pos } = api.canvas(480, 480);
    const N = 20, S = 24, W = 480, TAU = Math.PI * 2;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const ri = n => Math.floor(Math.random() * n);
    const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

    let snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
    let dir = [1, 0], queue = [], holes = [], eaten = 0, score = 0, stepT = .14, acc = 0, gold = null, food = null;
    let live = false, dead = false, t = 0, parts = [], flash = 0;

    const bg = document.createElement('canvas');
    bg.width = bg.height = W;
    {
      const b = bg.getContext('2d');
      b.fillStyle = '#0c4d57'; b.fillRect(0, 0, W, W);
      b.fillStyle = '#0f5763';
      for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if ((x + y) % 2) b.fillRect(x * S, y * S, S, S);
      b.fillStyle = 'rgba(255,246,234,.5)';
      for (let i = 0; i < 40; i++) b.fillRect(rnd(0, W), rnd(0, W), 1.4, 1.4);
    }
    const k = cv.width / W;
    const bgScaled = document.createElement('canvas');
    bgScaled.width = bgScaled.height = cv.width;
    bgScaled.getContext('2d').drawImage(bg, 0, 0, cv.width, cv.width);

    const torus = (a, b) => { const d = Math.abs(a - b); return Math.min(d, N - d); };
    function taken(x, y) {
      return snake.some(s => s.x === x && s.y === y) || holes.some(h => h.x === x && h.y === y) ||
             (food && food.x === x && food.y === y) || (gold && gold.x === x && gold.y === y);
    }
    function free(far) {
      const h = snake[0];
      for (let i = 0; i < 600; i++) {
        const x = ri(N), y = ri(N);
        if (taken(x, y)) continue;
        if (far && torus(x, h.x) + torus(y, h.y) < 6) continue;
        if (far && ((dir[0] && y === h.y) || (dir[1] && x === h.x))) continue;
        return { x, y };
      }
      return null;
    }
    food = free(false);

    function turn(name) {
      if (dead) return;
      const d = DIRS[name], last = queue.length ? queue[queue.length - 1] : dir;
      if ((d[0] === -last[0] && d[1] === -last[1]) || (d[0] === last[0] && d[1] === last[1])) return;
      if (queue.length < 3) queue.push(d);
    }

    function burst(cx, cy, color, n) {
      for (let i = 0; i < n; i++) {
        const a = rnd(0, TAU), v = rnd(40, 180);
        parts.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(.3, .7), color, s: rnd(2, 4) });
      }
    }

    function die() {
      dead = true;
      flash = .4;
      api.sfx.bad();
      const h = snake[0];
      burst(h.x * S + S / 2, h.y * S + S / 2, '#ff5b3a', 24);
      api.after(900, () => api.over(score, { text: `Your comet grew to ${snake.length} segments.` }));
    }

    function step() {
      if (queue.length) dir = queue.shift();
      const h = snake[0], nx = (h.x + dir[0] + N) % N, ny = (h.y + dir[1] + N) % N;
      const onFood = food && nx === food.x && ny === food.y, onGold = gold && nx === gold.x && ny === gold.y;
      const body = onFood || onGold ? snake : snake.slice(0, -1);
      if (body.some(s => s.x === nx && s.y === ny) || holes.some(o => o.x === nx && o.y === ny)) return die();
      snake.unshift({ x: nx, y: ny });
      if (onFood) {
        eaten++;
        score += 1;
        api.sfx.pick();
        burst(nx * S + S / 2, ny * S + S / 2, '#ffd23f', 10);
        food = null;
        food = free(false);
        if (eaten % 5 === 0 && holes.length < 14) { const p = free(true); if (p) holes.push({ x: p.x, y: p.y, t: 0 }); }
        if (!gold && Math.random() < .22) { const p = free(false); if (p) gold = { x: p.x, y: p.y, life: 6 }; }
        stepT = Math.max(.065, stepT - .0025);
      } else if (onGold) {
        score += 5;
        gold = null;
        api.sfx.win();
        burst(nx * S + S / 2, ny * S + S / 2, '#fff6ea', 16);
      } else snake.pop();
      api.score(score);
      api.stat('len', 'Length', snake.length);
    }

    /* ---------- input ---------- */
    const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
    api.on(window, 'keydown', e => {
      const d = KEYS[e.key];
      if (!d) return;
      e.preventDefault();
      turn(d);
    });
    let sw = null;
    api.on(cv, 'pointerdown', e => { e.preventDefault(); sw = pos(e); });
    api.on(cv, 'pointermove', e => {
      if (!sw) return;
      const p = pos(e), dx = p.x - sw.x, dy = p.y - sw.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      sw = p;
    });
    api.on(window, 'pointerup', () => { sw = null; });
    api.on(window, 'pointercancel', () => { sw = null; });

    const arrow = r => `<svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${r}deg)"><path d="M12 5l7 9H5z" fill="currentColor"/></svg>`;
    api.pad.innerHTML = `<div class="dpad" role="group" aria-label="Direction pad">
      <button class="u" type="button" data-d="up" aria-label="Up">${arrow(0)}</button>
      <button class="l" type="button" data-d="left" aria-label="Left">${arrow(-90)}</button>
      <button class="r" type="button" data-d="right" aria-label="Right">${arrow(90)}</button>
      <button class="d" type="button" data-d="down" aria-label="Down">${arrow(180)}</button></div>
      <p class="pk-note">Miss old phones? <a class="pk-link" href="#comet-classic">Play in old-phone mode</a></p>`;
    api.on(api.pad, 'pointerdown', e => {
      const b = e.target.closest('[data-d]');
      if (!b) return;
      e.preventDefault();
      turn(b.dataset.d);
    });

    /* ---------- drawing ---------- */
    function star(x, y, r, rot) {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = rot - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .45 : r;
        ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
    }
    const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
    const STOPS = [[255, 246, 234], [255, 210, 63], [255, 91, 58], [194, 58, 106]];
    function segColor(f) {
      const p = f * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(p));
      const c = mix(STOPS[i], STOPS[i + 1], p - i);
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }

    function draw() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(bgScaled, 0, 0);
      ctx.setTransform(k, 0, 0, k, 0, 0);

      for (const o of holes) {
        const x = o.x * S + S / 2, y = o.y * S + S / 2, g = Math.min(1, o.t * 2);
        ctx.fillStyle = '#071a20';
        ctx.beginPath(); ctx.arc(x, y, 11 * g, 0, TAU); ctx.fill();
        ctx.save();
        ctx.translate(x, y); ctx.rotate(t * 1.5 + o.x);
        ctx.strokeStyle = '#ff8a3a'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(0, 0, 14 * g, 5 * g, 0, 0, TAU); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#020a0d';
        ctx.beginPath(); ctx.arc(x, y, 5 * g, 0, TAU); ctx.fill();
      }

      if (food) {
        const x = food.x * S + S / 2, y = food.y * S + S / 2, r = 6.5 + Math.sin(t * 6) * 1;
        ctx.fillStyle = 'rgba(255,210,63,.25)'; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff6ea'; ctx.beginPath(); ctx.arc(x - 2, y - 2, 2.2, 0, TAU); ctx.fill();
      }
      if (gold && (gold.life > 1.5 || Math.floor(t * 8) % 2)) {
        const x = gold.x * S + S / 2, y = gold.y * S + S / 2;
        ctx.fillStyle = 'rgba(255,246,234,.25)'; ctx.beginPath(); ctx.arc(x, y, 15, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd23f'; star(x, y, 12, Math.sin(t * 3) * .3); ctx.fill();
        ctx.fillStyle = '#fff6ea'; star(x, y, 5, Math.sin(t * 3) * .3); ctx.fill();
      }

      // body: thick joined strokes from tail to head
      ctx.lineCap = 'round';
      const L = snake.length;
      for (let i = L - 1; i > 0; i--) {
        const a = snake[i], b = snake[i - 1];
        const f = i / (L - 1 || 1), r = 10.5 - f * 4.5;
        ctx.fillStyle = ctx.strokeStyle = segColor(f);
        ctx.beginPath(); ctx.arc(a.x * S + S / 2, a.y * S + S / 2, r, 0, TAU); ctx.fill();
        if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1) {
          ctx.lineWidth = r * 2;
          ctx.beginPath(); ctx.moveTo(a.x * S + S / 2, a.y * S + S / 2); ctx.lineTo(b.x * S + S / 2, b.y * S + S / 2); ctx.stroke();
        }
      }
      const h = snake[0], hx = h.x * S + S / 2, hy = h.y * S + S / 2;
      ctx.fillStyle = 'rgba(255,246,234,.22)'; ctx.beginPath(); ctx.arc(hx, hy, 17, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff6ea'; ctx.beginPath(); ctx.arc(hx, hy, 12, 0, TAU); ctx.fill();
      const px = -dir[1], py = dir[0];
      [-1, 1].forEach(s => {
        const ex = hx + dir[0] * 3 + px * 5 * s, ey = hy + dir[1] * 3 + py * 5 * s;
        ctx.fillStyle = '#1d1530';
        if (dead) {
          ctx.strokeStyle = '#1d1530'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(ex - 3, ey - 3); ctx.lineTo(ex + 3, ey + 3); ctx.moveTo(ex + 3, ey - 3); ctx.lineTo(ex - 3, ey + 3); ctx.stroke();
        } else { ctx.beginPath(); ctx.arc(ex + dir[0] * 1.2, ey + dir[1] * 1.2, 3, 0, TAU); ctx.fill(); }
      });

      for (const p of parts) { ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 3)); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
      ctx.globalAlpha = 1;
      if (flash > 0) { ctx.fillStyle = `rgba(255,91,58,${flash * .6})`; ctx.fillRect(0, 0, W, W); }
    }

    api.stat('len', 'Length', snake.length);

    api.loop(dt => {
      t += dt;
      flash = Math.max(0, flash - dt);
      holes.forEach(o => { o.t += dt; });
      if (live && !dead) {
        if (gold) { gold.life -= dt; if (gold.life <= 0) gold = null; }
        acc += dt;
        while (acc >= stepT && !dead) { acc -= stepT; step(); }
      }
      for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
      parts = parts.filter(p => p.life > 0);
      draw();
    });

    function go() { api.hide(); api.begin(); live = true; }
    if (api.again) go();
    else api.overlay({ title: 'Comet', text: 'Steer with the arrow keys, by swiping, or with the pad under the sky. The edges wrap around.', buttons: [{ label: 'Start', fn: go }] });
  },
});
