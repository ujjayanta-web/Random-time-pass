/* Site behaviour. No libraries. */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.getElementById('year').textContent = new Date().getFullYear();

  /* ---------------- theme ---------------- */
  var themeBtn = document.getElementById('theme');
  var darkQuery = matchMedia('(prefers-color-scheme: dark)');
  function theme() { return root.getAttribute('data-theme') || (darkQuery.matches ? 'dark' : 'light'); }
  function labelTheme() {
    themeBtn.setAttribute('aria-label', theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }
  labelTheme();
  themeBtn.addEventListener('click', function () {
    var next = theme() === 'dark' ? 'light' : 'dark';
    root.classList.add('theming');
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}
    labelTheme();
    if (viewer) viewer.recolour();
    setTimeout(function () { root.classList.remove('theming'); }, 400);
  });
  darkQuery.addEventListener('change', function () { labelTheme(); if (viewer) viewer.recolour(); });

  /* ---------------- header, progress, current section ---------------- */
  var bar = document.getElementById('top-bar');
  var progress = document.getElementById('progress');
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.links a, .tabbar a'));
  var targets = navLinks.map(function (a) { return document.querySelector(a.getAttribute('href')); });
  var sectionIds = ['home', 'about', 'research', 'skills', 'education', 'contact'];
  var sections = sectionIds.map(function (id) { return document.getElementById(id); });

  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY, doc = document.documentElement;
    var max = doc.scrollHeight - innerHeight;
    progress.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
    bar.classList.toggle('scrolled', y > 8);

    var line = innerHeight * 0.4, current = sections[0];
    sections.forEach(function (s) { if (s && s.getBoundingClientRect().top <= line) current = s; });
    if (y + innerHeight >= doc.scrollHeight - 4) current = sections[sections.length - 1];
    navLinks.forEach(function (a, i) { a.classList.toggle('here', targets[i] === current); });
  }
  function askScroll() { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }
  addEventListener('scroll', askScroll, { passive: true });
  addEventListener('resize', askScroll);
  onScroll();

  /* ---------------- counters (1 → 25 g, 25 → −78 °C) ---------------- */
  function runCounter(el) {
    var from = parseFloat(el.dataset.from), to = parseFloat(el.dataset.to);
    function show(v) { el.textContent = (v < 0 ? '−' : '') + Math.abs(Math.round(v)); }
    if (reduceMotion) { show(to); return; }
    var t0 = null, dur = 2200;
    function step(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      show(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ---------------- reveal on scroll ---------------- */
  document.querySelectorAll('.ptable li').forEach(function (li, i) { li.style.setProperty('--i', i); });
  var watched = document.querySelectorAll('.reveal, .instrument, .ptable');
  function reveal(el) {
    el.classList.add('in');
    el.querySelectorAll('.count').forEach(runCounter);
  }
  if ('IntersectionObserver' in window) {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { reveal(en.target); revealObserver.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    watched.forEach(function (el) { revealObserver.observe(el); });
  } else {
    watched.forEach(reveal);
  }

  /* ---------------- course groups: folded on phones, open on desktop ---------------- */
  var phoneQuery = matchMedia('(max-width: 760px)');
  var courseGroups = document.querySelectorAll('.courses details');
  function setCourses() {
    courseGroups.forEach(function (d, i) { d.open = !phoneQuery.matches || i === 0; });
  }
  setCourses();
  phoneQuery.addEventListener('change', setCourses);

  /* ---------------- 3D molecule viewer ---------------- */
  var viewer = null;
  var canvas = document.getElementById('mol-canvas');
  if (canvas && window.MOLECULES && canvas.getContext) viewer = makeViewer(canvas);

  function makeViewer(cv) {
    var ctx = cv.getContext('2d');
    var figure = document.getElementById('molecule');
    var nameEl = document.getElementById('mol-name');
    var formulaEl = document.getElementById('mol-formula');
    var buttons = document.querySelectorAll('.mol-switch button');

    // CPK-style colours and drawing radii (Å)
    var STYLE = {
      light: { C: '#3b4252', H: '#f1f3f7', O: '#e5483d', Br: '#a3312a', N: '#3d63dd', bond: '#8a93a6', hStroke: 'rgba(14,22,40,.25)' },
      dark:  { C: '#a8b1c2', H: '#eef1f6', O: '#ff6a5c', Br: '#d0524a', N: '#7c9cff', bond: '#5d6a85', hStroke: 'rgba(0,0,0,0)' }
    };
    var RADIUS = { H: 0.26, C: 0.42, O: 0.42, N: 0.42, Br: 0.56 };
    var FORMULA = { geraniol: 'C<sub>10</sub>H<sub>18</sub>O', benzyl: 'C<sub>7</sub>H<sub>7</sub>Br' };

    var mol, extent, scaleIn = 1, colours;
    var rotX = -0.3, rotY = 0.15, velY = reduceMotion ? 0 : 0.35, velX = 0;
    var dragging = false, lastX = 0, lastY = 0, lastMove = 0, visible = true, running = false;
    var W = 0, H = 0, dpr = 1;

    function recolour() { colours = STYLE[theme()]; draw(); }

    function load(key) {
      mol = window.MOLECULES[key];
      extent = 0;
      mol.atoms.forEach(function (a) { extent = Math.max(extent, Math.hypot(a[1], a[2], a[3])); });
      nameEl.textContent = mol.name;
      formulaEl.innerHTML = FORMULA[key] || mol.formula;
      cv.setAttribute('aria-label', 'A rotating 3D ball-and-stick model of ' + mol.name.toLowerCase());
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.mol === key)); });
      scaleIn = reduceMotion ? 1 : 0.55;
      draw();
      start();
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      draw();
    }

    function shade(hex, amt) {
      var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
      function f(c) { return Math.max(0, Math.min(255, Math.round(amt > 0 ? c + (255 - c) * amt : c * (1 + amt)))); }
      return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
    }

    function draw() {
      if (!mol || !W) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      var cx = W / 2, cy = H / 2 + H * 0.04;
      var s = (Math.min(W * 0.92, H * 1.2) * 0.47 / extent) * scaleIn;
      var cX = Math.cos(rotX), sX = Math.sin(rotX), cY = Math.cos(rotY), sY = Math.sin(rotY);
      var camera = extent * 4;

      var P = mol.atoms.map(function (a) {
        var x = a[1], y = a[2], z = a[3];
        var x1 = x * cY + z * sY, z1 = -x * sY + z * cY;          // turn about y
        var y2 = y * cX - z1 * sX, z2 = y * sX + z1 * cX;          // tilt about x
        var p = camera / (camera - z2);
        return { el: a[0], x: cx + x1 * s * p, y: cy - y2 * s * p, z: z2, p: p };
      });

      var items = [];
      mol.bonds.forEach(function (b) { items.push({ kind: 'b', z: (P[b[0]].z + P[b[1]].z) / 2 - 0.01, b: b }); });
      P.forEach(function (q, i) { items.push({ kind: 'a', z: q.z, i: i }); });
      items.sort(function (m, n) { return m.z - n.z; });

      var depthFade = function (z) { return 0.55 + 0.45 * (z + extent) / (2 * extent); };

      items.forEach(function (it) {
        if (it.kind === 'b') {
          var A = P[it.b[0]], B = P[it.b[1]], order = it.b[2];
          var dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
          var nx = -dy / len, ny = dx / len;
          var w = 0.11 * s * (A.p + B.p) / 2;
          var offsets = order === 2 ? [-w * 1.05, w * 1.05] : order === 3 ? [-w * 1.6, 0, w * 1.6] : [0];
          var lw = order === 1 ? w : w * 0.72;
          ctx.globalAlpha = depthFade(it.z);
          offsets.forEach(function (o) {
            var mx = (A.x + B.x) / 2 + nx * o, my = (A.y + B.y) / 2 + ny * o;
            ctx.lineCap = 'round'; ctx.lineWidth = lw;
            ctx.strokeStyle = shade(colours[A.el] || colours.C, -0.05);
            ctx.beginPath(); ctx.moveTo(A.x + nx * o, A.y + ny * o); ctx.lineTo(mx, my); ctx.stroke();
            ctx.strokeStyle = shade(colours[B.el] || colours.C, -0.05);
            ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(B.x + nx * o, B.y + ny * o); ctx.stroke();
          });
        } else {
          var q = P[it.i], col = colours[q.el] || colours.C;
          var r = (RADIUS[q.el] || 0.4) * s * q.p;
          ctx.globalAlpha = depthFade(q.z);
          var g = ctx.createRadialGradient(q.x - r * 0.35, q.y - r * 0.4, r * 0.1, q.x, q.y, r);
          g.addColorStop(0, shade(col, 0.55));
          g.addColorStop(0.45, col);
          g.addColorStop(1, shade(col, -0.45));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
          if (q.el === 'H' && colours.hStroke) { ctx.strokeStyle = colours.hStroke; ctx.lineWidth = 1; ctx.stroke(); }
        }
      });
      ctx.globalAlpha = 1;
    }

    var last = 0;
    function frame(t) {
      var dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      if (!dragging) {
        rotY += velY * dt;
        rotX += velX * dt;
        // ease back to a gentle idle spin after a fling
        var idle = reduceMotion ? 0 : 0.35;
        velY += (idle - velY) * Math.min(1, dt * 1.2);
        velX += (0 - velX) * Math.min(1, dt * 2);
        rotX += (-0.3 - rotX) * Math.min(1, dt * 0.4);
      }
      if (scaleIn < 1) scaleIn = Math.min(1, scaleIn + (1.02 - scaleIn) * Math.min(1, dt * 6));
      draw();
      var moving = dragging || Math.abs(velY) > 0.001 || Math.abs(velX) > 0.001 || scaleIn < 1;
      if (visible && moving) requestAnimationFrame(frame);
      else { running = false; last = 0; }
    }
    function start() { if (!running && visible) { running = true; last = 0; requestAnimationFrame(frame); } }

    // drag to rotate (horizontal drags only on touch, so vertical swipes still scroll the page)
    cv.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY; lastMove = performance.now();
      cv.setPointerCapture(e.pointerId);
      figure.classList.add('touched');
      start();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var now = performance.now(), dt = Math.max(1, now - lastMove) / 1000;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      rotY += dx * 0.01;
      if (e.pointerType !== 'touch') rotX += dy * 0.01;
      velY = (dx * 0.01) / dt;
      velX = e.pointerType !== 'touch' ? (dy * 0.01) / dt : 0;
      lastX = e.clientX; lastY = e.clientY; lastMove = now;
    });
    function endDrag() {
      if (!dragging) return;
      dragging = false;
      if (performance.now() - lastMove > 80) { velY = reduceMotion ? 0 : 0.35; velX = 0; }
      velY = Math.max(-6, Math.min(6, velY));
      start();
    }
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);

    buttons.forEach(function (b) { b.addEventListener('click', function () { load(b.dataset.mol); }); });

    // pause when off-screen
    if ('IntersectionObserver' in window) {
      var molObserver = new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) start();
      });
      molObserver.observe(cv);
    }
    var molResize = new ResizeObserver(resize);
    molResize.observe(cv);

    colours = STYLE[theme()];
    resize();
    load('geraniol');
    return { recolour: recolour };
  }
})();
