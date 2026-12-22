/* Star Patrol: a side-scrolling space shooter on the phone screen. */
'use strict';

{
  const SHIP = ['###......', '.#####...', '..#######', '.#####...', '###......'];
  const FOES = {
    drone: { rows: ['.#####.', '##.#.##', '#######', '.#.#.#.', '#.....#'], hp: 1, pts: 10 },
    wasp: { rows: ['#.....#', '.#...#.', '.#####.', '##.#.##', '.#####.'], hp: 1, pts: 15 },
    dart: { rows: ['..####', '######', '..####'], hp: 1, pts: 20 },
    tank: { rows: ['...###...', '.#######.', '###.#.###', '#########', '.#.#.#.#.'], hp: 4, pts: 40 },
  };
  const BOSS = [
    '.....######.....',
    '...##########...',
    '..####....####..',
    '.###..####..###.',
    '####.#....#.####',
    '####.#.##.#.####',
    '####.#....#.####',
    '.###..####..###.',
    '..############..',
    '.##.##.##.##.##.',
    '##..##....##..##',
    '#...#......#...#',
  ];

  Arcade.add({
    id: 'star-patrol',
    title: 'Star Patrol',
    cat: 'Pocket classic',
    retro: true,
    ctl: 'keys 2 4 6 8 to fly, 5 for a nova',
    color: '#34425a',
    realtime: true,
    blurb: 'Fly a little ship through waves of drones, wasps and darts. Your gun fires on its own; save your novas for the big one every fifth wave.',
    howto: [
      'Fly with <kbd>2</kbd> <kbd>4</kbd> <kbd>6</kbd> <kbd>8</kbd>, the arrow keys or <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>. On a phone you can also hold a finger on the screen and the ship follows it.',
      'Your gun fires by itself. Press <kbd>5</kbd>, <kbd>Space</kbd> or <kbd>Enter</kbd> to set off a nova, which hits everything on screen. You start with three.',
      'Every fifth wave a mothership arrives. Beating it gives you another nova.',
      'Some enemies drop a heart (an extra life) or a star (an extra nova). You have three lives.',
    ],
    thumb(L) {
      L.text('♥3 *3', 2, 1);
      L.text('00340', 118, 1, { align: 'right' });
      L.rect(0, 7, 120, 1);
      [[12, 20], [40, 64], [70, 14], [96, 50], [30, 40], [110, 30], [58, 72]].forEach(([x, y]) => L.px(x, y));
      L.sprite(SHIP, 14, 38);
      for (let i = 0; i < 4; i++) L.rect(30 + i * 16, 40, 3, 1);
      L.sprite(FOES.drone.rows, 92, 36);
      L.sprite(FOES.wasp.rows, 78, 18);
      L.sprite(FOES.dart.rows, 104, 62);
    },

    create(api) {
      const L = api.lcd();
      const TOP = 9, W = 120, H = 80;
      const rnd = (a, b) => a + Math.random() * (b - a);
      const hitBox = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

      const ship = { x: 8, y: 40, w: 9, h: 5 };
      let lives = 3, bombs = 3, score = 0, wave = 0, live = false, dead = false, t = 0;
      let shots = [], foes = [], zaps = [], drops = [], bursts = [], boss = null, nova = null;
      let fireT = 0, spawnT = 0, toSpawn = 0, banner = 0, safe = 0, kills = 0, bossCount = 0;
      const stars = Array.from({ length: 22 }, () => ({ x: rnd(0, W), y: rnd(TOP, H), v: Math.random() < .5 ? 8 : 18 }));

      function nextWave() {
        wave++;
        banner = 1.6;
        api.stat('wave', 'Wave', wave);
        if (wave % 5 === 0) {
          bossCount++;
          toSpawn = 0;
          const hp = 24 + bossCount * 10;
          boss = { x: W + 4, y: 30, w: 16, h: 12, hp, max: hp, vy: 18, fire: 1.6, hurt: 0 };
        } else {
          toSpawn = 5 + wave * 2;
          spawnT = 1.4;
        }
      }
      function kinds() {
        const k = ['drone'];
        if (wave >= 2) k.push('wasp');
        if (wave >= 3) k.push('dart');
        if (wave >= 3 && Math.random() < .5) k.push('tank');
        return k;
      }
      function spawn() {
        const ks = kinds(), kind = ks[Math.floor(Math.random() * ks.length)];
        const f = FOES[kind], h = f.rows.length, w = f.rows[0].length;
        const y = rnd(TOP + 2, H - h - 2), sp = 1 + Math.min(wave, 12) * .06;
        const e = { kind, rows: f.rows, x: W + 2, y, y0: y, w, h, hp: f.hp, pts: f.pts, ph: rnd(0, 6), hurt: 0, fire: rnd(1.2, 2.4) };
        if (kind === 'drone') e.vx = -24 * sp;
        if (kind === 'wasp') { e.vx = -20 * sp; e.amp = rnd(6, 14); }
        if (kind === 'dart') { e.vx = -64 * sp; e.y = Math.max(TOP + 2, Math.min(H - h - 2, ship.y + 1)); e.warn = .5; }
        if (kind === 'tank') e.vx = -12 * sp;
        foes.push(e);
      }

      function burst(x, y, n = 6) { bursts.push({ x, y, t: 0, n }); }
      function kill(e, i) {
        foes.splice(i, 1);
        score += e.pts;
        kills++;
        burst(e.x + e.w / 2, e.y + e.h / 2);
        api.sfx.pick();
        if (kills % 11 === 0) drops.push({ x: e.x, y: e.y, kind: lives < 5 && Math.random() < .5 ? 'life' : 'bomb' });
        api.score(score);
      }
      function hurtShip() {
        if (safe > 0 || dead) return;
        lives--;
        safe = 2;
        burst(ship.x + 4, ship.y + 2, 10);
        api.sfx.hit();
        if (lives <= 0) {
          dead = true;
          live = false;
          api.after(1200, () => api.over(score, { text: `You reached wave ${wave}.` }));
        }
      }
      function fireNova() {
        if (!live || bombs <= 0 || nova) return;
        bombs--;
        nova = { x: ship.x + 5, y: ship.y + 2, r: 0 };
        api.sfx.merge(5);
        zaps = [];
        for (let i = foes.length - 1; i >= 0; i--) { foes[i].hp -= 5; if (foes[i].hp <= 0) kill(foes[i], i); }
        if (boss && boss.x < W) { boss.hp -= 6; boss.hurt = .3; }
      }

      api.onPad(k => { if (api.isFire(k)) fireNova(); });

      let touch = null;
      api.on(L.cv, 'pointerdown', e => { touch = L.pos(e); try { L.cv.setPointerCapture(e.pointerId); } catch (err) {} });
      api.on(L.cv, 'pointermove', e => { if (touch) touch = L.pos(e); });
      api.on(L.cv, 'pointerup', () => { touch = null; });
      api.on(L.cv, 'pointercancel', () => { touch = null; });

      function update(dt) {
        t += dt;
        stars.forEach(s => { s.x -= s.v * dt; if (s.x < 0) { s.x += W; s.y = rnd(TOP, H); } });
        if (banner > 0) banner -= dt;
        if (safe > 0) safe -= dt;
        bursts.forEach(b => { b.t += dt; });
        bursts = bursts.filter(b => b.t < .4);
        if (nova) { nova.r += 160 * dt; if (nova.r > 150) nova = null; }
        if (!live) return;

        // ship
        const sp = 56;
        let dx = (api.held('right') ? 1 : 0) - (api.held('left') ? 1 : 0);
        let dy = (api.held('down') ? 1 : 0) - (api.held('up') ? 1 : 0);
        if (touch) {
          const tx = touch.x - 4 - ship.x, ty = touch.y - 2 - ship.y;
          dx = Math.abs(tx) > 1.5 ? Math.sign(tx) : 0;
          dy = Math.abs(ty) > 1.5 ? Math.sign(ty) : 0;
        }
        ship.x = Math.max(1, Math.min(70, ship.x + dx * sp * dt));
        ship.y = Math.max(TOP, Math.min(H - ship.h, ship.y + dy * sp * dt));

        // gun
        fireT -= dt;
        if (fireT <= 0) { fireT = .2; shots.push({ x: ship.x + 9, y: Math.round(ship.y) + 2, w: 3, h: 1 }); }
        shots.forEach(s => { s.x += 150 * dt; });
        shots = shots.filter(s => s.x < W);

        // waves
        if (toSpawn > 0) { spawnT -= dt; if (spawnT <= 0) { spawn(); toSpawn--; spawnT = Math.max(.35, 1.1 - wave * .06); } }
        else if (!foes.length && !boss && banner <= 0) nextWave();

        // enemies
        for (let i = foes.length - 1; i >= 0; i--) {
          const e = foes[i];
          if (e.hurt > 0) e.hurt -= dt;
          if (e.warn > 0) { e.warn -= dt; continue; }
          e.x += e.vx * dt;
          if (e.kind === 'wasp') e.y = Math.max(TOP, Math.min(H - e.h, e.y0 + Math.sin(t * 3 + e.ph) * e.amp));
          if ((e.kind === 'tank' || (e.kind === 'drone' && wave >= 4)) && e.x < W - 4 && e.x > ship.x + 12) {
            e.fire -= dt;
            if (e.fire <= 0) {
              e.fire = e.kind === 'tank' ? 2.2 : rnd(2.5, 4.5);
              const ax = ship.x - e.x, ay = ship.y + 2 - e.y - 2, d = Math.hypot(ax, ay) || 1;
              zaps.push({ x: e.x, y: e.y + 2, vx: ax / d * 42, vy: ay / d * 42, w: 2, h: 2 });
            }
          }
          if (e.x < -e.w) { foes.splice(i, 1); continue; }
          if (safe <= 0 && hitBox({ x: ship.x + 1, y: ship.y + 1, w: 7, h: 3 }, e)) { hurtShip(); e.hp = 0; kill(e, i); }
        }

        // boss
        if (boss) {
          if (boss.hurt > 0) boss.hurt -= dt;
          if (boss.x > 98) boss.x -= 16 * dt;
          else {
            boss.y += boss.vy * dt;
            if (boss.y < TOP + 1 || boss.y > H - boss.h - 1) { boss.vy *= -1; boss.y = Math.max(TOP + 1, Math.min(H - boss.h - 1, boss.y)); }
            boss.fire -= dt;
            if (boss.fire <= 0) {
              boss.fire = Math.max(.8, 1.5 - bossCount * .1);
              const aim = Math.atan2(ship.y + 2 - (boss.y + 5), boss.x - ship.x);
              for (const a of [aim - .4, aim, aim + .4]) zaps.push({ x: boss.x, y: boss.y + 5, vx: -50 * Math.cos(a), vy: 50 * Math.sin(a), w: 2, h: 2 });
              api.sfx.tap();
            }
          }
          if (safe <= 0 && hitBox({ x: ship.x + 1, y: ship.y + 1, w: 7, h: 3 }, boss)) hurtShip();
          if (boss.hp <= 0) {
            score += 300 * bossCount;
            api.score(score);
            for (let n = 0; n < 5; n++) burst(boss.x + rnd(0, 16), boss.y + rnd(0, 12), 8);
            bombs = Math.min(5, bombs + 1);
            boss = null;
            api.sfx.win();
          }
        }

        // shots hit things
        for (let s = shots.length - 1; s >= 0; s--) {
          const sh = shots[s];
          let hit = false;
          for (let i = foes.length - 1; i >= 0; i--) {
            const e = foes[i];
            if (e.warn > 0 || !hitBox(sh, e)) continue;
            hit = true;
            e.hp--;
            e.hurt = .12;
            if (e.hp <= 0) kill(e, i);
            else api.sfx.tap();
            break;
          }
          if (!hit && boss && hitBox(sh, boss)) { hit = true; boss.hp--; boss.hurt = .1; }
          if (hit) shots.splice(s, 1);
        }

        // enemy fire
        zaps.forEach(z => { z.x += z.vx * dt; z.y += z.vy * dt; });
        zaps = zaps.filter(z => z.x > -3 && z.x < W + 3 && z.y > TOP - 3 && z.y < H + 3);
        if (safe <= 0) for (let i = zaps.length - 1; i >= 0; i--) if (hitBox({ x: ship.x + 1, y: ship.y + 1, w: 7, h: 3 }, zaps[i])) { zaps.splice(i, 1); hurtShip(); break; }

        // pickups
        drops.forEach(d => { d.x -= 18 * dt; });
        for (let i = drops.length - 1; i >= 0; i--) {
          const d = drops[i];
          if (d.x < -6) { drops.splice(i, 1); continue; }
          if (hitBox({ x: ship.x, y: ship.y, w: 9, h: 5 }, { x: d.x, y: d.y, w: 5, h: 5 })) {
            if (d.kind === 'life') lives = Math.min(5, lives + 1);
            else bombs = Math.min(5, bombs + 1);
            score += 25;
            api.score(score);
            api.sfx.merge(3);
            drops.splice(i, 1);
          }
        }
      }

      function draw() {
        L.clear();
        L.text(`♥${Math.max(0, lives)} *${bombs}`, 2, 1);
        L.text(String(score).padStart(5, '0'), 118, 1, { align: 'right' });
        L.rect(0, 7, W, 1);
        stars.forEach(s => L.px(s.x, s.y));
        if (!dead && (safe <= 0 || Math.floor(t * 10) % 2)) L.sprite(SHIP, ship.x, ship.y);
        shots.forEach(s => L.rect(s.x, s.y, 3, 1));
        foes.forEach(e => {
          if (e.warn > 0) { if (Math.floor(t * 10) % 2) L.sprite(['#', '#', '#'], W - 2, e.y); return; }
          L.sprite(e.rows, e.x, e.y, { v: e.hurt > 0 && Math.floor(t * 30) % 2 ? 0 : 1 });
        });
        if (boss) {
          L.sprite(BOSS, boss.x, boss.y, { v: boss.hurt > 0 && Math.floor(t * 30) % 2 ? 0 : 1 });
          const bw = Math.ceil(40 * boss.hp / boss.max);
          L.box(39, 1, 42, 5);
          L.rect(40, 2, bw, 3);
        }
        zaps.forEach(z => L.rect(z.x, z.y, 2, 2));
        drops.forEach(d => {
          L.box(d.x, d.y, 5, 5);
          if (d.kind === 'life') L.sprite(['#.#', '###', '.#.'], d.x + 1, d.y + 1);
          else L.px(d.x + 2, d.y + 2);
        });
        bursts.forEach(b => {
          const r = 1 + b.t * 16;
          for (let k = 0; k < b.n; k++) { const a = k / b.n * Math.PI * 2; L.px(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r); }
        });
        if (nova) L.circle(nova.x, nova.y, Math.round(nova.r), false);
        if (banner > 0 && live && Math.floor(banner * 4) % 2 === 0) {
          const label = wave % 5 === 0 ? 'MOTHERSHIP!' : 'WAVE ' + wave;
          L.rect(60 - L.measure(label) / 2 - 3, 37, L.measure(label) + 6, 9, 0);
          L.text(label, 60, 39, { align: 'center' });
        }
      }

      api.loop(dt => { update(dt); draw(); });
      api.stat('wave', 'Wave', 1);

      function go() { api.hide(); api.begin(); live = true; nextWave(); }
      if (api.again) go();
      else api.overlay({ title: 'Star Patrol', text: 'Fly with 2 4 6 8 or the arrows. Your gun fires on its own. 5 sets off a nova.', buttons: [{ label: 'Launch', fn: go }] });
    },
  });
}
