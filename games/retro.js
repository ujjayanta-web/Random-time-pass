/* =============================================================
   Pocket classics: a tiny monochrome LCD shared by the old-phone
   games. 120 x 80 pixels, a 3 x 5 pixel font, and the soft
   after-glow that old LCD pixels had when they switched off.
   ============================================================= */
'use strict';

const RetroLCD = (() => {
  // 3 x 5 glyphs, read row by row (1 = pixel on)
  const F = {
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
    F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
    K: '101101110101101', L: '100100100100111', M: '101111101101101', N: '110101101101101', O: '010101101101010',
    P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
    U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
    Z: '111001010100111',
    0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001',
    5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110',
    ' ': '000000000000000', '.': '000000000000010', ',': '000000000010100', ':': '000010000010000', '!': '010010010000010',
    '?': '110001010000010', '-': '000000111000000', '+': '000010111010000', '/': '001001010100100', '=': '000111000111000',
    '>': '100010001010100', '<': '001010100010001', '(': '010100100100010', ')': '010001001001010', "'": '010010000000000',
    '%': '101001010100101', '*': '000101010101000', '#': '101111101111101', '_': '000000000000111', '♥': '000101111111010',
  };
  const INK = [31, 43, 21], BG = [180, 199, 154], OFF = [170, 190, 143], SHADE = [158, 177, 133];
  const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const LEVELS = [1, .68, .4, .17].map(t => rgb(mix(BG, INK, t)));
  const grids = {};

  function grid(w, h, s, gap) {
    const key = w + 'x' + h + 'x' + s;
    if (grids[key]) return grids[key];
    const c = document.createElement('canvas');
    c.width = w * s;
    c.height = h * s;
    const b = c.getContext('2d');
    b.fillStyle = rgb(BG);
    b.fillRect(0, 0, c.width, c.height);
    b.fillStyle = rgb(OFF);
    const p = new Path2D();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.rect(x * s, y * s, s - gap, s - gap);
    b.fill(p);
    return (grids[key] = c);
  }

  class LCD {
    constructor(cv, { w = 120, h = 80, s = 8, ghost = true } = {}) {
      this.cv = cv; this.w = w; this.h = h; this.ghost = ghost;
      this.ctx = cv.getContext('2d');
      this.buf = new Uint8Array(w * h);
      this.lum = new Float32Array(w * h);
      this.resize(s);
    }
    // canvas pixels per LCD pixel; a 1px gap between LCD pixels once they are big enough
    resize(s) {
      s = Math.max(2, Math.min(12, Math.round(s)));
      if (s === this.s) return;
      this.s = s;
      this.gap = s >= 3 ? 1 : 0;
      this.cv.width = this.w * s;
      this.cv.height = this.h * s;
      this.bg = grid(this.w, this.h, s, this.gap);
    }
    // match the canvas to the size it is shown at, so the pixel grid stays even
    fit() {
      const r = this.cv.getBoundingClientRect();
      if (r.width > 0) this.resize(r.width * (window.devicePixelRatio || 1) / this.w);
    }
    clear() { this.buf.fill(0); }
    px(x, y, v = 1) {
      x = Math.floor(x); y = Math.floor(y);
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.buf[y * this.w + x] = v ? 1 : 0;
    }
    get(x, y) {
      x = Math.floor(x); y = Math.floor(y);
      return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.buf[y * this.w + x] : 0;
    }
    rect(x, y, w, h, v = 1) {
      x = Math.floor(x); y = Math.floor(y);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, v);
    }
    box(x, y, w, h, v = 1) {
      x = Math.floor(x); y = Math.floor(y);
      for (let i = 0; i < w; i++) { this.px(x + i, y, v); this.px(x + i, y + h - 1, v); }
      for (let j = 0; j < h; j++) { this.px(x, y + j, v); this.px(x + w - 1, y + j, v); }
    }
    line(x0, y0, x1, y1, v = 1) {
      x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.floor(x1); y1 = Math.floor(y1);
      const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
      let e = dx + dy;
      for (let n = 0; n < 400; n++) {
        this.px(x0, y0, v);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * e;
        if (e2 >= dy) { e += dy; x0 += sx; }
        if (e2 <= dx) { e += dx; y0 += sy; }
      }
    }
    circle(cx, cy, r, fill = true, v = 1) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy);
        if (fill ? d <= r + .3 : Math.abs(d - r) < .55) this.px(cx + dx, cy + dy, v);
      }
    }
    // rows of '#' (on) and '.' (off); 'o' clears a pixel
    sprite(rows, x, y, { v = 1, flip = false } = {}) {
      x = Math.floor(x); y = Math.floor(y);
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const ch = row[flip ? row.length - 1 - i : i];
          if (ch === '#') this.px(x + i, y + j, v);
          else if (ch === 'o') this.px(x + i, y + j, v ? 0 : 1);
        }
      });
    }
    measure(str, scale = 1) { return Math.max(0, String(str).length * 4 * scale - scale); }
    text(str, x, y, { v = 1, align = 'left', scale = 1 } = {}) {
      str = String(str).toUpperCase();
      const w = this.measure(str, scale);
      x = Math.floor(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x);
      for (const ch of str) {
        const g = F[ch];
        if (g) for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') this.rect(x + i * scale, y + j * scale, scale, scale, v);
        x += 4 * scale;
      }
      return w;
    }
    pos(e) {
      const r = this.cv.getBoundingClientRect();
      return { x: Math.floor((e.clientX - r.left) * this.w / r.width), y: Math.floor((e.clientY - r.top) * this.h / r.height) };
    }
    render(dt = 1) {
      const { buf, lum, w, s, ctx } = this, d = s - this.gap;
      const keep = this.ghost ? Math.exp(-dt * 20) : 0;
      const paths = LEVELS.map(() => new Path2D()), shade = new Path2D(), o = Math.max(1, s * .2);
      for (let i = 0; i < buf.length; i++) {
        const l = (lum[i] = buf[i] ? 1 : lum[i] * keep);
        if (l < .06) continue;
        const x = (i % w) * s, y = ((i / w) | 0) * s;
        const k = l > .9 ? 0 : l > .55 ? 1 : l > .25 ? 2 : 3;
        paths[k].rect(x, y, d, d);
        if (!k && this.gap) shade.rect(x + o, y + o, d, d);
      }
      ctx.drawImage(this.bg, 0, 0);
      ctx.fillStyle = rgb(SHADE);
      ctx.fill(shade);
      paths.forEach((p, k) => { ctx.fillStyle = LEVELS[k]; ctx.fill(p); });
    }
  }
  return LCD;
})();
