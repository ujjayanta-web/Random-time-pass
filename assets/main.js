/* Site behaviour. No libraries. */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var viewers = [];

  document.getElementById('year').textContent = new Date().getFullYear();

  /* ---------------- theme ---------------- */
  var themeBtn = document.getElementById('theme');
  var darkQuery = matchMedia('(prefers-color-scheme: dark)');
  function theme() { return root.getAttribute('data-theme') || (darkQuery.matches ? 'dark' : 'light'); }
  function labelTheme() {
    themeBtn.setAttribute('aria-label', theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }
  function recolourAll() { viewers.forEach(function (v) { v.recolour(); }); }
  labelTheme();
  themeBtn.addEventListener('click', function () {
    var next = theme() === 'dark' ? 'light' : 'dark';
    root.classList.add('theming');
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}
    labelTheme();
    recolourAll();
    setTimeout(function () { root.classList.remove('theming'); }, 400);
  });
  darkQuery.addEventListener('change', function () { labelTheme(); recolourAll(); });

  /* ---------------- phone menu ---------------- */
  var bar = document.getElementById('top-bar');
  var nav = document.getElementById('nav');
  var menuBtn = document.getElementById('menu-btn');
  function setMenu(open) {
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.textContent = open ? 'Close' : 'Menu';
    nav.classList.toggle('open', open);
    bar.classList.toggle('menu-open', open);
  }
  menuBtn.addEventListener('click', function () { setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  document.addEventListener('click', function (e) { if (!bar.contains(e.target)) setMenu(false); });

  /* ---------------- top bar state + current section ---------------- */
  var navLinks = Array.prototype.slice.call(nav.querySelectorAll('a'));
  var targets = navLinks.map(function (a) { return document.querySelector(a.getAttribute('href')); });
  var hero = document.getElementById('home');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY, doc = document.documentElement;
    bar.classList.toggle('scrolled', y > hero.offsetHeight - 80);
    var line = innerHeight * 0.35, current = null;
    targets.forEach(function (t) { if (t && t.getBoundingClientRect().top <= line) current = t; });
    if (y + innerHeight >= doc.scrollHeight - 4) current = targets[targets.length - 1];
    navLinks.forEach(function (a, i) { a.classList.toggle('here', targets[i] === current); });
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();

  /* ---------------- gentle reveal on scroll ---------------- */
  var reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); revealObserver.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
    reveals.forEach(function (el) { revealObserver.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------------- course groups: folded on phones, open on larger screens ---------------- */
  var phoneQuery = matchMedia('(max-width: 640px)');
  var courseGroups = document.querySelectorAll('.courses details');
  function setCourses() { courseGroups.forEach(function (d, i) { d.open = !phoneQuery.matches || i === 0; }); }
  setCourses();
  phoneQuery.addEventListener('change', setCourses);

  /* ---------------- view counter ----------------
     GitHub Pages only serves files, so the number is kept by Abacus (abacus.jsn.cam),
     a free counting service. A browser adds at most one view a day, so reloads and
     repeat visits on the same day don't inflate it. Search-engine robots, and copies
     of the page opened anywhere but the live site, only read the number. Nothing about
     the visitor is stored except the date of their last view, in their own browser.
     If the service can't be reached, the counter stays hidden. */
  var views = document.getElementById('views');
  if (views && window.fetch) {
    var START = 396;   // the counter was set up at 396, so the first visit shows 397
    var COUNTER = 'https://abacus.jsn.cam/ACTION/ujjayanta-web.github.io/random-time-pass';
    var today = new Date().toLocaleDateString('en-CA');   // YYYY-MM-DD, local time
    var lastView = null;
    try { lastView = localStorage.getItem('viewed-on'); } catch (e) {}
    var onLiveSite = location.hostname === 'ujjayanta-web.github.io';
    var robot = navigator.webdriver || /bot|crawl|spider|slurp|lighthouse|headless/i.test(navigator.userAgent);
    var action = onLiveSite && !robot && lastView !== today ? 'hit' : 'get';
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : 0;
    fetch(COUNTER.replace('ACTION', action), { cache: 'no-store', referrerPolicy: 'no-referrer', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        var n = d && d.value;
        if (typeof n !== 'number' || n < 1) return;
        if (action === 'hit') { try { localStorage.setItem('viewed-on', today); } catch (e) {} }
        // the service drops a counter after about six months with no visits; if that
        // ever happens it starts again from 1, so carry on from the starting number
        if (n < START) n += START;
        showViews(n);
      })
      .catch(function () {})
      .then(function () { clearTimeout(timer); });
  }

  // show the number; the first time the footer comes into view it runs up to it
  function showViews(n) {
    var out = document.getElementById('view-count');
    function put(v) { out.textContent = Math.round(v).toLocaleString('en-IN'); }
    views.hidden = false;
    put(n);
    if (reduceMotion || !('IntersectionObserver' in window)) return;
    var watch = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      watch.disconnect();
      var from = Math.max(0, n - 50), began = performance.now(), LENGTH = 1200;
      put(from);
      requestAnimationFrame(function tick(now) {
        var t = Math.min(1, (now - began) / LENGTH);
        put(from + (n - from) * (1 - Math.pow(1 - t, 4)));   // fast at first, settling at the end
        if (t < 1) requestAnimationFrame(tick);
      });
    }, { threshold: 1 });
    watch.observe(views);
  }

  /* ---------------- 3D molecule models ---------------- */
  if (window.MOLECULES) {
    document.querySelectorAll('canvas[data-mol]').forEach(function (cv) {
      var data = window.MOLECULES[cv.dataset.mol];
      if (data && cv.getContext) viewers.push(makeViewer(cv, data));
    });
  }

  function makeViewer(cv, mol) {
    var ctx = cv.getContext('2d');
    // CPK-style colours and drawing radii (in angstroms)
    var STYLE = {
      light: { C: '#45484f', H: '#f3f4f6', O: '#d9382c', N: '#3d5fd6', hEdge: 'rgba(0,0,0,.22)' },
      dark:  { C: '#a9adb6', H: '#eef0f3', O: '#ff6a5c', N: '#7c9cff', hEdge: 'rgba(0,0,0,0)' }
    };
    var RADIUS = { H: 0.26, C: 0.42, O: 0.42, N: 0.42 };
    var colours = STYLE[theme()];
    var extent = 0;
    mol.atoms.forEach(function (a) { extent = Math.max(extent, Math.hypot(a[1], a[2], a[3])); });

    var IDLE = reduceMotion ? 0 : 0.3;
    var rotX = -0.3, rotY = 0.2, velY = IDLE, velX = 0;
    var dragging = false, lastX = 0, lastY = 0, lastMove = 0, visible = true, running = false, last = 0;
    var W = 0, H = 0, dpr = 1;

    function shade(hex, amt) {
      var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
      function f(c) { return Math.max(0, Math.min(255, Math.round(amt > 0 ? c + (255 - c) * amt : c * (1 + amt)))); }
      return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      draw();
    }

    function draw() {
      if (!W) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      var cx = W / 2, cy = H / 2;
      var s = Math.min(W, H * 1.25) * 0.44 / extent;
      var cX = Math.cos(rotX), sX = Math.sin(rotX), cY = Math.cos(rotY), sY = Math.sin(rotY);
      var camera = extent * 4;

      var P = mol.atoms.map(function (a) {
        var x = a[1], y = a[2], z = a[3];
        var x1 = x * cY + z * sY, z1 = -x * sY + z * cY;   // turn about the vertical axis
        var y2 = y * cX - z1 * sX, z2 = y * sX + z1 * cX;   // tilt about the horizontal axis
        var p = camera / (camera - z2);
        return { el: a[0], x: cx + x1 * s * p, y: cy - y2 * s * p, z: z2, p: p };
      });

      var items = [];
      mol.bonds.forEach(function (b) { items.push({ bond: b, z: (P[b[0]].z + P[b[1]].z) / 2 - 0.01 }); });
      P.forEach(function (q, i) { items.push({ atom: i, z: q.z }); });
      items.sort(function (m, n) { return m.z - n.z; });
      function fade(z) { return 0.55 + 0.45 * (z + extent) / (2 * extent); }

      items.forEach(function (it) {
        if (it.bond) {
          var A = P[it.bond[0]], B = P[it.bond[1]], order = it.bond[2];
          var dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
          var nx = -dy / len, ny = dx / len, w = 0.11 * s * (A.p + B.p) / 2;
          var offsets = order === 2 ? [-w * 1.05, w * 1.05] : order === 3 ? [-w * 1.6, 0, w * 1.6] : [0];
          ctx.globalAlpha = fade(it.z);
          ctx.lineCap = 'round';
          ctx.lineWidth = order === 1 ? w : w * 0.72;
          offsets.forEach(function (o) {
            var mx = (A.x + B.x) / 2 + nx * o, my = (A.y + B.y) / 2 + ny * o;
            ctx.strokeStyle = colours[A.el] || colours.C;
            ctx.beginPath(); ctx.moveTo(A.x + nx * o, A.y + ny * o); ctx.lineTo(mx, my); ctx.stroke();
            ctx.strokeStyle = colours[B.el] || colours.C;
            ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(B.x + nx * o, B.y + ny * o); ctx.stroke();
          });
        } else {
          var q = P[it.atom], col = colours[q.el] || colours.C;
          var r = (RADIUS[q.el] || 0.42) * s * q.p;
          ctx.globalAlpha = fade(q.z);
          var g = ctx.createRadialGradient(q.x - r * 0.35, q.y - r * 0.4, r * 0.1, q.x, q.y, r);
          g.addColorStop(0, shade(col, 0.55));
          g.addColorStop(0.45, col);
          g.addColorStop(1, shade(col, -0.45));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
          if (q.el === 'H') { ctx.strokeStyle = colours.hEdge; ctx.lineWidth = 1; ctx.stroke(); }
        }
      });
      ctx.globalAlpha = 1;
    }

    function frame(t) {
      var dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      if (!dragging) {
        rotY += velY * dt;
        rotX += velX * dt;
        velY += (IDLE - velY) * Math.min(1, dt * 1.2);
        velX += (0 - velX) * Math.min(1, dt * 2);
        rotX += (-0.3 - rotX) * Math.min(1, dt * 0.4);
      }
      draw();
      var moving = dragging || Math.abs(velY) > 0.001 || Math.abs(velX) > 0.001;
      if (visible && moving) requestAnimationFrame(frame);
      else { running = false; last = 0; }
    }
    function start() { if (!running && visible) { running = true; last = 0; requestAnimationFrame(frame); } }

    // drag to rotate; on touch screens only sideways drags rotate, so vertical swipes still scroll the page
    cv.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY; lastMove = performance.now();
      cv.setPointerCapture(e.pointerId);
      start();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var now = performance.now(), dt = Math.max(1, now - lastMove) / 1000;
      var dx = e.clientX - lastX, dy = e.clientY - lastY, touch = e.pointerType === 'touch';
      rotY += dx * 0.01;
      if (!touch) rotX += dy * 0.01;
      velY = Math.max(-6, Math.min(6, (dx * 0.01) / dt));
      velX = touch ? 0 : Math.max(-6, Math.min(6, (dy * 0.01) / dt));
      lastX = e.clientX; lastY = e.clientY; lastMove = now;
    });
    function endDrag() {
      if (!dragging) return;
      dragging = false;
      if (performance.now() - lastMove > 80) { velY = IDLE; velX = 0; }
      start();
    }
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);

    // only animate while on screen
    if ('IntersectionObserver' in window) {
      var seen = new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) start();
      });
      seen.observe(cv);
    }
    var sizer = new ResizeObserver(resize);
    sizer.observe(cv);
    resize();
    start();

    return { recolour: function () { colours = STYLE[theme()]; draw(); } };
  }
})();
