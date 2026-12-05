/* Small, dependency-free behaviour for the site. */
(function () {
  var root = document.documentElement;

  document.getElementById('year').textContent = new Date().getFullYear();

  /* ---------- theme toggle (remembers the choice) ---------- */
  var themeBtn = document.getElementById('theme');
  var darkQuery = matchMedia('(prefers-color-scheme: dark)');
  function currentTheme() {
    return root.getAttribute('data-theme') || (darkQuery.matches ? 'dark' : 'light');
  }
  function labelTheme() {
    themeBtn.setAttribute('aria-label', currentTheme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }
  labelTheme();
  themeBtn.addEventListener('click', function () {
    var next = currentTheme() === 'dark' ? 'light' : 'dark';
    root.classList.add('theming');
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}
    labelTheme();
    setTimeout(function () { root.classList.remove('theming'); }, 400);
  });
  darkQuery.addEventListener('change', labelTheme);

  /* ---------- mobile menu ---------- */
  var menuBtn = document.getElementById('menu-btn');
  var nav = document.getElementById('nav');
  function setMenu(open) {
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    nav.classList.toggle('open', open);
  }
  menuBtn.addEventListener('click', function () { setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  document.addEventListener('click', function (e) {
    if (nav.classList.contains('open') && !nav.contains(e.target) && !menuBtn.contains(e.target)) setMenu(false);
  });

  /* ---------- header state, progress bar, current section ---------- */
  var bar = document.getElementById('bar');
  var progress = document.getElementById('progress');
  var links = Array.prototype.map.call(nav.querySelectorAll('a[href^="#"]'), function (a) {
    return { a: a, el: document.querySelector(a.getAttribute('href')) };
  }).filter(function (x) { return x.el; });

  var ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY;
    var max = document.documentElement.scrollHeight - innerHeight;
    progress.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
    bar.classList.toggle('scrolled', y > 10);

    var line = y + innerHeight * 0.35, current = null;
    links.forEach(function (x) { if (x.el.getBoundingClientRect().top + y <= line) current = x; });
    if (y + innerHeight >= document.documentElement.scrollHeight - 4) current = links[links.length - 1];
    links.forEach(function (x) { x.a.classList.toggle('here', x === current); });
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();

  /* ---------- reveal on scroll ---------- */
  var reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- project filters ---------- */
  var filterBtns = document.querySelectorAll('.filters button');
  var cards = document.querySelectorAll('.card');
  filterBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var f = btn.dataset.filter;
      filterBtns.forEach(function (b) {
        b.classList.toggle('on', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
      cards.forEach(function (c) {
        var tags = (c.dataset.tags || '').split(/\s+/);
        c.classList.toggle('hide', f !== 'all' && tags.indexOf(f) === -1);
      });
    });
  });

  /* ---------- card spotlight follows the cursor ---------- */
  cards.forEach(function (c) {
    c.addEventListener('pointermove', function (e) {
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      c.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  /* ---------- copy BibTeX ---------- */
  var status = document.getElementById('bib-status');
  document.querySelectorAll('.bib').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var text = btn.dataset.bib;
      function done(ok) {
        btn.textContent = ok ? 'Copied ✓' : 'Copy failed';
        btn.classList.toggle('done', ok);
        if (status) status.textContent = ok ? 'BibTeX copied to clipboard.' : 'Could not copy BibTeX.';
        setTimeout(function () { btn.textContent = 'Copy BibTeX'; btn.classList.remove('done'); }, 1800);
      }
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      } else {
        var t = document.createElement('textarea');
        t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select();
        var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(t); done(ok);
      }
    });
  });
})();
