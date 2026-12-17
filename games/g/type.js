/* Type Rush: words float down on parachutes. Type each one before it lands. */
'use strict';

Arcade.add({
  id: 'type',
  title: 'Type Rush',
  cat: 'Skill',
  ctl: 'keyboard',
  color: '#ff9f1c',
  ar: 480 / 600,
  realtime: true,
  letters: true,
  blurb: 'Words drift down on little parachutes. Type each one before it lands on the town. Waves get faster as you go.',
  howto: [
    'Type any falling word. The first letter picks the word, and the rest must follow in order.',
    'No two words on screen start with the same letter, so you never need to aim.',
    'A word that lands costs one of three lives. A wrong key breaks your combo.',
    'Every ten words starts a faster wave. <kbd>Esc</kbd> pauses. On a phone, tap the box under the game to bring up the keyboard.',
  ],
  art: `<svg viewBox="0 0 320 200" aria-hidden="true">
    <rect width="320" height="200" fill="#f08a0c"/>
    <circle cx="40" cy="20" r="100" fill="#ff9f1c"/>
    <path d="M0 200V170h26v-22h22v14h20v-30h26v38h18v-18h24v26h20v-40h28v32h20v-16h22v28h24v-22h26v34h24v-12h20v40z" fill="#c2500c"/>
    <g transform="translate(92 40)"><path d="M-30 0a30 22 0 0 1 60 0z" fill="#fff6ea"/><path d="M-30 0h60" stroke="#c2500c" stroke-width="2"/><path d="M-26 0L-12 30M26 0L12 30M0 0v30" stroke="#1d1530" stroke-width="1.5"/><rect x="-34" y="30" width="68" height="24" rx="8" fill="#1d1530"/><text x="0" y="47" text-anchor="middle" font-family="Rubik, sans-serif" font-weight="700" font-size="15" fill="#fff6ea"><tspan fill="#ffd23f">or</tspan>bit</text></g>
    <g transform="translate(222 92)"><path d="M-26 0a26 19 0 0 1 52 0z" fill="#ff5b3a"/><path d="M-22 0L-10 26M22 0L10 26M0 0v26" stroke="#1d1530" stroke-width="1.5"/><rect x="-32" y="26" width="64" height="22" rx="8" fill="#fff6ea"/><text x="0" y="42" text-anchor="middle" font-family="Rubik, sans-serif" font-weight="700" font-size="14" fill="#1d1530">pixel</text></g>
  </svg>`,

  create(api) {
    const { ctx, cv } = api.canvas(480, 600);
    const W = 480, H = 600, GROUND = 548, TAU = Math.PI * 2;
    const FONT = '700 19px Rubik, system-ui, sans-serif';
    const rnd = (a, b) => a + Math.random() * (b - a);
    const WORDS = ('ant arc art bag bat bee bell bike bird blue boat bold bone book box bread brick bug cake calm camp candy card cat chalk chess ' +
      'city clay cloud coal coin comet cook coral corn crab crow cube cup dance dawn deer desk dice dish dock dog door dove dream drum duck dune ' +
      'eagle earth echo egg elbow ember engine fair farm feather fern field fig film fire fish flag flame flute fog forest fox frog fruit gate gem ' +
      'ghost giant gift glass globe glow goat gold grape grass guitar hammer harbor hat hawk heart hill honey horse house ice igloo ink island ivy ' +
      'jacket jam jar jelly jet jewel joke juice jump kayak kettle key kite kiwi knot koala lake lamp lantern leaf lemon light lime lion llama lock ' +
      'magnet mango maple marble melon mint mirror moon moss motor mouse mug music nest net night noodle north nut oak ocean olive onion orange ' +
      'orbit otter owl paint panda paper park peach pearl pencil pepper piano pilot pixel planet plum pond puzzle quail queen quest quilt quiet ' +
      'rabbit radio rain raven reef ribbon river robot rocket rope rose ruby sail salt sand scarf seed shell ship silver sky sloth smile snail ' +
      'snow sock spark spoon star stone storm sugar sun swan table tea tiger toast tower train tree tulip turtle umbrella unicorn valley van ' +
      'velvet violin volcano wagon walrus water wave whale wheel willow wind window wolf wool yak yarn yawn yellow yogurt zebra zero zigzag zoo').split(' ');

    let words = [], target = null, score = 0, lives = 3, wave = 1, killed = 0, combo = 0, live = false, dead = false;
    let t = 0, next = .6, parts = [], typed = 0, good = 0, played = 0, flash = 0, banner = 0;
    const speed = () => 24 + wave * 7;
    const gap = () => Math.max(.7, 2.3 - wave * .17);
    const CANOPY = ['#fff6ea', '#ff5b3a', '#7fd3ff', '#ff6fa3', '#ffd23f'];

    const town = Array.from({ length: 14 }, (_, i) => ({ x: i * 36 - 6, w: rnd(26, 40), h: rnd(26, 70) }));
    const far = Array.from({ length: 10 }, (_, i) => ({ x: i * 52 - 10, w: rnd(36, 56), h: rnd(50, 110) }));

    function spawn() {
      const used = new Set(words.map(w => w.text[0]));
      const pool = WORDS.filter(w => w.length <= 3 + wave && !used.has(w[0]));
      if (!pool.length) return;
      const text = pool[Math.floor(Math.random() * pool.length)];
      ctx.font = FONT;
      const tw = ctx.measureText(text).width, half = tw / 2 + 14;
      words.push({ text, i: 0, x: rnd(half + 6, W - half - 6), y: -40, tw, v: speed() * rnd(.85, 1.15), sway: rnd(0, TAU), c: CANOPY[Math.floor(Math.random() * CANOPY.length)] });
    }

    function burst(x, y, color, n) {
      for (let i = 0; i < n; i++) {
        const a = rnd(0, TAU), v = rnd(50, 200);
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: rnd(.35, .8), color, s: rnd(2, 4.5) });
      }
    }

    function key(ch) {
      if (!live || dead || api.paused) return;
      ch = ch.toLowerCase();
      if (!/^[a-z]$/.test(ch)) return;
      typed++;
      if (!target) {
        target = words.find(w => w.text[0] === ch) || null;
        if (!target) return miss();
        target.i = 1;
      } else if (target.text[target.i] === ch) target.i++;
      else return miss();
      good++;
      if (target.i >= target.text.length) pop(target);
      else api.sfx.tap();
    }
    function miss() { combo = 0; flash = .25; api.sfx.hit(); }
    function pop(w) {
      words.splice(words.indexOf(w), 1);
      target = null;
      combo++;
      killed++;
      score += w.text.length * 10 + Math.min(combo, 10) * 5;
      api.score(score);
      api.sfx.pick();
      burst(w.x, w.y + 36, w.c, 16);
      if (killed % 10 === 0) { wave++; banner = 1.8; api.stat('wave', 'Wave', wave); api.sfx.win(); }
    }
    function land(w) {
      words.splice(words.indexOf(w), 1);
      if (target === w) target = null;
      lives--;
      combo = 0;
      flash = .4;
      api.sfx.bad();
      burst(w.x, GROUND - 6, '#ff5b3a', 22);
      api.stat('lives', 'Lives', Math.max(0, lives));
      if (lives <= 0) {
        dead = true;
        if (input) input.blur();
        const mins = Math.max(played, 1) / 60, wpm = Math.round(good / 5 / mins), acc = typed ? Math.round(good / typed * 100) : 100;
        api.after(800, () => api.over(score, { text: `${wpm} words a minute at ${acc}% accuracy, ${killed} words caught.` }));
      }
    }

    /* ---------- input ---------- */
    let input = null;
    api.pad.innerHTML = '<input class="tr-in" id="tr-in" type="text" inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="Tap here to type" aria-label="Type the falling words here">';
    input = api.pad.querySelector('#tr-in');
    api.on(input, 'input', () => { for (const ch of input.value) key(ch); input.value = ''; });
    api.on(window, 'keydown', e => {
      if (e.target === input || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ') { e.preventDefault(); return; }
      if (e.key.length === 1) { e.preventDefault(); key(e.key); }
    });
    api.on(cv, 'pointerdown', () => { if (getComputedStyle(input).display !== 'none') input.focus(); });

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
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#1d1530');
      g.addColorStop(1, '#3b2f60');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffd23f';
      ctx.globalAlpha = .9;
      ctx.beginPath(); ctx.arc(400, 92, 34, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1d1530';
      ctx.beginPath(); ctx.arc(386, 82, 30, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;

      ctx.fillStyle = '#4a3c76';
      far.forEach(b => ctx.fillRect(b.x, GROUND - b.h, b.w, b.h));
      ctx.fillStyle = '#2a2045';
      town.forEach(b => {
        ctx.fillRect(b.x, GROUND - b.h, b.w, b.h);
      });
      ctx.fillStyle = 'rgba(255,210,63,.75)';
      town.forEach((b, i) => { for (let y = GROUND - b.h + 8; y < GROUND - 10; y += 14) if ((i * 7 + y) % 3) ctx.fillRect(b.x + 6, y, 5, 6); });
      ctx.fillStyle = '#ff5b3a';
      ctx.fillRect(0, GROUND, W, H - GROUND);
      ctx.fillStyle = '#e5462a';
      ctx.fillRect(0, GROUND, W, 6);

      ctx.font = FONT;
      ctx.textBaseline = 'middle';
      for (const w of words) {
        const x = w.x + Math.sin(t * 1.4 + w.sway) * 5, y = w.y;
        const bw = w.tw + 24, cw = Math.max(46, bw * .8);
        ctx.fillStyle = w.c;
        ctx.beginPath(); ctx.ellipse(x, y, cw / 2, 22, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(29,21,48,.18)';
        ctx.beginPath(); ctx.ellipse(x + cw / 4, y, cw / 4, 22, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,246,234,.6)'; ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x - cw / 2 + 2, y); ctx.lineTo(x - bw / 2 + 8, y + 26);
        ctx.moveTo(x + cw / 2 - 2, y); ctx.lineTo(x + bw / 2 - 8, y + 26);
        ctx.moveTo(x, y); ctx.lineTo(x, y + 26);
        ctx.stroke();
        const on = w === target;
        ctx.fillStyle = on ? '#fff6ea' : '#2a2045';
        rr(x - bw / 2, y + 26, bw, 30, 9); ctx.fill();
        if (on) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; rr(x - bw / 2, y + 26, bw, 30, 9); ctx.stroke(); }
        ctx.textAlign = 'left';
        const done = w.text.slice(0, w.i), rest = w.text.slice(w.i), tx = x - w.tw / 2;
        ctx.fillStyle = '#ff5b3a';
        ctx.fillText(done, tx, y + 42);
        ctx.fillStyle = on ? '#1d1530' : '#fff6ea';
        ctx.fillText(rest, tx + ctx.measureText(done).width, y + 42);
      }
      ctx.textBaseline = 'alphabetic';

      for (const p of parts) { ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2.5)); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); }
      ctx.globalAlpha = 1;

      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < lives ? '#ff6fa3' : 'rgba(255,246,234,.2)';
        const hx = W - 24 - i * 26, hy = 24;
        ctx.beginPath(); ctx.moveTo(hx, hy + 8); ctx.bezierCurveTo(hx - 14, hy - 2, hx - 6, hy - 12, hx, hy - 4); ctx.bezierCurveTo(hx + 6, hy - 12, hx + 14, hy - 2, hx, hy + 8); ctx.fill();
      }
      ctx.textAlign = 'left';
      ctx.font = '600 14px Rubik, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,246,234,.75)';
      ctx.fillText('Wave ' + wave + (combo > 1 ? '   Combo ×' + combo : ''), 14, 30);
      if (banner > 0) {
        ctx.globalAlpha = Math.min(1, banner);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd23f';
        ctx.font = '40px Bungee, "Arial Black", sans-serif';
        ctx.fillText('Wave ' + wave, W / 2, 280);
        ctx.globalAlpha = 1;
      }
      if (flash > 0) { ctx.strokeStyle = `rgba(255,91,58,${flash * 2})`; ctx.lineWidth = 10; ctx.strokeRect(5, 5, W - 10, H - 10); }
    }

    api.stat('lives', 'Lives', lives);
    api.stat('wave', 'Wave', 1);

    api.loop(dt => {
      t += dt;
      flash = Math.max(0, flash - dt);
      banner = Math.max(0, banner - dt);
      if (live && !dead) {
        played += dt;
        next -= dt;
        if (next <= 0) { spawn(); next = gap() * rnd(.8, 1.2); }
        for (const w of words.slice()) { w.y += w.v * dt; if (w.y + 56 > GROUND) land(w); if (dead) break; }
      }
      for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt; }
      parts = parts.filter(p => p.life > 0);
      draw();
    });

    function go() {
      api.hide();
      api.begin();
      live = true;
      if (getComputedStyle(input).display !== 'none') input.focus();
    }
    if (api.again) go();
    else api.overlay({ title: 'Type Rush', text: 'Type the falling words before they land. Start typing any word and finish it.', buttons: [{ label: 'Start', fn: go }] });
  },
});
