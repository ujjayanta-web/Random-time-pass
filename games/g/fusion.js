/* Fusion: slide the board; two identical atoms fuse into the next element up the periodic table. */
'use strict';

Arcade.add({
  id: 'fusion',
  title: 'Fusion',
  cat: 'Puzzle',
  ctl: 'arrows or swipe',
  color: '#2448d8',
  ar: 1,
  blurb: 'Slide the board and fuse matching atoms. Two hydrogens make helium, two heliums make lithium. Can you build neon?',
  howto: [
    'Slide every tile with <kbd>←</kbd> <kbd>↑</kbd> <kbd>→</kbd> <kbd>↓</kbd> (or <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>), or swipe on the board.',
    'Two tiles of the same element that touch fuse into the next element. Each fusion scores more than the last.',
    'A new hydrogen (sometimes helium) arrives after every move. The goal is neon, element 10.',
    'You get three undos per game. The game ends when no move is left.',
  ],
  art: `<svg viewBox="0 0 320 200" aria-hidden="true">
    <rect width="320" height="200" fill="#1d3cb8"/>
    <circle cx="300" cy="10" r="110" fill="#2448d8"/>
    ${[['H', 1, '#7fd3ff', 34, 56, 60], ['H', 1, '#7fd3ff', 122, 56, 60], ['He', 2, '#ff8fb8', 218, 50, 72]].map(([sym, n, c, x, y, w]) =>
      `<g transform="translate(${x} ${y})"><rect y="4" width="${w}" height="${w}" rx="11" fill="#14246e"/><rect width="${w}" height="${w}" rx="11" fill="${c}"/><rect width="${w}" height="7" rx="3.5" fill="#fff" opacity=".45"/><text x="8" y="18" font-family="Rubik, sans-serif" font-weight="700" font-size="${w / 5.5}" fill="#1d1530">${n}</text><text x="${w / 2}" y="${w * .74}" text-anchor="middle" font-family="Rubik, sans-serif" font-weight="700" font-size="${w / 2.3}" fill="#1d1530">${sym}</text></g>`).join('')}
    <path d="M108 78v16M100 86h16" stroke="#fff6ea" stroke-width="4" stroke-linecap="round"/>
    <path d="M190 86h18M201 78l8 8-8 8" stroke="#ffd23f" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${[['Li', '#ffd23f'], ['Be', '#ffa94d'], ['B', '#7be0c0'], ['C', '#7fd3ff'], ['N', '#7fd3ff'], ['O', '#7fd3ff'], ['F', '#c3a4ff'], ['Ne', '#ff8fb8']].map(([sym, c], i) =>
      `<rect x="${22 + i * 35}" y="154" width="30" height="26" rx="6" fill="${c}" opacity="${(.45 + i * .07).toFixed(2)}"/><text x="${37 + i * 35}" y="172" text-anchor="middle" font-family="Rubik, sans-serif" font-weight="700" font-size="12" fill="#1d1530">${sym}</text>`).join('')}
  </svg>`,

  create(api) {
    const EL = [
      ['H', 'Hydrogen', 'nm'], ['He', 'Helium', 'ng'], ['Li', 'Lithium', 'am'], ['Be', 'Beryllium', 'ae'], ['B', 'Boron', 'md'],
      ['C', 'Carbon', 'nm'], ['N', 'Nitrogen', 'nm'], ['O', 'Oxygen', 'nm'], ['F', 'Fluorine', 'hl'], ['Ne', 'Neon', 'ng'],
      ['Na', 'Sodium', 'am'], ['Mg', 'Magnesium', 'ae'], ['Al', 'Aluminium', 'pt'], ['Si', 'Silicon', 'md'], ['P', 'Phosphorus', 'nm'],
      ['S', 'Sulfur', 'nm'], ['Cl', 'Chlorine', 'hl'], ['Ar', 'Argon', 'ng'], ['K', 'Potassium', 'am'], ['Ca', 'Calcium', 'ae'],
    ];
    const CAT = { nm: '#7fd3ff', ng: '#ff8fb8', am: '#ffd23f', ae: '#ffa94d', md: '#7be0c0', hl: '#c3a4ff', pt: '#d6d0e4' };
    const GOAL = 10;
    const info = v => EL[Math.min(v, EL.length) - 1];

    api.screen.innerHTML = '<div class="fz-board" id="fz-board" role="application" aria-label="Fusion board. Use the arrow keys to slide."></div>';
    const board = api.screen.querySelector('#fz-board');
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const d = document.createElement('div');
      d.className = 'fz-cell';
      d.style.setProperty('--r', r);
      d.style.setProperty('--c', c);
      board.append(d);
    }
    api.pad.innerHTML = '<button class="ib" type="button" id="fz-undo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg><span>Undo</span></button><p class="note" id="fz-note"></p>';
    const undoBtn = api.pad.querySelector('#fz-undo'), note = api.pad.querySelector('#fz-note');

    let grid = [[], [], [], []], score = 0, undos = 3, hist = [], won = false, over = false, started = false, pending = null;

    function paint(t) {
      const [sym, name, cat] = info(t.v);
      t.el.style.setProperty('--r', t.r);
      t.el.style.setProperty('--c', t.c);
      t.el.style.setProperty('--bg', CAT[cat]);
      t.el.innerHTML = `<small>${t.v}</small><b>${sym}</b><i>${name}</i>`;
      t.el.setAttribute('aria-label', name);
    }
    function place(t) { t.el.style.setProperty('--r', t.r); t.el.style.setProperty('--c', t.c); }
    function addTile(r, c, v, cls) {
      const t = { r, c, v, el: document.createElement('div') };
      t.el.className = 'fz-t' + (cls ? ' ' + cls : '');
      paint(t);
      board.append(t.el);
      grid[r][c] = t;
      return t;
    }
    function empties() { const out = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (!grid[r][c]) out.push([r, c]); return out; }
    function spawn() {
      const e = empties();
      if (!e.length) return;
      const [r, c] = e[Math.floor(Math.random() * e.length)];
      addTile(r, c, Math.random() < .9 ? 1 : 2, 'new');
    }
    function canMove() {
      if (empties().length) return true;
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        const v = grid[r][c].v;
        if ((c < 3 && grid[r][c + 1].v === v) || (r < 3 && grid[r + 1][c].v === v)) return true;
      }
      return false;
    }
    const heaviest = () => Math.max(...grid.flat().filter(Boolean).map(t => t.v));
    function hud() {
      api.score(score);
      const h = info(heaviest());
      api.stat('top', 'Heaviest', h[0]);
      undoBtn.querySelector('span').textContent = `Undo (${undos} left)`;
      undoBtn.disabled = !undos || !hist.length || over;
      note.textContent = won ? 'Neon made. Keep going for heavier elements.' : `Goal: neon (Ne), element ${GOAL}.`;
    }

    function flush() { if (pending) { const p = pending; pending = null; p(); } }
    function snapshot() { return { v: grid.map(row => row.map(t => (t ? t.v : 0))), score }; }
    function restore(s) {
      board.querySelectorAll('.fz-t').forEach(n => n.remove());
      grid = [[], [], [], []];
      s.v.forEach((row, r) => row.forEach((v, c) => { if (v) addTile(r, c, v); }));
      score = s.score;
    }

    function move(d) {
      if (over) return;
      flush();
      const [dr, dc] = [[0, -1], [0, 1], [-1, 0], [1, 0]][d];
      const snap = snapshot();
      const rs = dr === 1 ? [3, 2, 1, 0] : [0, 1, 2, 3], cs = dc === 1 ? [3, 2, 1, 0] : [0, 1, 2, 3];
      let moved = false, gained = 0;
      const dying = [], grown = [];
      for (const r of rs) for (const c of cs) {
        const t = grid[r][c];
        if (!t) continue;
        let nr = r, nc = c, fused = false;
        for (;;) {
          const tr = nr + dr, tc = nc + dc;
          if (tr < 0 || tr > 3 || tc < 0 || tc > 3) break;
          const o = grid[tr][tc];
          if (!o) { nr = tr; nc = tc; continue; }
          if (o.v === t.v && !o.fused) {
            grid[r][c] = null;
            t.r = tr; t.c = tc; place(t);
            t.el.style.zIndex = 0;
            dying.push(t);
            o.v++; o.fused = true; grown.push(o);
            gained += 2 ** o.v;
            fused = true;
          }
          break;
        }
        if (fused) { moved = true; continue; }
        if (nr !== r || nc !== c) {
          grid[r][c] = null; grid[nr][nc] = t;
          t.r = nr; t.c = nc; place(t);
          moved = true;
        }
      }
      if (!moved) return;
      if (!started) { started = true; api.begin(); }
      hist.push(snap);
      if (hist.length > 30) hist.shift();
      score += gained;
      if (grown.length) api.sfx.merge(Math.max(...grown.map(o => o.v)));
      else api.sfx.tap();
      pending = () => {
        dying.forEach(t => t.el.remove());
        grown.forEach(o => { o.fused = false; paint(o); o.el.classList.remove('pop', 'new'); void o.el.offsetWidth; o.el.classList.add('pop'); });
      };
      api.after(105, flush);
      spawn();
      if (!won && grown.some(o => o.v >= GOAL)) {
        won = true;
        api.after(260, () => {
          api.sfx.win();
          api.overlay({ big: 'Score ' + api.fmt.num(score), title: 'You made neon!', text: 'Keep going to build heavier elements, or start a new board.', buttons: [{ label: 'Keep going', fn: api.hide }, { label: 'New board', fn: api.restart }] });
        });
      }
      if (!canMove()) {
        over = true;
        const h = info(heaviest());
        api.after(380, () => api.over(score, { title: 'No moves left', text: `Heaviest element: ${h[1].toLowerCase()} (${h[0]}).` }));
      }
      hud();
    }

    function undo() {
      if (!undos || !hist.length || over) return;
      flush();
      restore(hist.pop());
      undos--;
      api.sfx.hit();
      hud();
    }
    api.on(undoBtn, 'click', undo);

    const KEYS = { ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3, a: 0, d: 1, w: 2, s: 3, A: 0, D: 1, W: 2, S: 3 };
    api.on(window, 'keydown', e => {
      if (e.key === 'z' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const d = KEYS[e.key];
      if (d == null) return;
      e.preventDefault();
      move(d);
    });
    let sw = null;
    api.on(board, 'pointerdown', e => { sw = { x: e.clientX, y: e.clientY }; e.preventDefault(); });
    api.on(window, 'pointerup', e => {
      if (!sw) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      sw = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 0) : (dy > 0 ? 3 : 2));
    });
    api.on(window, 'pointercancel', () => { sw = null; });

    spawn();
    spawn();
    hud();
  },
});
