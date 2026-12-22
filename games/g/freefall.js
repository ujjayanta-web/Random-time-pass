/* Freefall: a ball drops between rising ledges, away from the spikes at the top. */
'use strict';

{
  const BALL = ['.##.', '####', '####', '.##.'];
  const HEART = ['#.#', '###', '.#.'];

  function spikes(L) {
    L.rect(0, 8, 120, 1);
    for (let x = 0; x < 120; x += 4) { L.rect(x, 9, 3, 1); L.px(x + 1, 10); }
  }
  function ledge(L, e) {
    const x = Math.round(e.x), y = Math.round(e.y);
    if (e.kind === 'spike') { for (let i = 0; i < e.w; i += 2) L.px(x + i, y); L.rect(x, y + 1, e.w, 1); }
    else if (e.kind === 'move') { L.rect(x, y, e.w, 1); for (let i = 0; i < e.w; i += 2) L.px(x + i, y + 1); }
    else L.rect(x, y, e.w, 2);
    if (e.heart) L.sprite(HEART, x + Math.floor(e.w / 2) - 1, y - 4);
  }

  Arcade.add({
    id: 'freefall',
    title: 'Freefall',
    cat: 'Pocket classic',
    retro: true,
    ctl: 'keys 4 and 6, or tap left and right',
    color: '#d9a21b',
    realtime: true,
    blurb: 'Ledges keep rising towards a row of spikes. Roll your ball off the edges and drop to the next one before you are carried up.',
    howto: [
      'Roll left and right with <kbd>4</kbd> and <kbd>6</kbd>, the arrow keys or <kbd>A</kbd> and <kbd>D</kbd>. On a phone, hold the left or right half of the screen.',
      'The ledges rise and speed up over time. Touching the spikes at the top or falling off the bottom costs a life.',
      'Ledges with a comb on top are spiky. Dotted ledges slide from side to side.',
      'Hearts give back a life (up to five). The score counts how far you have fallen.',
    ],
    thumb(L) {
      L.text('♥♥♥', 2, 1);
      L.text('0128', 118, 1, { align: 'right' });
      spikes(L);
      [{ x: 8, y: 22, w: 24 }, { x: 70, y: 34, w: 20, kind: 'spike' }, { x: 30, y: 48, w: 22, heart: true }, { x: 84, y: 60, w: 22, kind: 'move' }, { x: 12, y: 72, w: 26 }]
        .forEach(e => ledge(L, Object.assign({ kind: 'plain' }, e)));
      L.sprite(BALL, 40, 30);
    },

    create(api) {
      const L = api.lcd();
      const W = 120, H = 80, CEIL = 11;
      const rnd = (a, b) => a + Math.random() * (b - a);

      const ball = { x: 58, y: 30, vx: 0, vy: 0, on: null };
      let ledges = [], lives = 3, score = 0, dist = 0, rise = 12, t = 0, live = false, dead = false, safe = 0, gapNext = 15, made = 0;

      function makeLedge(y, kind) {
        made++;
        const w = Math.round(rnd(18, 28));
        if (!kind) {
          const r = Math.random();
          kind = t > 12 && r < .16 ? 'spike' : t > 25 && r < .3 ? 'move' : 'plain';
        }
        const e = { x: Math.round(rnd(0, W - w)), y, w, kind, vx: kind === 'move' ? (Math.random() < .5 ? -1 : 1) * rnd(14, 24) : 0 };
        if (kind !== 'spike' && made % 9 === 0) e.heart = true;
        ledges.push(e);
        return e;
      }
      // starting ledges
      makeLedge(36, 'plain').x = 48;
      for (let y = 51; y < H + 4; y += 15) makeLedge(y, 'plain');
      ball.on = ledges[0];
      ball.y = ledges[0].y - 4;

      function hurt() {
        if (safe > 0 || dead) return;
        lives--;
        api.sfx.hit();
        if (lives <= 0) {
          dead = true;
          live = false;
          api.after(900, () => api.over(Math.floor(score), { text: `You fell ${Math.floor(dist / 6)} metres.` }));
          return;
        }
        respawn();
      }
      function respawn() {
        // back onto a safe ledge near the middle
        const pick = ledges.filter(e => e.kind !== 'spike' && e.y > 30 && e.y < 66).sort((a, b) => Math.abs(a.y - 46) - Math.abs(b.y - 46))[0] ||
          makeLedge(46, 'plain');
        ball.on = pick;
        ball.x = pick.x + pick.w / 2 - 2;
        ball.y = pick.y - 4;
        ball.vy = 0;
        safe = 1.6;
      }

      let touch = 0;
      api.on(L.cv, 'pointerdown', e => { touch = L.pos(e).x < W / 2 ? -1 : 1; try { L.cv.setPointerCapture(e.pointerId); } catch (err) {} });
      api.on(L.cv, 'pointermove', e => { if (touch) touch = L.pos(e).x < W / 2 ? -1 : 1; });
      api.on(L.cv, 'pointerup', () => { touch = 0; });
      api.on(L.cv, 'pointercancel', () => { touch = 0; });

      function update(dt) {
        t += dt;
        if (safe > 0) safe -= dt;
        if (!live) return;
        rise = Math.min(34, 12 + t * .32);
        const climb = rise * dt;
        dist += climb;
        score += climb * .25;

        // ledges rise
        ledges.forEach(e => {
          e.y -= climb;
          if (e.kind === 'move') {
            e.x += e.vx * dt;
            if (e.x < 0 || e.x + e.w > W) { e.vx *= -1; e.x = Math.max(0, Math.min(W - e.w, e.x)); }
          }
        });
        ledges = ledges.filter(e => e.y > CEIL - 4);
        const low = ledges.reduce((m, e) => Math.max(m, e.y), 0);
        if (low < H - gapNext) { makeLedge(H + 1); gapNext = rnd(13, 18); }
        if (ball.on && !ledges.includes(ball.on)) ball.on = null;

        // ball
        const dir = touch || ((api.held('right') ? 1 : 0) - (api.held('left') ? 1 : 0));
        ball.vx = dir * 46;
        ball.x = Math.max(0, Math.min(W - 4, ball.x + ball.vx * dt));
        if (ball.on) {
          const e = ball.on;
          if (e.kind === 'move') ball.x = Math.max(0, Math.min(W - 4, ball.x + e.vx * dt));
          if (ball.x + 4 <= e.x + .5 || ball.x >= e.x + e.w - .5) { ball.on = null; ball.vy = 0; }
          else ball.y = e.y - 4;
        }
        if (!ball.on) {
          const before = ball.y + 4;
          ball.vy = Math.min(90, ball.vy + 170 * dt);
          ball.y += ball.vy * dt;
          const after = ball.y + 4;
          for (const e of ledges) {
            if (ball.x + 4 <= e.x + .5 || ball.x >= e.x + e.w - .5) continue;
            if (before <= e.y + climb + .5 && after >= e.y) {
              ball.on = e;
              ball.y = e.y - 4;
              ball.vy = 0;
              if (e.kind === 'spike') hurt(); else api.sfx.tap();
              break;
            }
          }
        }
        // hearts
        if (ball.on && ball.on.heart && Math.abs(ball.x + 2 - (ball.on.x + ball.on.w / 2)) < 4) {
          ball.on.heart = false;
          if (lives < 5) lives++; else score += 20;
          api.sfx.merge(3);
        }
        if (ball.y < CEIL) {
          if (safe > 0) { ball.y = CEIL; ball.on = null; } else hurt();
        }
        if (ball.y > H + 2) { if (safe > 0) respawn(); else hurt(); }
        api.score(Math.floor(score));
      }

      function draw() {
        L.clear();
        L.text('♥'.repeat(Math.max(0, lives)), 2, 1);
        L.text(String(Math.floor(score)).padStart(4, '0'), 118, 1, { align: 'right' });
        spikes(L);
        ledges.forEach(e => { if (e.y > CEIL - 2) ledge(L, e); });
        if (!dead && (safe <= 0 || Math.floor(t * 10) % 2)) L.sprite(BALL, ball.x, ball.y);
      }

      api.loop(dt => { update(dt); draw(); });

      function go() { api.hide(); api.begin(); live = true; }
      if (api.again) go();
      else api.overlay({ title: 'Freefall', text: 'Roll with 4 and 6 or the arrow keys. Keep away from the spikes at the top.', buttons: [{ label: 'Drop', fn: go }] });
    },
  });
}
