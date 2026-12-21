/* Memory Grid: flip cards two at a time and find all twelve pairs as fast as you can. */
'use strict';

Arcade.add({
  id: 'memory',
  title: 'Memory Grid',
  cat: 'Puzzle',
  ctl: 'click or tap',
  color: '#ff6fa3',
  ar: 1.5,
  label: 'Time',
  bestLabel: 'Best time',
  lower: true,
  fmt: s => {
    s = Math.max(0, Math.round(+s || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  },
  blurb: 'Twenty-four cards, twelve pairs. Flip two at a time, remember where everything is, and beat your best time.',
  howto: [
    'Click or tap a card to turn it over, then turn over a second one.',
    'If the two match they stay face up. If not, they turn back after a moment.',
    'The clock starts with your first card. Find all twelve pairs to stop it.',
    'With a keyboard, move between cards with <kbd>Tab</kbd> and flip with <kbd>Enter</kbd>.',
  ],
  art: `<svg viewBox="0 0 320 200" aria-hidden="true">
    <rect width="320" height="200" fill="#e85a90"/>
    <circle cx="30" cy="190" r="120" fill="#f0679b"/>
    <g transform="translate(58 46) rotate(-10)"><rect width="70" height="94" rx="12" fill="#c23a6a"/><rect width="70" height="90" rx="12" fill="#ff8fb8"/><g fill="#fff6ea"><circle cx="24" cy="30" r="5"/><circle cx="46" cy="60" r="5"/><circle cx="35" cy="45" r="5"/></g></g>
    <g transform="translate(130 38)"><rect width="70" height="94" rx="12" fill="#1a1230"/><rect width="70" height="90" rx="12" fill="#2a2045"/><path d="M35 70 L18 53a11 11 0 0 1 17-13a11 11 0 0 1 17 13Z" fill="#ff5b6e"/></g>
    <g transform="translate(204 50) rotate(9)"><rect width="70" height="94" rx="12" fill="#1a1230"/><rect width="70" height="90" rx="12" fill="#2a2045"/><path d="M35 70 L18 53a11 11 0 0 1 17-13a11 11 0 0 1 17 13Z" fill="#ff5b6e"/></g>
    <path d="M276 34l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#fff6ea"/>
  </svg>`,

  create(api) {
    const ICONS = [
      ['#ffd23f', '<circle cx="20" cy="20" r="8"/><path d="M20 3v5M20 32v5M3 20h5M32 20h5M8 8l3.5 3.5M28.5 28.5L32 32M8 32l3.5-3.5M28.5 11.5L32 8" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>', 'sun'],
      ['#ff5b6e', '<path d="M20 34L6.5 20.5a8.5 8.5 0 0 1 13.5-10a8.5 8.5 0 0 1 13.5 10Z"/>', 'heart'],
      ['#c3a4ff', '<path d="M26 5a15 15 0 1 0 9 23A12 12 0 0 1 26 5Z"/>', 'moon'],
      ['#ffa94d', '<path d="M20 4l4.7 10 10.8 1.2-8 7.3 2.3 10.6L20 27.6l-9.8 5.5 2.3-10.6-8-7.3 10.8-1.2Z"/>', 'star'],
      ['#7fd3ff', '<path d="M20 4C14 13 10 18 10 24a10 10 0 0 0 20 0c0-6-4-11-10-20Z"/>', 'drop'],
      ['#7be0c0', '<path d="M20 4l14 8v16l-14 8-14-8V12Z"/>', 'hexagon'],
      ['#fff6ea', '<path d="M23 3L9 23h9l-3 14 16-21h-10Z"/>', 'bolt'],
      ['#ff8fb8', '<path d="M20 4l15 16-15 16L5 20Z"/>', 'diamond'],
      ['#6f8cff', '<circle cx="20" cy="20" r="11" fill="none" stroke="currentColor" stroke-width="6.5"/>', 'ring'],
      ['#ff6a3a', '<path d="M16 5h8v11h11v8H24v11h-8V24H5v-8h11Z"/>', 'plus'],
      ['#5ee08a', '<circle cx="14" cy="14" r="7"/><circle cx="26" cy="14" r="7"/><circle cx="14" cy="26" r="7"/><circle cx="26" cy="26" r="7"/>', 'clover'],
      ['#00c2c7', '<path d="M20 5l16 28H4Z"/>', 'triangle'],
    ];
    const back = '<svg viewBox="0 0 40 40" aria-hidden="true"><g fill="#fff6ea"><circle cx="12" cy="12" r="4.2"/><circle cx="20" cy="20" r="4.2"/><circle cx="28" cy="28" r="4.2"/></g></svg>';

    const deck = ICONS.flatMap((ic, i) => [i, i]);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }

    api.screen.innerHTML = '<div class="mm" id="mm"></div>';
    const grid = api.screen.querySelector('#mm');
    grid.innerHTML = deck.map((id, n) => {
      const [color, shape] = ICONS[id];
      return `<button class="mm-c" type="button" data-n="${n}" aria-label="Card ${n + 1}, face down"><span class="mm-in"><span class="mm-b">${back}</span><span class="mm-f"><svg viewBox="0 0 40 40" fill="currentColor" style="color:${color}" aria-hidden="true">${shape}</svg></span></span></button>`;
    }).join('');
    const cards = [...grid.children];

    let open = [], lock = false, found = 0, moves = 0, t0 = 0, secs = 0, done = false;
    api.stat('moves', 'Moves', 0);
    api.stat('pairs', 'Pairs', '0 / 12');

    function tickClock() {
      if (!t0 || done) return;
      const s = Math.floor((performance.now() - t0) / 1000);
      if (s !== secs) { secs = s; api.score(secs); }
    }
    api.every(200, tickClock);

    function flip(card) {
      const n = +card.dataset.n;
      if (lock || done || card.classList.contains('open') || card.classList.contains('done')) return;
      if (!t0) { t0 = performance.now(); api.begin(); }
      card.classList.add('open');
      card.setAttribute('aria-label', `Card ${n + 1}, ${ICONS[deck[n]][2]}`);
      api.sfx.tap();
      open.push(card);
      if (open.length < 2) return;
      moves++;
      api.stat('moves', 'Moves', moves);
      const [a, b] = open;
      open = [];
      if (deck[+a.dataset.n] === deck[+b.dataset.n]) {
        found++;
        api.stat('pairs', 'Pairs', `${found} / 12`);
        api.after(260, () => {
          [a, b].forEach(c => { c.classList.remove('open'); c.classList.add('done'); c.setAttribute('aria-disabled', 'true'); });
          api.sfx.pick();
        });
        if (found === ICONS.length) {
          done = true;
          const total = (performance.now() - t0) / 1000;
          api.score(total);
          api.after(700, () => api.over(Math.round(total), { title: 'All pairs found', text: `${moves} moves. A perfect game takes 12.` }));
        }
      } else {
        lock = true;
        api.after(750, () => {
          [a, b].forEach(c => { c.classList.remove('open'); c.setAttribute('aria-label', `Card ${+c.dataset.n + 1}, face down`); });
          lock = false;
          api.sfx.hit();
        });
      }
    }

    api.on(grid, 'click', e => {
      const c = e.target.closest('.mm-c');
      if (c) flip(c);
    });
  },
});
