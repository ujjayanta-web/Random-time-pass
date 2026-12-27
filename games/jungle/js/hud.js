// The on-screen display: points, idols, alert eyes, health, objective, prompts, banners and the maps.

const $ = s => document.querySelector(s);

export function createHud(W) {
  const el = {
    hud: $('#hud'), pts: $('#h-pts'), idols: $('#h-idols'), alert: $('#h-alert'), hp: $('#h-hp'), hpWrap: $('#h-hpw'),
    obj: $('#h-obj'), title: $('#h-title'), text: $('#h-text'), timer: $('#h-timer'), count: $('#h-count'), meter: $('#h-meter'),
    prompt: $('#h-prompt'), banner: $('#h-banner'), toast: $('#h-toast'), place: $('#h-place'), speed: $('#h-speed'), flash: $('#h-flash'),
    mini: $('#minimap'), big: $('#bigmap'), bigCanvas: $('#bigmap canvas'), touch: $('#touch'),
  };
  const mctx = el.mini.getContext('2d');
  const MAP = W.MAP, MK = W.MAPPX / MAP.size;   // map pixels per metre
  let zoom = 'world';
  $('#bm-zoom')?.addEventListener('click', () => { zoom = zoom === 'world' ? 'near' : 'world'; });
  let bannerT = 0, toastT = 0, lastToast = '', placeT = 0, lastPlace = null, flashT = 0, lastHTML = {};
  const set = (k, html) => { if (lastHTML[k] !== html) { lastHTML[k] = html; el[k].innerHTML = html; } };

  function banner(title, sub = '', kind = '') {
    el.banner.className = 'banner on ' + kind;
    el.banner.innerHTML = `<h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}`;
    bannerT = 3.8;
  }
  function toast(msg) {
    if (msg === lastToast && toastT > 0) { toastT = Math.max(toastT, 1.2); return; }
    lastToast = msg;
    el.toast.textContent = msg;
    el.toast.classList.add('on');
    toastT = 3;
  }
  function flash() { flashT = 0.5; }

  /* ---------- map drawing helpers ---------- */
  const DOT = { start: '#ffd23f', goal: '#4fe08a', poacher: '#e24a3b', jeep: '#f4f1e6', boat: '#9fe0ff', idol: '#ffd23f', base: '#6fd06a' };
  function arrow(c, x, y, ang, size, fill) {
    c.save();
    c.translate(x, y);
    c.rotate(ang);
    c.beginPath();
    c.moveTo(0, -size); c.lineTo(size * 0.7, size * 0.75); c.lineTo(0, size * 0.35); c.lineTo(-size * 0.7, size * 0.75); c.closePath();
    c.fillStyle = fill; c.fill();
    c.lineWidth = 1.5; c.strokeStyle = '#1b2414'; c.stroke();
    c.restore();
  }
  function star(c, x, y, r, fill) {
    c.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.closePath(); c.fillStyle = fill; c.fill(); c.strokeStyle = '#1b2414'; c.lineWidth = 1.2; c.stroke();
  }

  function drawMini(S) {
    const c = mctx, R = el.mini.width / 2, scale = 0.95 * (R / 100);   // pixels per metre
    const px = S.player.x, pz = S.player.z;
    const phi = Math.atan2(Math.cos(S.camYaw), Math.sin(S.camYaw)), th = -Math.PI / 2 - phi;
    const ct = Math.cos(th), st = Math.sin(th);
    const toMini = (x, z) => { const dx = (x - px) * scale, dz = (z - pz) * scale; return [R + dx * ct - dz * st, R + dx * st + dz * ct]; };
    c.clearRect(0, 0, R * 2, R * 2);
    c.save();
    c.beginPath(); c.arc(R, R, R - 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#1f6f86'; c.fillRect(0, 0, R * 2, R * 2);
    c.translate(R, R);
    c.rotate(th);
    const s = scale / MK;
    c.drawImage(W.mapCanvas, -(px - MAP.x0) * MK * s, -(pz - MAP.z0) * MK * s, W.MAPPX * s, W.MAPPX * s);
    c.restore();
    c.save();
    c.beginPath(); c.arc(R, R, R - 2, 0, Math.PI * 2); c.clip();
    // nearby idols, vehicles and poachers
    for (const it of S.idols) if (!it.taken && Math.hypot(it.x - px, it.z - pz) < 55) { const [x, y] = toMini(it.x, it.z); star(c, x, y, 4, DOT.idol); }
    if (!S.player.vehicle) for (const v of [...S.jeeps, ...S.boats]) { if (v.driver) continue; const [x, y] = toMini(v.x, v.z); c.fillStyle = v.kind === 'jeep' ? DOT.jeep : DOT.boat; c.fillRect(x - 3, y - 3, 6, 6); c.strokeStyle = '#1b2414'; c.lineWidth = 1; c.strokeRect(x - 3, y - 3, 6, 6); }
    for (const v of S.poJeeps) if (v.ai === 'chase') { const [x, y] = toMini(v.x, v.z); c.beginPath(); c.arc(x, y, 4.5, 0, Math.PI * 2); c.fillStyle = DOT.poacher; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.stroke(); }
    for (const p of S.foot) if (p.ai === 'chase' && p.dizzy <= 0) { const [x, y] = toMini(p.x, p.z); c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fillStyle = DOT.poacher; c.fill(); }
    c.restore();
    // targets, clamped to the rim when far away
    const targets = S.targets.length ? S.targets : [];
    for (const t of targets) {
      let [x, y] = toMini(t.x, t.z);
      const dx = x - R, dy = y - R, d = Math.hypot(dx, dy), lim = R - 9;
      const col = S.mission ? DOT.goal : DOT.start;
      if (d > lim) { x = R + dx / d * lim; y = R + dy / d * lim; arrow(mctx, x, y, Math.atan2(dy, dx) + Math.PI / 2, 7, col); }
      else { c.beginPath(); c.arc(x, y, 5.5, 0, Math.PI * 2); c.fillStyle = col; c.fill(); c.lineWidth = 2; c.strokeStyle = '#1b2414'; c.stroke(); }
    }
    const pyaw = S.player.vehicle ? S.player.vehicle.yaw : S.player.yaw;
    const pa = Math.atan2(Math.cos(pyaw), Math.sin(pyaw)) + th + Math.PI / 2;
    arrow(c, R, R, pa, 7.5, '#ffffff');
    // north marker
    const [nx, ny] = (() => { const a = th - Math.PI / 2; return [R + Math.cos(a) * (R - 11), R + Math.sin(a) * (R - 11)]; })();
    c.font = 'bold 12px Rubik, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#1b2414'; c.beginPath(); c.arc(nx, ny, 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.fillText('N', nx, ny + 0.5);
  }

  function drawBig(S) {
    const cv = el.bigCanvas, box = cv.parentElement.getBoundingClientRect();
    const used = el.big.querySelector('.bm-head').offsetHeight + el.big.querySelector('.bm-legend').offsetHeight + parseFloat(getComputedStyle(el.big).paddingTop) + parseFloat(getComputedStyle(el.big).paddingBottom) + 24;
    const size = Math.max(120, Math.floor(Math.min(box.width - 32, box.height - used)));
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== size * dpr) { cv.width = cv.height = size * dpr; cv.style.width = cv.style.height = size + 'px'; cv.previousElementSibling.style.width = size + 'px'; }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#1f6f86'; c.fillRect(0, 0, size, size);
    // the whole sea, or a closer look around you
    const isle = W.isles.find(s => Math.hypot(S.player.x - s.x, S.player.z - s.z) < s.R * 1.5);
    const span = zoom === 'world' ? MAP.size : isle ? 460 : 960;
    const cx = zoom === 'world' ? MAP.x0 + MAP.size / 2 : isle ? isle.x : Math.max(MAP.x0 + span / 2, Math.min(MAP.x0 + MAP.size - span / 2, S.player.x * 0.3));
    const cz = zoom === 'world' ? MAP.z0 + MAP.size / 2 : isle ? isle.z : Math.max(MAP.z0 + span / 2, Math.min(MAP.z0 + MAP.size - span / 2, S.player.z * 0.3));
    const vx = cx - span / 2, vz = cz - span / 2;
    c.drawImage(W.mapCanvas, (vx - MAP.x0) * MK, (vz - MAP.z0) * MK, span * MK, span * MK, 0, 0, size, size);
    const P = (x, z) => [(x - vx) / span * size, (z - vz) / span * size];
    const label = (text, x, y, fill, px, weight = 600) => {
      c.font = `${weight} ${px}px Rubik, system-ui, sans-serif`;
      c.lineWidth = 3.5; c.strokeStyle = 'rgba(20,30,15,.85)'; c.strokeText(text, x, y); c.fillStyle = fill; c.fillText(text, x, y);
    };
    const fs = Math.max(11, size / (zoom === 'world' ? 64 : 52));
    c.textAlign = 'center';
    for (const k in W.SITES) {
      const s = W.SITES[k], [x, y] = P(s.x, s.z);
      c.fillStyle = k === 'base' ? DOT.base : k.startsWith('camp') ? '#e24a3b' : '#f4e3b0';
      c.beginPath(); c.arc(x, y, zoom === 'world' ? 3.5 : 5, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#1b2414'; c.lineWidth = 1.5; c.stroke();
      if (zoom !== 'world' || k === 'base') label(s.name, x, y - 9, '#fff', fs);
    }
    { const [x, y] = P(W.LAKE.x, W.LAKE.z); if (zoom !== 'world') label(W.LAKE.name, x, y + 4, '#d8f4ff', fs); }
    for (const s of W.isles) {
      const [x, y] = P(s.x, s.z);
      if (zoom === 'world') label(s.name, x, y + s.R / span * size + fs + 4, '#ffe9a8', fs * 1.25, 700);
      else for (const p of s.places.slice(1)) { const [a, b] = P(p.x, p.z); c.fillStyle = '#f4e3b0'; c.beginPath(); c.arc(a, b, 4, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#1b2414'; c.lineWidth = 1.5; c.stroke(); label(p.name, a, b - 9, '#fff', fs); }
    }
    if (zoom === 'world') { const [x, y] = P(0, 0); label('Emerald Isle', x, y + 440 / span * size + fs + 2, '#ffe9a8', fs * 1.25, 700); }
    const h2 = el.big.querySelector('h2'), title = zoom === 'world' ? 'Emerald Sea' : isle ? isle.name : 'Emerald Isle';
    if (h2.textContent !== title) h2.textContent = title;
    const zb = $('#bm-zoom'); if (zb) { const t = zoom === 'world' ? 'Zoom in' : 'Whole sea'; if (zb.textContent !== t) zb.textContent = t; }
    for (const v of S.boats) if (!v.driver) { const [x, y] = P(v.x, v.z); c.fillStyle = DOT.boat; c.fillRect(x - 3, y - 3, 6, 6); c.strokeStyle = '#1b2414'; c.lineWidth = 1; c.strokeRect(x - 3, y - 3, 6, 6); }
    for (const t of S.targets) { const [x, y] = P(t.x, t.z); c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); c.fillStyle = S.mission ? DOT.goal : DOT.start; c.fill(); c.lineWidth = 2; c.strokeStyle = '#1b2414'; c.stroke(); }
    for (const v of S.poJeeps) if (v.ai === 'chase') { const [x, y] = P(v.x, v.z); c.beginPath(); c.arc(x, y, 4.5, 0, Math.PI * 2); c.fillStyle = DOT.poacher; c.fill(); }
    const [x, y] = P(S.player.x, S.player.z);
    const pyaw = S.player.vehicle ? S.player.vehicle.yaw : S.player.yaw;
    arrow(c, x, y, Math.atan2(Math.cos(pyaw), Math.sin(pyaw)) + Math.PI / 2, 9, '#ffffff');
  }

  return {
    el, banner, toast, flash,
    showMap(on) { el.big.hidden = !on; },
    get mapOpen() { return !el.big.hidden; },
    show(on) { el.hud.hidden = !on; },
    update(dt, S) {
      set('pts', String(S.points));
      set('idols', `${S.idolCount}<small>/${S.idols.length}</small>`);
      const lvl = S.alert.level, fading = lvl > 0 && S.alert.unseen > 2.5;
      set('alert', [0, 1, 2].map(i => `<i class="${i < lvl ? 'on' : ''}"></i>`).join(''));
      el.alert.classList.toggle('fade', fading);
      el.alert.classList.toggle('safe', S.alert.safe && lvl > 0);
      el.alert.title = lvl ? 'Poachers are after you' : 'Nobody is after you';
      const hp = Math.max(0, S.player.health);
      el.hp.style.width = hp + '%';
      el.hp.style.background = hp > 55 ? '#62d26f' : hp > 25 ? '#f2c230' : '#e24a3b';
      // objective
      if (S.ui.title || S.ui.text) {
        el.obj.classList.add('on');
        set('title', S.ui.title || '');
        set('text', (S.ui.text || '') + (S.ui.count ? ` <b>${S.ui.count}</b>` : ''));
        if (S.ui.timer != null) { const t = Math.max(0, S.ui.timer); set('timer', `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`); el.timer.classList.toggle('low', t < 10); }
        else set('timer', '');
        // a bar for things like warmth: { label, v from 0 to 1, color }
        const m = S.ui.meter;
        el.meter.hidden = !m;
        if (m) {
          el.meter.firstChild.textContent = m.label;
          const bar = el.meter.querySelector('i');
          bar.style.width = Math.round(Math.max(0, Math.min(1, m.v)) * 100) + '%';
          bar.style.background = m.color || '';
          el.meter.classList.toggle('low', !!m.low);
        }
      } else el.obj.classList.remove('on');
      // prompt
      set('prompt', S.prompt ? `<kbd>${S.touch ? '✋' : 'E'}</kbd> ${S.prompt}` : '');
      el.prompt.classList.toggle('on', !!S.prompt);
      // speed
      const v = S.player.vehicle;
      set('speed', v ? `${Math.round(Math.abs(v.speed) * 3.6)}<small> km/h</small>` : '');
      el.speed.classList.toggle('on', !!v);
      // place names
      let here = null, hr = 1e9;
      for (const k in W.SITES) { const s = W.SITES[k]; if (Math.hypot(S.player.x - s.x, S.player.z - s.z) < s.r) here = s.name; }
      if (Math.hypot(S.player.x - W.LAKE.x, S.player.z - W.LAKE.z) < W.LAKE.r) here = W.LAKE.name;
      // on the outer islands, the smallest named place you are in
      for (const p of W.places) if (p.r < hr && Math.hypot(S.player.x - p.x, S.player.z - p.z) < p.r) { here = p.name; hr = p.r; }
      if (here && here !== lastPlace) { el.place.textContent = here; el.place.classList.add('on'); placeT = 3; }
      lastPlace = here;
      if ((placeT -= dt) <= 0) el.place.classList.remove('on');
      if ((bannerT -= dt) <= 0) el.banner.classList.remove('on');
      if ((toastT -= dt) <= 0) el.toast.classList.remove('on');
      flashT = Math.max(0, flashT - dt);
      el.flash.style.opacity = (flashT * 1.6).toFixed(2);
      // touch button labels follow what they do
      if (S.touch) {
        const j = el.touch.querySelector('[data-k=jump]');
        const label = v ? 'Brake' : 'Jump';
        if (j.textContent !== label) j.textContent = label;
        el.touch.querySelector('[data-k=use]').classList.toggle('hot', !!S.prompt);
      }
      drawMini(S);
      if (!el.big.hidden) drawBig(S);
    },
  };
}
