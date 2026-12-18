/* Hop Ball: a bouncing-ball platformer with four hand-made levels. */
'use strict';

{
  /* Level key:  # block   ^ spikes   * gem   E exit   S start   C checkpoint   = spring   m rolling spike-ball */
  const LEVELS = [
    { name: 'Hills', rows: [
      '........................................................',
      '........................................................',
      '........................................................',
      '........................................................',
      '......................*.................................',
      '.................................................*......',
      '...........*............................................',
      '....................####........................##......',
      '..........##..................................####......',
      '..S.....####...............^^..C..*.........######...E..',
      '##############...#####################...###############',
      '##############...#####################...###############',
    ] },
    { name: 'Springs', rows: [
      '................................................................',
      '................................................................',
      '............*...................................................',
      '.......................................................*........',
      '............##..................................................',
      '............##..........................*............#####......',
      '............##..................................................',
      '............##........................####......................',
      '............##..................................................',
      '.S.......=..##.........#....m.*...#.C..............=..........E.',
      '##################....########################...###############',
      '##################....########################...###############',
    ] },
    { name: 'Spike walk', rows: [
      '..................................................................',
      '..................................................................',
      '..................................................................',
      '..........................................................*.......',
      '..................*.........*.....................................',
      '.........................................................###......',
      '...................................##########.....................',
      '............##...##...##...##.....................................',
      '....................................................###...........',
      '..S.......^^^^^^^^^^^^^^^^^^^^..C.......*.......................E.',
      '###############################################....###############',
      '###############################################....###############',
    ] },
    { name: 'Night run', rows: [
      '........................................................................',
      '........................................*...............................',
      '...............................................................*........',
      '.......................................##...............................',
      '.......................................##....................####.......',
      '......*..............*.................##...............................',
      '.......................................##...............................',
      '...................#####...............##...............................',
      '.....##................................##...............................',
      '.S...##...............m...........C.=..##......^^.*.......=...........E.',
      '############....##############....##################...#################',
      '############....##############....##################...#################',
    ] },
  ];
  const T = 6, ROWS = 12, OY = 8, VIEW = 120;
  const BALL = ['.###.', '#####', '#####', '#####', '.###.'];
  const GEM = ['..#..', '.#.#.', '#...#', '.#.#.', '..#..'];
  const SPIKE = ['......', '......', '.#..#.', '.#..#.', '######', '######'];
  const SPRING = ['######', '.#..#.', '..##..', '.#..#.', '#....#', '######'];
  const MINE = ['#.#.#', '.###.', '##.##', '.###.', '#.#.#'];
  const EXIT_SHUT = ['######', '#....#', '#.##.#', '#.##.#', '#....#', '######'];
  const EXIT_OPEN = ['.####.', '#....#', '#....#', '#....#', '#....#', '.####.'];

  function brick(L, x, y, top) {
    L.rect(x, y, 6, 6);
    L.rect(x, y + 2, 6, 1, 0);
    L.px(x + 2, y + (top ? 1 : 0), 0);
    L.px(x + 5, y + 4, 0);
  }
  function drawTiles(L, rows, cam, state) {
    const c0 = Math.max(0, Math.floor(cam / T)), c1 = Math.min(rows[0].length - 1, c0 + Math.ceil(VIEW / T) + 1);
    for (let r = 0; r < ROWS; r++) for (let c = c0; c <= c1; c++) {
      const ch = rows[r][c], x = Math.round(c * T - cam), y = OY + r * T;
      if (ch === '#') brick(L, x, y, r === 0 || rows[r - 1][c] !== '#');
      else if (ch === '^') L.sprite(SPIKE, x, y);
      else if (ch === '=') L.sprite(SPRING, x, y);
      else if (ch === '*' && !(state && state.got.has(r * 1000 + c))) L.sprite(GEM, x, y);
      else if (ch === 'C') {
        L.rect(x + 1, y, 1, 6);
        if (state && state.cp === r * 1000 + c) L.rect(x + 2, y, 3, 3); else L.box(x + 2, y, 3, 3);
      } else if (ch === 'E') L.sprite(state && state.open ? EXIT_OPEN : EXIT_SHUT, x, y);
    }
  }

  Arcade.add({
    id: 'hop-ball',
    title: 'Hop Ball',
    cat: 'Pocket classic',
    retro: true,
    ctl: 'keys 4 6 to roll, 2 or 5 to jump',
    color: '#d94f86',
    realtime: true,
    blurb: 'A bouncy ball rolls through four hand-made levels of steps, springs, spikes and rolling spike-balls. Collect every gem to open the exit.',
    howto: [
      'Roll with <kbd>4</kbd> and <kbd>6</kbd> (or the arrow keys). Jump with <kbd>2</kbd>, <kbd>5</kbd>, <kbd>↑</kbd> or <kbd>Space</kbd>. Hold the jump key to jump higher.',
      'Pick up every gem in a level to open the exit, then roll into it. Springs throw you high into the air.',
      'Spikes, rolling spike-balls and falling into a gap cost a life. Touch a flag to restart from it.',
      'You start with three lives and get one more for each level you finish. There are four levels.',
    ],
    thumb(L) {
      const rows = LEVELS[0].rows;
      drawTiles(L, rows, 96, { got: new Set(), cp: -1, open: false });
      L.sprite(BALL, 30, OY + 7 * T - 9);
      L.rect(0, 0, 120, 8, 0);
      L.text('L1  *0/4', 2, 1);
      L.text('♥♥♥', 118, 1, { align: 'right' });
    },

    create(api) {
      const L = api.lcd();
      const G = 260, JUMP = -118, SPRING_V = -165, RUN = 50;
      let lvl = 0, rows, W, gems, got, cp, open, start;
      let ball, mines, cam = 0, lives = 3, score = 0, live = false, dying = 0, t = 0, banner = 0, done = false;
      let jumpBuf = 0, coyote = 0, jumpHeld = false, pops = [];

      const at = (r, c) => (c < 0 || c >= W || r < 0 || r >= ROWS ? (c < 0 || c >= W ? '#' : '.') : rows[r][c]);
      const solid = (r, c) => { const ch = at(r, c); return ch === '#' || ch === '='; };

      function loadLevel(n) {
        lvl = n;
        rows = LEVELS[n].rows;
        W = rows[0].length;
        gems = 0;
        got = new Set();
        mines = [];
        open = false;
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < W; c++) {
          const ch = rows[r][c];
          if (ch === '*') gems++;
          if (ch === 'S') start = { r, c };
          if (ch === 'm') mines.push({ x: c * T, y: r * T + 1, vx: 16 });
        }
        cp = -1;
        spawnAt(start.r, start.c);
        banner = 1.4;
        api.stat('lvl', 'Level', `${n + 1} of ${LEVELS.length}`);
      }
      function spawnAt(r, c) {
        ball = { x: c * T, y: r * T + 1, vx: 0, vy: 0, ground: false };
        cam = Math.max(0, Math.min(W * T - VIEW, ball.x - 50));
        jumpBuf = 0;
      }

      function die() {
        if (dying || done) return;
        dying = .9;
        api.sfx.hit();
        for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; pops.push({ x: ball.x + 2, y: ball.y + 2, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40 - 20 }); }
      }
      function afterDeath() {
        lives--;
        if (lives <= 0) {
          live = false;
          done = true;
          api.over(score, { text: `You reached level ${lvl + 1} of ${LEVELS.length}.` });
          return;
        }
        if (cp >= 0) spawnAt(Math.floor(cp / 1000), cp % 1000); else spawnAt(start.r, start.c);
      }

      function levelDone() {
        score += 100;
        api.score(score);
        api.sfx.win();
        if (lvl + 1 >= LEVELS.length) {
          live = false;
          done = true;
          api.after(700, () => api.over(score, { title: 'All four levels done!', text: `Finished with ${lives} ${lives === 1 ? 'life' : 'lives'} to spare.` }));
          return;
        }
        lives = Math.min(5, lives + 1);
        loadLevel(lvl + 1);
      }

      // collisions with the tile map, one axis at a time
      function moveX(dx) {
        ball.x += dx;
        const r0 = Math.floor(ball.y / T), r1 = Math.floor((ball.y + 4.999) / T);
        if (dx > 0) {
          const c = Math.floor((ball.x + 4.999) / T);
          for (let r = r0; r <= r1; r++) if (solid(r, c)) { ball.x = c * T - 5; ball.vx = 0; return; }
        } else if (dx < 0) {
          const c = Math.floor(ball.x / T);
          for (let r = r0; r <= r1; r++) if (solid(r, c)) { ball.x = (c + 1) * T; ball.vx = 0; return; }
        }
      }
      function moveY(dy) {
        ball.y += dy;
        ball.ground = false;
        const c0 = Math.floor(ball.x / T), c1 = Math.floor((ball.x + 4.999) / T);
        if (dy > 0) {
          const r = Math.floor((ball.y + 4.999) / T);
          let spring = false, hit = false;
          for (let c = c0; c <= c1; c++) if (solid(r, c)) { hit = true; if (at(r, c) === '=') spring = true; }
          if (hit) {
            ball.y = r * T - 5;
            if (spring) { ball.vy = SPRING_V; api.sfx.merge(2); }
            else { ball.vy = 0; ball.ground = true; }
          }
        } else if (dy < 0) {
          const r = Math.floor(ball.y / T);
          for (let c = c0; c <= c1; c++) if (solid(r, c)) { ball.y = (r + 1) * T; ball.vy = 0; return; }
        }
      }
      const overlap = (ax, ay, aw, ah, bx, by, bw, bh) => ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;

      function touchTiles() {
        const c0 = Math.floor(ball.x / T), c1 = Math.floor((ball.x + 4.999) / T);
        const r0 = Math.floor(ball.y / T), r1 = Math.floor((ball.y + 4.999) / T);
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
          const ch = at(r, c), key = r * 1000 + c;
          if (ch === '^' && overlap(ball.x, ball.y, 5, 5, c * T + 1, r * T + 2, 4, 4)) return die();
          if (ch === '*' && !got.has(key)) {
            got.add(key);
            score += 10;
            api.score(score);
            api.sfx.pick();
            if (got.size === gems) { open = true; api.sfx.merge(4); }
          }
          if (ch === 'C' && cp !== key) { cp = key; api.sfx.tap(); }
          if (ch === 'E' && open) return levelDone();
        }
        if (ball.y > ROWS * T + 4) die();
      }

      // input
      const jumpKey = () => api.held('up') || api.held('fire');
      api.onPad(k => { if (api.dir(k) === 'up' || api.isFire(k)) jumpBuf = .14; });
      const touches = new Map();
      const zone = e => { const p = L.pos(e); return p.x < 40 ? 'left' : p.x >= 80 ? 'right' : 'jump'; };
      api.on(L.cv, 'pointerdown', e => {
        const z = zone(e);
        touches.set(e.pointerId, z);
        if (z === 'jump') jumpBuf = .14;
      });
      const lift = e => touches.delete(e.pointerId);
      api.on(L.cv, 'pointerup', lift);
      api.on(L.cv, 'pointercancel', lift);
      api.on(L.cv, 'pointerleave', lift);
      const touchHas = z => { for (const v of touches.values()) if (v === z) return true; return false; };

      function update(dt) {
        t += dt;
        if (banner > 0) banner -= dt;
        pops.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 200 * dt; });
        if (dying > 0) {
          dying -= dt;
          if (dying <= 0) { dying = 0; pops = []; afterDeath(); }
          return;
        }
        if (!live) return;

        // mines roll back and forth, turning at walls and edges
        mines.forEach(m => {
          m.x += m.vx * dt;
          const r = Math.floor((m.y + 2) / T), ahead = m.vx > 0 ? Math.floor((m.x + 5) / T) : Math.floor(m.x / T);
          if (solid(r, ahead) || !solid(r + 1, ahead) || at(r, ahead) === '^') { m.vx *= -1; m.x += m.vx * dt * 2; }
          if (overlap(ball.x + .5, ball.y + .5, 4, 4, m.x + .5, m.y + .5, 4, 4)) die();
        });
        if (dying) return;

        const dir = (api.held('right') || touchHas('right') ? 1 : 0) - (api.held('left') || touchHas('left') ? 1 : 0);
        const acc = ball.ground ? 420 : 260;
        const target = dir * RUN;
        if (ball.vx < target) ball.vx = Math.min(target, ball.vx + acc * dt);
        else if (ball.vx > target) ball.vx = Math.max(target, ball.vx - acc * dt);

        if (ball.ground) coyote = .08; else coyote -= dt;
        if (jumpBuf > 0) jumpBuf -= dt;
        const holding = jumpKey() || touchHas('jump');
        if (jumpBuf > 0 && coyote > 0) {
          ball.vy = JUMP;
          jumpBuf = 0;
          coyote = 0;
          jumpHeld = true;
          api.sfx.tap();
        }
        if (jumpHeld && !holding && ball.vy < 0) { ball.vy *= .5; jumpHeld = false; }
        if (ball.vy >= 0) jumpHeld = false;

        ball.vy = Math.min(150, ball.vy + G * dt);
        moveX(ball.vx * dt);
        moveY(ball.vy * dt);
        touchTiles();

        const want = Math.max(0, Math.min(W * T - VIEW, ball.x + 2 - VIEW / 2 + ball.vx * .25));
        cam += (want - cam) * Math.min(1, dt * 6);
      }

      function draw() {
        L.clear();
        const cx = Math.round(cam);
        drawTiles(L, rows, cx, { got, cp, open });
        mines.forEach(m => L.sprite(MINE, m.x - cx, OY + m.y));
        if (!dying) L.sprite(BALL, ball.x - cx, OY + ball.y);
        pops.forEach(p => L.rect(p.x - cx, OY + p.y, 1, 1));
        if (open && Math.floor(t * 3) % 2 === 0) {
          // a little arrow over the exit once it is open
          for (let r = 0; r < ROWS; r++) for (let c = 0; c < W; c++) if (rows[r][c] === 'E') L.sprite(['###', '.#.'], c * T - cx + 1, OY + r * T - 4);
        }
        L.rect(0, 0, VIEW, OY, 0);
        L.text(`L${lvl + 1}  *${got.size}/${gems}`, 2, 1);
        L.text('♥'.repeat(Math.max(0, lives)), 118, 1, { align: 'right' });
        L.rect(0, 7, VIEW, 1);
        if (banner > 0) {
          const label = `LEVEL ${lvl + 1}: ${LEVELS[lvl].name}`;
          const w = L.measure(label);
          L.rect(60 - w / 2 - 3, 30, w + 6, 9, 0);
          L.box(60 - w / 2 - 3, 30, w + 6, 9);
          L.text(label, 60, 32, { align: 'center' });
        }
      }

      loadLevel(0);
      api.loop(dt => { update(dt); draw(); });

      function go() { api.hide(); api.begin(); live = true; banner = 1.4; }
      if (api.again) go();
      else api.overlay({ title: 'Hop Ball', text: 'Roll with 4 and 6, jump with 2 or 5. Take every gem to open the exit.', buttons: [{ label: 'Start', fn: go }] });
    },
  });
}
