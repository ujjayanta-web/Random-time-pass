/* Mancala: the old sowing game (Kalah rules) against the phone. */
'use strict';

{
Arcade.add({
  id: 'mancala',
  title: 'Mancala',
  cat: 'Pocket classic',
  retro: true,
  ctl: 'keys 4 6 and 5, or tap a pit',
  color: '#c4532f',
  label: 'Seeds',
  bestLabel: 'Best win',
  blurb: 'The old sowing game against the phone. Drop seeds round the board, land in your store for another turn, and capture from across the board.',
  howto: [
    'Your six pits are on the bottom row and your store is on the right. The phone plays the top row and keeps its store on the left.',
    'Pick a pit with <kbd>4</kbd> and <kbd>6</kbd> (or the arrow keys) and press <kbd>5</kbd> or <kbd>Enter</kbd>, or tap the pit. Its seeds are dropped one at a time, anticlockwise.',
    'If your last seed lands in your store, you go again. If it lands in one of your empty pits, you also take every seed in the pit across from it.',
    'When one side runs out, the other side keeps what is left. The bigger store wins. Your best is the most seeds you have finished a win with.',
  ],
  thumb(L) {
    const b = [4, 4, 0, 5, 5, 5, 1, 4, 4, 4, 4, 4, 4, 0];
    drawBoard(L, b, { sel: 3, status: 'YOUR TURN', hint: true, cursor: true });
  },

  create(api) {
    const L = api.lcd();
    const DEPTH = { Easy: 1, Normal: 4, Hard: 8 };
    const sv = api.saved();
    if (!sv.rec) sv.rec = { w: 0, l: 0, d: 0 };
    if (!DEPTH[sv.level]) sv.level = 'Normal';
    if (sv.first == null) sv.first = 0;
    const first = sv.first;
    sv.first = 1 - sv.first;
    api.persist();

    let board = [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0];
    let turn = first, state = 'idle', sel = 0, frames = [], fi = 0, ft = 0, flash = -1, result = null, t = 0, msg = '';

    api.pad.innerHTML = `<div class="seg" role="group" aria-label="Phone strength">${Object.keys(DEPTH).map(k => `<button type="button" data-l="${k}" aria-pressed="${k === sv.level}">${k}</button>`).join('')}</div><p class="note">A new strength applies from the phone's next move.</p>`;
    api.on(api.pad, 'click', e => {
      const b = e.target.closest('[data-l]');
      if (!b) return;
      sv.level = b.dataset.l;
      api.persist();
      api.pad.querySelectorAll('[data-l]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    });
    const showRecord = () => api.stat('rec', 'Record', `${sv.rec.w}W ${sv.rec.l}L ${sv.rec.d}D`);
    showRecord();

    /* ---------- rules ---------- */
    function sweep(b) {
      let a = 0, c = 0;
      for (let i = 0; i < 6; i++) { a += b[i]; c += b[i + 7]; }
      if (a && c) return false;
      b[6] += a; b[13] += c;
      for (let i = 0; i < 6; i++) b[i] = b[i + 7] = 0;
      return true;
    }
    // who: 0 = you, 1 = phone
    function apply(b, pit, who, fr) {
      b = b.slice();
      let n = b[pit], i = pit;
      b[pit] = 0;
      if (fr) fr.push({ b: b.slice(), f: pit });
      const skip = who ? 6 : 13, store = who ? 13 : 6;
      while (n) {
        i = (i + 1) % 14;
        if (i === skip) continue;
        b[i]++;
        n--;
        if (fr) fr.push({ b: b.slice(), f: i });
      }
      let cap = false;
      const own = who ? i >= 7 && i <= 12 : i <= 5;
      if (own && b[i] === 1 && b[12 - i] > 0) {
        b[store] += b[12 - i] + 1;
        b[i] = b[12 - i] = 0;
        cap = true;
        if (fr) fr.push({ b: b.slice(), f: store, cap: true });
      }
      const end = sweep(b);
      if (end && fr) fr.push({ b: b.slice(), f: -1, end: true });
      return { b, again: i === store && !end, end, cap };
    }
    const movesOf = (b, who) => { const m = []; for (let i = 0; i < 6; i++) if (b[who ? i + 7 : i]) m.push(who ? i + 7 : i); return m; };

    // the phone maximises (its store - yours)
    function search(b, who, depth, alpha, beta) {
      const ms = movesOf(b, who);
      if (!depth || !ms.length) return b[13] - b[6];
      const res = ms.map(m => ({ m, r: apply(b, m, who) })).sort((x, y) => (y.r.again - x.r.again) || (y.r.cap - x.r.cap));
      let best = who ? -1e9 : 1e9;
      for (const { r } of res) {
        const v = r.end ? (r.b[13] - r.b[6]) * 100 : search(r.b, r.again ? who : 1 - who, depth - 1, alpha, beta);
        if (who) { if (v > best) best = v; if (best > alpha) alpha = best; }
        else { if (v < best) best = v; if (best < beta) beta = best; }
        if (alpha >= beta) break;
      }
      return best;
    }
    function phoneMove() {
      const ms = movesOf(board, 1);
      if (sv.level === 'Easy' && Math.random() < .35) return ms[Math.floor(Math.random() * ms.length)];
      let best = ms[0], bv = -1e9;
      for (const m of ms) {
        const r = apply(board, m, 1);
        const v = (r.end ? (r.b[13] - r.b[6]) * 100 : search(r.b, r.again ? 1 : 0, DEPTH[sv.level] - 1, -1e9, 1e9)) + Math.random() * .1;
        if (v > bv) { bv = v; best = m; }
      }
      return best;
    }

    /* ---------- turns ---------- */
    function fixSel() {
      if (board[sel]) return;
      const ms = movesOf(board, 0);
      if (ms.length) sel = ms.reduce((a, m) => (Math.abs(m - sel) < Math.abs(a - sel) ? m : a), ms[0]);
    }
    function nextTurn() {
      if (turn === 0) { state = 'you'; msg = 'YOUR TURN'; fixSel(); }
      else {
        state = 'think';
        msg = 'PHONE...';
        api.after(480, () => { if (state === 'think') sow(phoneMove(), 1); });
      }
    }
    function sow(pit, who) {
      frames = [];
      result = apply(board, pit, who, frames);
      fi = 0; ft = 0;
      state = 'anim';
      msg = who ? 'PHONE PLAYS' : '';
    }
    function settle() {
      board = result.b;
      flash = -1;
      api.score(board[6]);
      if (result.end) return finish();
      if (result.again) { msg = turn ? 'PHONE AGAIN' : 'GO AGAIN'; api.sfx.merge(2); }
      else turn = 1 - turn;
      api.after(result.again ? 420 : 160, nextTurn);
      state = 'wait';
    }
    function finish() {
      state = 'done';
      const me = board[6], ph = board[13];
      msg = me > ph ? 'YOU WIN' : me < ph ? 'PHONE WINS' : 'DRAW';
      if (me > ph) sv.rec.w++; else if (me < ph) sv.rec.l++; else sv.rec.d++;
      api.persist();
      showRecord();
      api.after(1100, () => {
        if (me > ph) api.over(me, { title: 'You win!', big: `${me} to ${ph}`, text: `Beaten on ${sv.level}.` });
        else if (me < ph) api.over(me, { title: 'The phone wins', save: false, big: `${me} to ${ph}`, text: 'The bigger store takes it.' });
        else api.over(me, { title: 'A draw', save: false, quiet: true, big: '24 to 24' });
      });
    }

    /* ---------- input ---------- */
    function move(d) {
      const ms = movesOf(board, 0);
      if (!ms.length) return;
      let i = sel;
      for (let n = 0; n < 6; n++) {
        i = (i + d + 6) % 6;
        if (board[i]) { sel = i; api.sfx.tap(); return; }
      }
    }
    function choose(pit) {
      if (state !== 'you' || !board[pit]) return;
      sel = pit;
      sow(pit, 0);
    }
    api.onPad(k => {
      if (state !== 'you') return;
      const d = api.dir(k);
      if (d === 'left') move(-1);
      else if (d === 'right') move(1);
      else if (api.isFire(k)) choose(sel);
    });
    api.on(L.cv, 'pointerdown', e => {
      const p = L.pos(e);
      if (p.y < 36 || p.y > 64) return;
      const c = Math.floor((p.x - 15) / 15);
      if (c >= 0 && c < 6) choose(c);
    });

    api.loop(dt => {
      t += dt;
      if (state === 'anim') {
        ft -= dt;
        while (ft <= 0 && state === 'anim') {
          if (fi >= frames.length) { settle(); break; }
          const f = frames[fi++];
          board = f.b;
          flash = f.f;
          ft += f.cap || f.end ? .45 : .11;
          if (f.cap) { api.sfx.merge(4); msg = turn ? 'PHONE TAKES' : 'CAPTURE!'; }
          else if (f.end) { api.sfx.drop(); msg = 'SWEEP'; }
          else api.sfx.tap();
        }
      }
      drawBoard(L, board, { sel: state === 'you' ? sel : -1, flash, status: msg, hint: state === 'you', cursor: state === 'you' && Math.floor(t * 2.5) % 2 === 0 });
    });

    function go() { api.hide(); api.begin(); api.score(0); nextTurn(); }
    if (api.again) go();
    else api.overlay({ title: 'Mancala', text: first ? 'The phone sows first this time. Your pits are along the bottom.' : 'You sow first. Your pits are along the bottom and your store is on the right.', buttons: [{ label: 'Start', fn: go }] });
  },
});

/* drawing shared by the game and its card thumbnail */
function drawBoard(L, b, { sel = -1, flash = -1, status = '', hint = false, cursor = false } = {}) {
  L.clear();
  if (status) L.text(status, 60, 1, { align: 'center' });
  const pit = (x, y, w, h, n, on) => {
    if (on) { L.rect(x, y, w, h); L.px(x, y, 0); L.px(x + w - 1, y, 0); L.px(x, y + h - 1, 0); L.px(x + w - 1, y + h - 1, 0); }
    else { L.box(x, y, w, h); L.px(x, y, 0); L.px(x + w - 1, y, 0); L.px(x, y + h - 1, 0); L.px(x + w - 1, y + h - 1, 0); }
    if (n) L.text(n, x + w / 2 + .5, y + h / 2 - 2, { align: 'center', v: on ? 0 : 1 });
  };
  pit(1, 9, 13, 54, b[13], flash === 13);
  pit(106, 9, 13, 54, b[6], flash === 6);
  for (let c = 0; c < 6; c++) {
    const x = 16 + c * 15;
    pit(x, 9, 13, 25, b[12 - c], flash === 12 - c);
    pit(x, 38, 13, 25, b[c], flash === c || sel === c);
  }
  if (sel >= 0 && cursor) L.sprite(['..#..', '.###.', '#####'], 16 + sel * 15 + 4, 66);
  if (hint) L.text('4 6 PICK  5 SOW', 60, 74, { align: 'center' });
}
}
