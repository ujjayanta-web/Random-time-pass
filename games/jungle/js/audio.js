// All sound is made on the fly with WebAudio: jungle ambience, engines and short effects.
export function createAudio() {
  let ctx = null, master = null, on = true, vol = 0.7;
  let engine = null, amb = null, nextChirp = 0, nextBug = 0;

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = on ? vol : 0;
    master.connect(ctx.destination);
    // a bed of soft filtered noise for wind and leaves
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { b = b * 0.985 + (Math.random() * 2 - 1) * 0.015; d[i] = b * 3.2; }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    const g = ctx.createGain(); g.gain.value = 0.16;
    src.connect(lp).connect(g).connect(master);
    src.start();
    amb = { g, lp };
    // engine: two detuned saws through a low-pass
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), ef = ctx.createBiquadFilter(), eg = ctx.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 50; o2.frequency.value = 25;
    ef.type = 'lowpass'; ef.frequency.value = 400; ef.Q.value = 2;
    eg.gain.value = 0;
    const o2g = ctx.createGain(); o2g.gain.value = 0.5;
    o1.connect(ef); o2.connect(o2g).connect(ef); ef.connect(eg).connect(master);
    o1.start(); o2.start();
    engine = { o1, o2, ef, eg };
  }
  function resume() { init(); if (ctx?.state === 'suspended') ctx.resume(); }

  function tone(f0, f1, dur, { type = 'sine', gain = 0.2, delay = 0, attack = 0.01 } = {}) {
    if (!ctx || !on) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, { gain = 0.3, freq = 1200, q = 0.8, type = 'bandpass', delay = 0, sweep = 0 } = {}) {
    if (!ctx || !on) return;
    const t = ctx.currentTime + delay, n = Math.ceil(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = buf; f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    g.gain.value = gain;
    s.connect(f).connect(g).connect(master);
    s.start(t);
  }
  const SFX = {
    jump: () => tone(260, 420, 0.12, { type: 'triangle', gain: 0.08 }),
    door: () => { noise(0.08, { gain: 0.25, freq: 600 }); tone(140, 90, 0.08, { type: 'square', gain: 0.05 }); },
    splash: () => noise(0.5, { gain: 0.35, freq: 1500, sweep: 400, q: 0.5 }),
    crash: k => { const g = Math.min(0.6, 0.12 + (k || 8) * 0.025); noise(0.35, { gain: g, freq: 300, q: 0.7, type: 'lowpass' }); noise(0.15, { gain: g * 0.6, freq: 2400 }); },
    thud: () => noise(0.2, { gain: 0.3, freq: 160, type: 'lowpass' }),
    tackle: () => { noise(0.18, { gain: 0.35, freq: 500 }); tone(220, 110, 0.2, { type: 'square', gain: 0.06 }); },
    bonk: () => { tone(900, 300, 0.18, { type: 'square', gain: 0.07 }); tone(1300, 1700, 0.25, { type: 'sine', gain: 0.06, delay: 0.08 }); },
    hey: () => { tone(420, 520, 0.1, { type: 'triangle', gain: 0.08 }); tone(520, 380, 0.14, { type: 'triangle', gain: 0.08, delay: 0.1 }); },
    idol: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.18, { type: 'triangle', gain: 0.12, delay: i * 0.07 })),
    pickup: () => [392, 523, 659].forEach((f, i) => tone(f, f * 1.01, 0.2, { type: 'triangle', gain: 0.12, delay: i * 0.08 })),
    ring: () => { tone(660, 990, 0.16, { type: 'sine', gain: 0.14 }); tone(990, 1320, 0.16, { type: 'sine', gain: 0.1, delay: 0.08 }); },
    ok: () => tone(520, 780, 0.14, { type: 'triangle', gain: 0.1 }),
    cage: () => { noise(0.12, { gain: 0.25, freq: 2000 }); [700, 900, 1200, 1500].forEach((f, i) => tone(f, f * 1.4, 0.1, { gain: 0.06, delay: 0.1 + i * 0.06 })); },
    alert: () => { tone(740, 740, 0.12, { type: 'square', gain: 0.06 }); tone(560, 560, 0.16, { type: 'square', gain: 0.06, delay: 0.14 }); },
    calm: () => tone(500, 380, 0.3, { type: 'sine', gain: 0.07 }),
    pass: () => [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, { type: 'triangle', gain: 0.13, delay: i * 0.11 })),
    fail: () => [392, 330, 262].forEach((f, i) => tone(f, f * 0.98, 0.3, { type: 'triangle', gain: 0.12, delay: i * 0.16 })),
    hurt: () => tone(300, 160, 0.18, { type: 'sawtooth', gain: 0.06 }),
    horn: () => { tone(330, 330, 0.35, { type: 'square', gain: 0.06 }); tone(415, 415, 0.35, { type: 'square', gain: 0.05 }); },
    bounce: () => { tone(220, 880, 0.22, { type: 'sine', gain: 0.12 }); tone(440, 1320, 0.18, { type: 'triangle', gain: 0.05, delay: 0.04 }); },
    sizzle: () => noise(0.5, { gain: 0.25, freq: 3000, sweep: 900, q: 0.6 }),
    boom: () => { noise(0.7, { gain: 0.45, freq: 260, q: 0.6, type: 'lowpass', sweep: 60 }); tone(90, 40, 0.5, { type: 'sine', gain: 0.18 }); },
    beep: () => tone(660, 660, 0.14, { type: 'square', gain: 0.07 }),
    go: () => { tone(990, 990, 0.32, { type: 'square', gain: 0.08 }); tone(1320, 1320, 0.32, { type: 'triangle', gain: 0.05 }); },
    whoosh: () => noise(0.35, { gain: 0.18, freq: 900, sweep: 1600, q: 0.7 }),
  };

  return {
    resume,
    get enabled() { return on; },
    setEnabled(v) { on = v; if (master) master.gain.value = on ? vol : 0; },
    play(name, arg) { if (SFX[name]) SFX[name](arg); },
    // called every frame with what the player is doing
    update(dt, { vehicle, swimming, inJungle }) {
      if (!ctx || !on) return;
      const t = ctx.currentTime;
      if (vehicle) {
        const s = Math.abs(vehicle.speed), boat = vehicle.kind === 'boat';
        const f = (boat ? 70 : 42) + s * (boat ? 5.5 : 4.2);
        engine.o1.frequency.setTargetAtTime(f, t, 0.08);
        engine.o2.frequency.setTargetAtTime(f / 2, t, 0.08);
        engine.ef.frequency.setTargetAtTime(300 + s * 40, t, 0.1);
        engine.eg.gain.setTargetAtTime(vehicle.flooded ? 0 : boat ? 0.08 : 0.07, t, 0.15);
      } else engine.eg.gain.setTargetAtTime(0, t, 0.2);
      amb.g.gain.setTargetAtTime(swimming ? 0.25 : 0.14, t, 0.5);
      amb.lp.frequency.setTargetAtTime(swimming ? 350 : 800, t, 0.5);
      // birds and insects now and then
      nextChirp -= dt; nextBug -= dt;
      if (nextChirp <= 0) {
        nextChirp = 1.5 + Math.random() * 4;
        const f = 1800 + Math.random() * 2200, n = 2 + Math.floor(Math.random() * 4), g = inJungle ? 0.05 : 0.025;
        for (let i = 0; i < n; i++) tone(f, f * (1.2 + Math.random() * 0.5), 0.07 + Math.random() * 0.05, { gain: g, delay: i * 0.11 });
      }
      if (nextBug <= 0) {
        nextBug = 5 + Math.random() * 8;
        if (inJungle) for (let i = 0; i < 14; i++) tone(4200, 4300, 0.05, { type: 'square', gain: 0.008, delay: i * 0.06 });
      }
    },
  };
}
