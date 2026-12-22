/* Code Crack: find the phone's secret four-digit code from right-spot and wrong-spot clues. */
'use strict';

{
  function row(L, x, y, g) {
    L.text(g.guess, x, y);
    let px = x + 19;
    for (let i = 0; i < g.bulls; i++, px += 6) L.rect(px, y, 5, 5);
    for (let i = 0; i < g.cows; i++, px += 6) L.box(px, y, 5, 5);
    if (!g.bulls && !g.cows) L.text('-', px, y);
  }
  function board(L, list, input, { tries = 10, cursor = false, hint = '* DEL   # TRY', reveal = '' } = {}) {
    L.clear();
    L.text(`GUESS ${Math.min(list.length + 1, tries)}/${tries}`, 2, 1);
    L.text(reveal || 'CODE ????', 118, 1, { align: 'right' });
    L.rect(0, 7, 120, 1);
    list.forEach((g, i) => row(L, i < 5 ? 3 : 63, 10 + (i % 5) * 8, g));
    L.rect(60, 9, 1, 40);
    L.rect(0, 50, 120, 1);
    for (let i = 0; i < 4; i++) {
      const x = 33 + i * 14;
      if (input[i] != null) L.text(input[i], x + 1, 54, { scale: 2 });
      if (!(cursor && i === input.length)) L.rect(x, 66, 8, 1);
    }
    L.text(hint, 60, 72, { align: 'center' });
  }
  function clues(code, guess) {
    let bulls = 0, cows = 0;
    for (let i = 0; i < 4; i++) {
      if (guess[i] === code[i]) bulls++;
      else if (code.includes(guess[i])) cows++;
    }
    return { guess, bulls, cows };
  }

  Arcade.add({
    id: 'code-crack',
    title: 'Code Crack',
    cat: 'Pocket classic',
    retro: true,
    ctl: 'number keys, * to delete, # to try',
    color: '#1d8f82',
    label: 'Tries',
    lower: true,
    blurb: 'The phone picks a secret four-digit code. Each guess tells you how many digits are in the right spot and how many are in the code but in the wrong spot.',
    howto: [
      'The code has four different digits, 0 to 9. Type a guess with the number keys on the keypad or your keyboard.',
      'Press <kbd>#</kbd> or <kbd>Enter</kbd> to try it, and <kbd>*</kbd> or <kbd>Backspace</kbd> to delete a digit.',
      'A filled square means a digit is right and in the right spot. An empty square means the digit is in the code, but somewhere else. A dash means none of the digits are in it.',
      'You have ten guesses. Your best is the fewest guesses you needed.',
    ],
    thumb(L) {
      const code = '4701';
      const list = ['1234', '5670', '7401', '4710'].map(g => clues(code, g));
      board(L, list, ['4', '7'], { cursor: false });
    },

    create(api) {
      const L = api.lcd();
      const TRIES = 10;
      const digits = '0123456789'.split('');
      for (let i = digits.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [digits[i], digits[j]] = [digits[j], digits[i]]; }
      const code = digits.slice(0, 4).join('');
      let list = [], input = [], live = false, done = false, msg = '', msgT = 0, t = 0;

      function say(m) { msg = m; msgT = 1.3; api.sfx.bad(); }
      function submit() {
        if (input.length < 4) return say('FOUR DIGITS');
        const g = clues(code, input.join(''));
        list.push(g);
        input = [];
        api.score(list.length);
        if (g.bulls === 4) {
          done = true;
          live = false;
          api.sfx.win();
          const n = list.length;
          api.after(1100, () => api.over(n, { title: 'Code cracked!', big: `Cracked in ${n} ${n === 1 ? 'try' : 'tries'}`, text: `The code was ${code}.` }));
        } else if (list.length >= TRIES) {
          done = true;
          live = false;
          api.after(1100, () => api.over(0, { title: 'Out of tries', save: false, big: `The code was ${code}`, text: 'A fresh code is waiting.' }));
        } else api.sfx.drop();
      }
      api.onPad(k => {
        if (!live) return;
        if (/^[0-9]$/.test(k)) {
          if (input.length >= 4) return say('# TO TRY');
          if (input.includes(k)) return say('NO REPEATS');
          input.push(k);
          api.sfx.tap();
        } else if (k === '*' || k === 'back') { if (input.pop() != null) api.sfx.tap(); }
        else if (k === '#' || k === 'ok') submit();
      });

      api.pad.innerHTML = '<p class="pk-note">A filled square: right digit, right spot. An empty square: right digit, wrong spot.</p>';

      api.loop(dt => {
        t += dt;
        if (msgT > 0) msgT -= dt;
        board(L, list, input, {
          tries: TRIES,
          cursor: live && Math.floor(t * 2.5) % 2 === 0,
          hint: msgT > 0 ? msg : done ? (list.length && list[list.length - 1].bulls === 4 ? 'CRACKED!' : 'NO MORE TRIES') : '* DEL   # TRY',
          reveal: done ? 'CODE ' + code : '',
        });
      });

      function go() { api.hide(); api.begin(); live = true; }
      if (api.again) go();
      else api.overlay({ title: 'Code Crack', text: 'Find the four-digit code. Every digit is different. You have ten guesses.', buttons: [{ label: 'Start', fn: go }] });
    },
  });
}
