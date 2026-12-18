/* Comet Classic: the Comet game redrawn for a little green phone screen. */
'use strict';

Arcade.add({
  id: 'comet-classic',
  title: 'Comet Classic',
  cat: 'Pocket classic',
  retro: true,
  ctl: 'keys 2 4 6 8 or arrows',
  color: '#3c6fd1',
  realtime: true,
  blurb: 'A comet on a green pixel screen. Eat stardust, grow longer, and steer clear of black holes and your own tail.',
  howto: [
    'Steer with <kbd>2</kbd> <kbd>4</kbd> <kbd>6</kbd> <kbd>8</kbd> on the keypad, the arrow keys, or <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>. You can also swipe on the screen.',
    'Stardust (the little plus) scores 5 and adds a segment. A blinking ring is a bonus worth 20 that fades away.',
    'Edges wrap round. Every five bites a black hole (an X) opens somewhere, and the comet gets a little faster.',
  ],
  thumb(L) {
    L.text('0085', 2, 1);
    L.rect(0, 7, 120, 1);
    const path = [[6, 12], [7, 12], [8, 12], [9, 12], [10, 12], [10, 11], [10, 10], [10, 9], [11, 9], [12, 9], [13, 9], [14, 9], [15, 9], [16, 9], [16, 8], [16, 7]];
    path.forEach(([x, y], i) => {
      L.rect(x * 4, 8 + y * 4, 3, 3);
      const n = path[i + 1];
      if (n) L.rect(Math.min(x, n[0]) * 4 + (n[0] !== x ? 3 : 0), 8 + Math.min(y, n[1]) * 4 + (n[1] !== y ? 3 : 0), n[0] !== x ? 1 : 3, n[1] !== y ? 1 : 3);
    });
    L.sprite(['.#.', '###', '.#.'], 76, 36);
    L.sprite(['#.#', '.#.', '#.#'], 96, 60);
  },

  create(api) {
    const L = api.lcd();
    const CW = 30, CH = 18, TOP = 8;
    const DIR = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const ri = n => Math.floor(Math.random() * n);
    const wrap = (v, n) => (v + n) % n;

    let snake = [{ x: 8, y: 9 }, { x: 7, y: 9 }, { x: 6, y: 9 }, { x: 5, y: 9 }];
    let dir = DIR.right, queue = [], holes = [], food = null, gold = null;
    let score = 0, bites = 0, step = .15, acc = 0, live = false, dying = 0, t = 0;

    const taken = (x, y) => snake.some(s => s.x === x && s.y === y) || holes.some(h => h.x === x && h.y === y) ||
      (food && food.x === x && food.y === y) || (gold && gold.x === x && gold.y === y);
    function freeCell(away = 0) {
      for (let n = 0; n < 500; n++) {
        const c = { x: ri(CW), y: ri(CH) };
        if (taken(c.x, c.y)) continue;
        const h = snake[0], dx = Math.abs(c.x - h.x), dy = Math.abs(c.y - h.y);
        if (Math.min(dx, CW - dx) + Math.min(dy, CH - dy) < away) continue;
        return c;
      }
      return null;
    }
    food = freeCell();

    function turn(name) {
      const d = DIR[name];
      if (!d || !live) return;
      const lastD = queue.length ? queue[queue.length - 1] : dir;
      if (d === lastD || (d[0] === -lastD[0] && d[1] === -lastD[1])) return;
      if (queue.length < 2) queue.push(d);
    }

    api.onPad(k => turn(api.dir(k)));

    let sw = null;
    api.on(L.cv, 'pointerdown', e => { sw = { x: e.clientX, y: e.clientY }; });
    api.on(L.cv, 'pointermove', e => {
      if (!sw) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      sw = { x: e.clientX, y: e.clientY };
    });
    api.on(window, 'pointerup', () => { sw = null; });

    function advance() {
      if (queue.length) dir = queue.shift();
      const h = snake[0];
      const n = { x: wrap(h.x + dir[0], CW), y: wrap(h.y + dir[1], CH) };
      const eatsFood = food && n.x === food.x && n.y === food.y;
      const body = eatsFood ? snake : snake.slice(0, -1);
      if (body.some(s => s.x === n.x && s.y === n.y) || holes.some(o => o.x === n.x && o.y === n.y)) return crash();
      snake.unshift(n);
      if (eatsFood) {
        score += 5;
        bites++;
        api.sfx.pick();
        food = freeCell();
        step = Math.max(.07, step - .004);
        if (bites % 5 === 0) { const c = freeCell(6); if (c) holes.push(c); api.sfx.drop(); }
        if (!gold && bites % 4 === 0) { const c = freeCell(3); if (c) gold = Object.assign(c, { t: 7 }); }
      } else snake.pop();
      if (gold && n.x === gold.x && n.y === gold.y) {
        score += 20;
        gold = null;
        snake.push(Object.assign({}, snake[snake.length - 1]));
        api.sfx.merge(3);
      }
      api.score(score);
      api.stat('len', 'Length', snake.length);
    }

    function crash() {
      live = false;
      dying = 1.1;
      api.sfx.hit();
      api.after(1100, () => api.over(score, { text: `Your comet grew to ${snake.length} segments.` }));
    }

    function draw() {
      L.clear();
      L.text(String(score).padStart(4, '0'), 2, 1);
      L.text('LEN ' + snake.length, 118, 1, { align: 'right' });
      L.rect(0, 7, 120, 1);
      const hide = dying > 0 && Math.floor(dying * 6) % 2 === 0;
      if (!hide) snake.forEach((s, i) => {
        const x = s.x * 4, y = TOP + s.y * 4;
        if (i === 0) { L.rect(x, y, 3, 3); L.px(x + 1, y + 1, 0); }
        else L.rect(x, y, 3, 3);
        const n = snake[i + 1];
        if (n && Math.abs(n.x - s.x) + Math.abs(n.y - s.y) === 1) {
          L.rect(Math.min(s.x, n.x) * 4 + (n.x !== s.x ? 3 : 0), TOP + Math.min(s.y, n.y) * 4 + (n.y !== s.y ? 3 : 0), n.x !== s.x ? 1 : 3, n.y !== s.y ? 1 : 3);
        }
      });
      if (food) L.sprite(['.#.', '###', '.#.'], food.x * 4, TOP + food.y * 4);
      if (gold && (gold.t > 2 || Math.floor(t * 8) % 2)) L.sprite(['###', '#.#', '###'], gold.x * 4, TOP + gold.y * 4);
      holes.forEach(h => L.sprite(['#.#', '.#.', '#.#'], h.x * 4, TOP + h.y * 4));
    }

    api.loop(dt => {
      t += dt;
      if (dying > 0) dying -= dt;
      if (live) {
        if (gold && (gold.t -= dt) <= 0) gold = null;
        acc += dt;
        while (live && acc >= step) { acc -= step; advance(); }
      }
      draw();
    });

    api.pad.innerHTML = '<p class="pk-note">Prefer colour? <a class="pk-link" href="#comet">Play the full-colour Comet</a></p>';
    api.stat('len', 'Length', snake.length);

    function go() { api.hide(); api.begin(); live = true; }
    if (api.again) go();
    else api.overlay({ title: 'Comet Classic', text: 'Steer with 2 4 6 8 or the arrow keys. The edges wrap round.', buttons: [{ label: 'Start', fn: go }] });
  },
});
