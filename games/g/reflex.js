/* Reflex: wait for yellow, then tap. Five rounds, your average reaction time is the score. */
'use strict';

Arcade.add({
  id: 'reflex',
  title: 'Reflex',
  cat: 'Skill',
  ctl: 'tap, click or Space',
  color: '#7fd3ff',
  ar: 4 / 3,
  label: 'Average',
  bestLabel: 'Best average',
  lower: true,
  fmt: n => (n ? Math.round(+n) + ' ms' : '–'),
  blurb: 'Five rounds of wait, wait, wait… now! Tap the instant the panel turns yellow and see how fast you really are.',
  howto: [
    'Tap the panel, click it, or press <kbd>Space</kbd> to begin a round.',
    'The panel turns red. Wait. At a random moment it turns yellow: hit it as fast as you can.',
    'Tapping while it is still red is too soon, and that round starts again.',
    'Your score is the average of five rounds. Lower is better.',
  ],
  art: `<svg viewBox="0 0 320 200" aria-hidden="true">
    <rect width="320" height="200" fill="#5ebfee"/>
    <circle cx="260" cy="30" r="110" fill="#7fd3ff"/>
    <rect x="48" y="34" width="160" height="132" rx="18" fill="#ffd23f"/>
    <rect x="48" y="34" width="160" height="10" rx="5" fill="#fff0a8"/>
    <text x="128" y="112" text-anchor="middle" font-family="Bungee, sans-serif" font-size="30" fill="#1d1530">TAP!</text>
    <g transform="translate(250 112)"><circle r="40" fill="#1d1530"/><circle r="40" fill="none" stroke="#fff6ea" stroke-width="5"/><rect x="-6" y="-52" width="12" height="10" rx="3" fill="#fff6ea"/><path d="M0 0V-26" stroke="#ff5b3a" stroke-width="5" stroke-linecap="round"/><path d="M0 0l16 10" stroke="#fff6ea" stroke-width="4" stroke-linecap="round"/><circle r="4" fill="#fff6ea"/></g>
  </svg>`,

  create(api) {
    const ROUNDS = 5;
    api.screen.innerHTML = `<div class="rx">
      <button class="rx-pad" id="rx-pad" type="button"><b id="rx-big">Tap to start</b><span id="rx-small">Five rounds. When the panel turns yellow, hit it as fast as you can.</span></button>
      <div class="rx-rows" id="rx-rows"></div></div>`;
    const pad = api.screen.querySelector('#rx-pad'), big = api.screen.querySelector('#rx-big'), small = api.screen.querySelector('#rx-small'), rows = api.screen.querySelector('#rx-rows');

    let state = 'idle', times = [], t0 = 0, timer = 0, started = false, lastAct = 0;

    function set(cls, b, s) {
      pad.className = 'rx-pad ' + cls;
      big.textContent = b;
      small.textContent = s;
    }
    function renderRows() {
      rows.innerHTML = Array.from({ length: ROUNDS }, (_, i) => {
        const v = times[i];
        return `<div class="row"><span>Round ${i + 1}</span><div class="bar"><i style="width:${v ? Math.min(100, v / 600 * 100).toFixed(1) : 0}%"></i></div><span>${v ? Math.round(v) + ' ms' : '–'}</span></div>`;
      }).join('');
    }
    const avg = () => times.reduce((a, b) => a + b, 0) / times.length;

    function arm() {
      state = 'wait';
      set('wait', 'Wait for yellow…', `Round ${times.length + 1} of ${ROUNDS}`);
      clearTimeout(timer);
      timer = api.after(1200 + Math.random() * 2600, () => {
        state = 'go';
        set('go', 'Now!', '');
        t0 = performance.now();
        requestAnimationFrame(() => { t0 = performance.now(); });
      });
    }

    function act() {
      lastAct = performance.now();
      if (state === 'idle' || state === 'result' || state === 'early') {
        if (!started) { started = true; api.begin(); }
        if (times.length >= ROUNDS) return;
        api.sfx.tap();
        return arm();
      }
      if (state === 'wait') {
        clearTimeout(timer);
        state = 'early';
        api.sfx.bad();
        return set('early', 'Too soon!', 'That round does not count. Tap to try it again.');
      }
      if (state === 'go') {
        const ms = Math.max(1, performance.now() - t0);
        times.push(ms);
        renderRows();
        api.score(avg());
        api.sfx.pick();
        if (times.length >= ROUNDS) {
          state = 'done';
          const a = Math.round(avg()), fastest = Math.round(Math.min(...times));
          set('', Math.round(ms) + ' ms', 'That was the last round.');
          return api.after(600, () => api.over(a, { title: 'Five rounds done', text: `Fastest round: ${fastest} ms.` }));
        }
        state = 'result';
        set('', Math.round(ms) + ' ms', `Round ${times.length} of ${ROUNDS} done. Tap for the next one.`);
      }
    }

    api.on(pad, 'pointerdown', e => { if (e.button > 0) return; e.preventDefault(); act(); });
    api.on(pad, 'click', e => { if (e.detail === 0 && performance.now() - lastAct > 250) act(); });
    api.on(window, 'keydown', e => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
        if (e.target !== pad && e.target.closest && e.target.closest('button,input')) return;
        e.preventDefault();
        act();
      }
    });

    api.stat('score', 'Average', '–');
    renderRows();
  },
});
