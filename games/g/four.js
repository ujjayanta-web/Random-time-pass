/* Four in a Row: drop discs against the computer. Four of yours in a line wins. */
'use strict';

Arcade.add({
  id: 'four',
  title: 'Four in a Row',
  cat: 'Strategy',
  ctl: 'click, tap or keys',
  color: '#ffd23f',
  ar: 1,
  label: 'Streak',
  bestLabel: 'Best streak',
  blurb: 'Take on the computer at three levels. Drop discs, block its lines and get four of yours in a row first.',
  howto: [
    'Click or tap a column to drop your red disc into it.',
    'With a keyboard: <kbd>←</kbd> <kbd>→</kbd> pick a column, <kbd>Enter</kbd> or <kbd>↓</kbd> drops. <kbd>1</kbd> to <kbd>7</kbd> drop straight away.',
    'Four of your discs in a line (across, down or diagonal) wins. The computer plays blue.',
    'Wins in a row build your streak. Who goes first swaps each game.',
  ],
  art: `<svg viewBox="0 0 320 200" aria-hidden="true">
    <rect width="320" height="200" fill="#f2c12e"/>
    <circle cx="300" cy="200" r="120" fill="#ffd23f"/>
    <rect x="60" y="28" width="200" height="164" rx="16" fill="#3b2f60"/>
    ${(() => {
      const B = ['.......', '.......', '...b...', '..rb...', '.rrbb..', 'rbrrbr.'];
      return B.map((row, r) => [...row].map((ch, c) => `<circle cx="${82 + c * 26}" cy="${50 + r * 26}" r="10.5" fill="${ch === 'r' ? '#ff5b3a' : ch === 'b' ? '#7fd3ff' : '#140e24'}"/>`).join('')).join('');
    })()}
    <circle cx="108" cy="14" r="10.5" fill="#ff5b3a"/><path d="M108 28v8" stroke="#1d1530" stroke-width="3" stroke-linecap="round"/>
  </svg>`,

  create(api) {
    const ROWS = 6, COLS = 7, ORDER = [3, 2, 4, 1, 5, 0, 6];
    const DEPTH = { Easy: 2, Normal: 4, Hard: 7 };
    const sv = api.saved();
    if (!sv.rec) sv.rec = { w: 0, l: 0, d: 0 };
    if (!sv.level || !DEPTH[sv.level]) sv.level = 'Normal';
    if (sv.streak == null) sv.streak = 0;
    if (sv.first == null) sv.first = 1;

    /* ---------- engine ---------- */
    const WINDOWS = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++)
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const er = r + dr * 3, ec = c + dc * 3;
        if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
        WINDOWS.push([0, 1, 2, 3].map(i => (r + dr * i) * COLS + c + dc * i));
      }
    const rowFor = (b, c) => { for (let r = ROWS - 1; r >= 0; r--) if (!b[r * COLS + c]) return r; return -1; };
    function line(b, r, c, p) {
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const cells = [r * COLS + c];
        for (const s of [1, -1]) {
          let rr = r + dr * s, cc = c + dc * s;
          while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && b[rr * COLS + cc] === p) { cells.push(rr * COLS + cc); rr += dr * s; cc += dc * s; }
        }
        if (cells.length >= 4) return cells;
      }
      return null;
    }
    function evaluate(b, me) {
      const op = 3 - me;
      let s = 0;
      for (let r = 0; r < ROWS; r++) { const v = b[r * COLS + 3]; if (v === me) s += 3; else if (v === op) s -= 3; }
      for (const w of WINDOWS) {
        let m = 0, o = 0;
        for (const i of w) { if (b[i] === me) m++; else if (b[i] === op) o++; }
        if (m && o) continue;
        if (m === 3) s += 6; else if (m === 2) s += 2;
        if (o === 3) s -= 7; else if (o === 2) s -= 2;
      }
      return s;
    }
    function search(b, depth, alpha, beta, p, n) {
      if (n === ROWS * COLS) return 0;
      if (depth === 0) return evaluate(b, p);
      let best = -Infinity;
      for (const c of ORDER) {
        const r = rowFor(b, c);
        if (r < 0) continue;
        b[r * COLS + c] = p;
        const v = line(b, r, c, p) ? 100000 + depth : -search(b, depth - 1, -beta, -alpha, 3 - p, n + 1);
        b[r * COLS + c] = 0;
        if (v > best) best = v;
        if (best > alpha) alpha = best;
        if (alpha >= beta) break;
      }
      return best;
    }
    function choose(b, p, n) {
      const valid = ORDER.filter(c => rowFor(b, c) >= 0);
      if (sv.level === 'Easy' && Math.random() < .35) return valid[Math.floor(Math.random() * valid.length)];
      const depth = DEPTH[sv.level];
      let best = valid[0], bestV = -Infinity;
      for (const c of valid) {
        const r = rowFor(b, c);
        b[r * COLS + c] = p;
        const v = line(b, r, c, p) ? 100000 + depth : -search(b, depth - 1, -Infinity, -bestV, 3 - p, n + 1);
        b[r * COLS + c] = 0;
        if (v > bestV) { bestV = v; best = c; }
      }
      return best;
    }

    /* ---------- view ---------- */
    api.screen.innerHTML = `<div class="f4">
      <div class="f4-top" id="f4-top">${[0, 1, 2, 3, 4, 5, 6].map(c => `<button type="button" data-c="${c}" aria-label="Drop in column ${c + 1}"><i></i></button>`).join('')}</div>
      <div class="f4-board" id="f4-board">${Array.from({ length: ROWS * COLS }, (_, i) => `<div class="f4-cell" data-c="${i % COLS}"><span class="f4-hole"></span></div>`).join('')}</div>
      <p class="f4-msg" id="f4-msg" aria-live="polite"></p></div>`;
    const top = api.screen.querySelector('#f4-top'), boardEl = api.screen.querySelector('#f4-board'), msg = api.screen.querySelector('#f4-msg');
    const cellEls = [...boardEl.children], topBtns = [...top.children];

    api.pad.innerHTML = `<div class="seg" role="group" aria-label="Computer strength">${Object.keys(DEPTH).map(k => `<button type="button" data-l="${k}" aria-pressed="${k === sv.level}">${k}</button>`).join('')}</div><p class="note">A new strength applies from the computer's next move.</p>`;
    api.on(api.pad, 'click', e => {
      const b = e.target.closest('[data-l]');
      if (!b) return;
      sv.level = b.dataset.l;
      api.persist();
      api.pad.querySelectorAll('[data-l]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    });

    const board = new Array(ROWS * COLS).fill(0);
    let turn = sv.first, moves = 0, over = false, sel = 3, started = false;

    function showRecord() {
      api.score(sv.streak);
      api.stat('rec', 'Record', `${sv.rec.w}W ${sv.rec.l}L ${sv.rec.d}D`);
    }
    function ghost() {
      topBtns.forEach((b, i) => { b.classList.toggle('on', i === sel && turn === 1 && !over); });
    }
    function say() { msg.textContent = over ? '' : turn === 1 ? 'Your turn' : 'The computer is thinking…'; }

    function drop(c, p) {
      const r = rowFor(board, c);
      if (r < 0) return false;
      board[r * COLS + c] = p;
      moves++;
      const d = document.createElement('span');
      d.className = 'f4-d p' + p;
      d.style.setProperty('--d', r + 1);
      cellEls[r * COLS + c].append(d);
      api.sfx.drop();
      const win = line(board, r, c, p);
      if (win) return end(p, win);
      if (moves === ROWS * COLS) return end(0);
      turn = 3 - p;
      say();
      ghost();
      if (turn === 2) api.after(420, cpu);
      return true;
    }

    function end(p, cells) {
      over = true;
      sv.first = 3 - sv.first;
      if (cells) cells.forEach(i => { const d = cellEls[i].querySelector('.f4-d'); if (d) d.classList.add('win'); });
      if (p === 1) { sv.streak++; sv.rec.w++; }
      else if (p === 2) { sv.streak = 0; sv.rec.l++; }
      else sv.rec.d++;
      api.persist();
      showRecord();
      ghost();
      say();
      const level = sv.level.toLowerCase();
      api.after(1100, () => {
        if (p === 1) api.over(sv.streak, { title: 'You win!', text: `Beaten on ${level}.` });
        else if (p === 2) api.over(0, { title: 'The computer wins', save: false, text: 'Your streak starts again from zero.' });
        else api.over(sv.streak, { title: 'A draw', save: false, quiet: true, text: 'The board is full. Your streak carries on.' });
      });
      return true;
    }

    function cpu() {
      if (over) return;
      drop(choose(board.slice(), 2, moves), 2);
    }

    function human(c) {
      if (over || turn !== 1) return;
      if (!started) { started = true; api.begin(); }
      sel = c;
      if (!drop(c, 1)) api.sfx.hit();
    }

    api.on(top, 'click', e => { const b = e.target.closest('[data-c]'); if (b) human(+b.dataset.c); });
    api.on(boardEl, 'click', e => { const b = e.target.closest('[data-c]'); if (b) human(+b.dataset.c); });
    api.on(boardEl, 'pointermove', e => { const b = e.target.closest('[data-c]'); if (b && +b.dataset.c !== sel) { sel = +b.dataset.c; ghost(); } });
    api.on(top, 'pointermove', e => { const b = e.target.closest('[data-c]'); if (b && +b.dataset.c !== sel) { sel = +b.dataset.c; ghost(); } });
    api.on(window, 'keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); sel = (sel + COLS - 1) % COLS; ghost(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); sel = (sel + 1) % COLS; ghost(); }
      else if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        if (e.target.closest && e.target.closest('button')) return;
        e.preventDefault(); human(sel);
      }
      else if (/^[1-7]$/.test(e.key)) human(+e.key - 1);
    });

    showRecord();
    ghost();
    say();
    if (turn === 2) {
      api.begin();
      started = true;
      api.after(500, cpu);
    }
  },
});
