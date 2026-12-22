/* Orbit: hop between two orbits around a small planet, dodge rocks, collect sparks. */
'use strict';

Arcade.add({
  id: 'orbit',
  title: 'Orbit',
  cat: 'Arcade',
  ctl: 'one button',
  color: '#5a3fd1',
  ar: 480 / 640,
  realtime: true,
  blurb: 'Hop between two orbits around a tiny planet. Dodge the rocks and grab the sparks while the spin speeds up.',
  howto: [
    'Tap, click or press <kbd>Space</kbd> to jump to the other orbit.',
    'Rocks blink before they turn solid. Touch a solid one and the run ends.',
    'Every quarter lap scores 1. Every spark scores 5.',
    '<kbd>Esc</kbd> or <kbd>P</kbd> pauses.',
  ],
  art: `<svg viewBox="0 0 320 200" aria-hidden="true">
    <rect width="320" height="200" fill="#2b1f6e"/>
    <circle cx="40" cy="30" r="90" fill="#352783"/>
    <g fill="#fff6ea"><circle cx="24" cy="160" r="1.6"/><circle cx="292" cy="26" r="1.6"/><circle cx="262" cy="178" r="1.3"/><circle cx="112" cy="18" r="1.2"/><circle cx="210" cy="14" r="1.5"/><circle cx="300" cy="120" r="1.2"/><circle cx="60" cy="96" r="1.1"/></g>
    <g fill="none" stroke="#fff6ea" stroke-width="2" stroke-dasharray="3 7" stroke-linecap="round"><circle cx="160" cy="104" r="48" opacity=".55"/><circle cx="160" cy="104" r="80" opacity=".3"/></g>
    <circle cx="160" cy="104" r="28" fill="#ff8a3a"/>
    <path d="M160 76a28 28 0 0 1 0 56a28 28 0 0 0 0-56z" fill="#ff5b3a" opacity=".55"/>
    <path d="M140 92a24 24 0 0 1 14-12" stroke="#ffe08a" stroke-width="4" stroke-linecap="round" fill="none"/>
    <circle cx="151" cy="102" r="6" fill="#fff6ea"/><circle cx="169" cy="102" r="6" fill="#fff6ea"/>
    <circle cx="153" cy="104" r="3" fill="#1d1530"/><circle cx="171" cy="104" r="3" fill="#1d1530"/>
    <path d="M154 115q6 5 12 0" stroke="#1d1530" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M222 150l10-6 10 3 4 10-6 9-11 1-8-8z" fill="#9b8fbd"/><path d="M232 162l10-1 4-4-1 8-6 4-9 0z" fill="#6f6496"/>
    <path d="M96 52l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#ffd23f"/>
    <g transform="translate(212 56) rotate(48)"><circle cx="-14" cy="0" r="4" fill="#ffd23f" opacity=".5"/><circle cx="-22" cy="0" r="3" fill="#ffd23f" opacity=".3"/><path d="M-8 -6h10q8 0 10 6q-2 6-10 6h-10z" fill="#fff6ea"/><circle cx="4" cy="0" r="3" fill="#7fd3ff"/><path d="M-8 -6l-4-4h6zM-8 6l-4 4h6z" fill="#ff5b3a"/></g>
  </svg>`,

  create(api) {
    const { ctx, cv } = api.canvas(480, 640);
    const W = 480, H = 640, C = { x: 240, y: 340 }, R = [100, 168], TAU = Math.PI * 2, WARN = .8;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const diff = (x, y) => { let d = (x - y) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
    const stars = Array.from({ length: 90 }, () => ({ x: rnd(0, W), y: rnd(0, H), s: rnd(.6, 1.9), p: rnd(0, TAU) }));

    const st = { ri: 1, r: R[1], a: -Math.PI / 2, w: 1.45, dist: 0, sparks: 0, score: 0, rocks: [], gems: [], parts: [], trail: [], next: 1.3, t: 0, live: false, dead: false, blink: 0 };
    const score = () => Math.floor(st.dist / (Math.PI / 2)) + st.sparks * 5;

    function spawn() {
      const lead = Math.max(1.8, st.w * 1.15);
      for (let k = 0; k < 8; k++) {
        const ri = Math.random() < .5 ? 0 : 1, a = st.a + rnd(lead, lead + 2.6);
        const clash = st.rocks.some(o => Math.abs(diff(o.a, a)) < (o.ri === ri ? .4 : .85)) ||
                      st.gems.some(o => Math.abs(diff(o.a, a)) < .35);
        if (clash) continue;
        if (Math.random() < .25 && st.gems.length < 2) st.gems.push({ ri, a, t: 0 });
        else st.rocks.push({ ri, a, t: 0, life: rnd(4.5, 7.5), size: rnd(12, 16), rot: rnd(0, TAU), spin: rnd(-2, 2), shape: Array.from({ length: 8 }, () => rnd(.72, 1.08)) });
        return;
      }
    }

    function burst(x, y, color, n) {
      for (let i = 0; i < n; i++) {
        const a = rnd(0, TAU), v = rnd(40, 220);
        st.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(.4, .9), color, s: rnd(2, 4.5) });
      }
    }

    function hop() {
      if (!st.live || st.dead) return;
      st.ri = 1 - st.ri;
      api.sfx.tap();
    }

    function die(x, y) {
      st.dead = true;
      api.sfx.bad();
      burst(x, y, '#ff5b3a', 26);
      burst(x, y, '#ffd23f', 14);
      api.after(1000, () => api.over(st.score, { text: `${st.sparks} ${st.sparks === 1 ? 'spark' : 'sparks'} collected.` }));
    }

    function go() {
      api.hide();
      api.begin();
      st.live = true;
    }

    api.on(cv, 'pointerdown', e => { e.preventDefault(); hop(); });
    api.on(window, 'keydown', e => {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat) hop();
      }
    });

    /* ---------- drawing ---------- */
    function polygon(x, y, r, shape, rot) {
      ctx.beginPath();
      shape.forEach((k, i) => {
        const a = rot + i / shape.length * TAU;
        ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
      });
      ctx.closePath();
    }
    function sparkle(x, y, r, rot) {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = rot + i * Math.PI / 4, rr = i % 2 ? r * .38 : r;
        ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
    }

    function planet() {
      const pr = 54, px = C.x, py = C.y;
      const g = ctx.createLinearGradient(px - pr, py - pr, px + pr, py + pr);
      g.addColorStop(0, '#ffc23a');
      g.addColorStop(1, '#ff6a3a');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.fill();
      ctx.save();
      ctx.beginPath(); ctx.arc(px, py, pr, 0, TAU); ctx.clip();
      ctx.fillStyle = 'rgba(160,40,40,.28)';
      ctx.beginPath(); ctx.arc(px + 22, py + 22, pr, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(160,40,40,.22)';
      [[-26, 24, 9], [28, -28, 6], [30, 18, 5]].forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.ellipse(px + dx, py + dy, r, r * .7, 0, 0, TAU); ctx.fill(); });
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,240,190,.85)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(px, py, pr - 7, Math.PI * 1.08, Math.PI * 1.42); ctx.stroke();

      // a face that watches the ship
      const look = { x: Math.cos(st.a) * 3.2, y: Math.sin(st.a) * 3.2 };
      const blink = st.blink > 0;
      [-15, 15].forEach(dx => {
        const ex = px + dx, ey = py - 6;
        if (st.dead) {
          ctx.strokeStyle = '#1d1530'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(ex - 5, ey - 5); ctx.lineTo(ex + 5, ey + 5); ctx.moveTo(ex + 5, ey - 5); ctx.lineTo(ex - 5, ey + 5); ctx.stroke();
          return;
        }
        ctx.fillStyle = '#fff6ea';
        ctx.beginPath(); ctx.ellipse(ex, ey, 9, blink ? 1.5 : 10, 0, 0, TAU); ctx.fill();
        if (!blink) { ctx.fillStyle = '#1d1530'; ctx.beginPath(); ctx.arc(ex + look.x, ey + look.y, 4.6, 0, TAU); ctx.fill(); }
      });
      ctx.strokeStyle = '#1d1530'; ctx.lineWidth = 3;
      ctx.beginPath();
      if (st.dead) ctx.arc(px, py + 18, 6, 0, TAU);
      else ctx.arc(px, py + 10, 9, Math.PI * .15, Math.PI * .85);
      ctx.stroke();
    }

    function ship(x, y, a) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = Math.random() < .5 ? '#ffd23f' : '#ff8a3a';
      ctx.beginPath(); ctx.moveTo(-10, -4); ctx.lineTo(-17 - Math.random() * 5, 0); ctx.lineTo(-10, 4); ctx.fill();
      ctx.fillStyle = '#ff5b3a';
      ctx.beginPath(); ctx.moveTo(-9, -6); ctx.lineTo(-13, -11); ctx.lineTo(-3, -6); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-9, 6); ctx.lineTo(-13, 11); ctx.lineTo(-3, 6); ctx.fill();
      ctx.fillStyle = '#fff6ea';
      ctx.beginPath(); ctx.moveTo(-10, -6.5); ctx.lineTo(4, -6.5); ctx.quadraticCurveTo(13, -6, 14, 0); ctx.quadraticCurveTo(13, 6, 4, 6.5); ctx.lineTo(-10, 6.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#d9cdb8';
      ctx.fillRect(-10, 2.5, 18, 4);
      ctx.fillStyle = '#7fd3ff';
      ctx.beginPath(); ctx.arc(4, -1, 3.2, 0, TAU); ctx.fill();
      ctx.restore();
    }

    function draw() {
      ctx.fillStyle = '#17112b';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#21194a';
      ctx.beginPath(); ctx.arc(70, 110, 170, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1c1540';
      ctx.beginPath(); ctx.arc(440, 600, 190, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff6ea';
      for (const s of stars) { ctx.globalAlpha = .3 + .35 * Math.sin(st.t * 1.8 + s.p); ctx.fillRect(s.x, s.y, s.s, s.s); }
      ctx.globalAlpha = 1;

      ctx.lineWidth = 2;
      ctx.setLineDash([4, 9]);
      R.forEach((r, i) => {
        ctx.strokeStyle = i === st.ri ? 'rgba(255,246,234,.42)' : 'rgba(255,246,234,.15)';
        ctx.beginPath(); ctx.arc(C.x, C.y, r, 0, TAU); ctx.stroke();
      });
      ctx.setLineDash([]);

      planet();

      for (const g of st.gems) {
        const x = C.x + Math.cos(g.a) * R[g.ri], y = C.y + Math.sin(g.a) * R[g.ri];
        ctx.globalAlpha = Math.min(1, g.t * 4, (7 - g.t) * 1.5);
        ctx.fillStyle = 'rgba(255,210,63,.25)';
        ctx.beginPath(); ctx.arc(x, y, 15 + Math.sin(st.t * 6) * 2, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd23f';
        sparkle(x, y, 13, st.t * 2); ctx.fill();
        ctx.fillStyle = '#fff6ea';
        ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      }

      for (const o of st.rocks) {
        const x = C.x + Math.cos(o.a) * R[o.ri], y = C.y + Math.sin(o.a) * R[o.ri];
        if (o.t < WARN) {
          if (Math.floor(o.t * 10) % 2 === 0) {
            ctx.strokeStyle = '#ff5b3a'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(x, y, o.size + 6, 0, TAU); ctx.stroke();
          }
          ctx.globalAlpha = .35;
        } else ctx.globalAlpha = Math.max(0, Math.min(1, (WARN + o.life + .5 - o.t) * 2));
        ctx.fillStyle = '#a597cc';
        polygon(x, y, o.size, o.shape, o.rot); ctx.fill();
        ctx.save();
        polygon(x, y, o.size, o.shape, o.rot); ctx.clip();
        ctx.fillStyle = '#6c5f99';
        polygon(x + o.size * .4, y + o.size * .4, o.size, o.shape, o.rot); ctx.fill();
        ctx.fillStyle = '#58497f';
        ctx.beginPath(); ctx.arc(x - o.size * .25, y - o.size * .1, o.size * .22, 0, TAU); ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 1;
      }

      const px = C.x + Math.cos(st.a) * st.r, py = C.y + Math.sin(st.a) * st.r;
      st.trail.forEach((p, i) => {
        ctx.globalAlpha = i / st.trail.length * .5;
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath(); ctx.arc(p.x, p.y, 1 + i / st.trail.length * 4, 0, TAU); ctx.fill();
      });
      ctx.globalAlpha = 1;
      if (!st.dead) ship(px, py, st.a);

      for (const p of st.parts) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
      }
      ctx.globalAlpha = 1;

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,246,234,.9)';
      ctx.font = '44px Bungee, "Arial Black", sans-serif';
      ctx.fillText(String(st.score), W / 2, 74);
    }

    api.loop(dt => {
      st.t += dt;
      st.blink -= dt;
      if (st.blink < -3 - Math.random() * 3) st.blink = .12;
      if (st.live && !st.dead) {
        st.a += st.w * dt;
        st.dist += st.w * dt;
        st.r += (R[st.ri] - st.r) * Math.min(1, dt * 16);
        const sc = score();
        st.w = Math.min(3, 1.45 + sc * .012);
        st.next -= dt;
        if (st.next <= 0) {
          if (st.rocks.length < Math.min(9, 3 + sc / 15)) spawn();
          st.next = Math.max(.42, 1.15 - sc * .006) * rnd(.8, 1.2);
        }
        const px = C.x + Math.cos(st.a) * st.r, py = C.y + Math.sin(st.a) * st.r;
        st.trail.push({ x: px, y: py });
        if (st.trail.length > 16) st.trail.shift();

        for (const o of st.rocks) {
          o.t += dt;
          o.rot += o.spin * dt;
          if (!st.dead && o.t > WARN && o.t < WARN + o.life) {
            const ox = C.x + Math.cos(o.a) * R[o.ri], oy = C.y + Math.sin(o.a) * R[o.ri];
            if (Math.hypot(px - ox, py - oy) < o.size + 7) die(px, py);
          }
        }
        st.rocks = st.rocks.filter(o => o.t < WARN + o.life + .5);

        for (const g of st.gems) {
          g.t += dt;
          const gx = C.x + Math.cos(g.a) * R[g.ri], gy = C.y + Math.sin(g.a) * R[g.ri];
          if (!st.dead && Math.hypot(px - gx, py - gy) < 22) {
            g.got = true;
            st.sparks++;
            api.sfx.pick();
            burst(gx, gy, '#ffd23f', 12);
          }
        }
        st.gems = st.gems.filter(g => !g.got && g.t < 7);

        const now = score();
        if (now !== st.score) { st.score = now; api.score(now); }
      }
      for (const p of st.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .97; p.vy *= .97; p.life -= dt; }
      st.parts = st.parts.filter(p => p.life > 0);
      draw();
    });

    if (api.again) go();
    else api.overlay({ title: 'Orbit', text: 'Tap or press Space to jump between the two orbits. Rocks blink first, then turn solid.', buttons: [{ label: 'Start', fn: go }] });
  },
});
