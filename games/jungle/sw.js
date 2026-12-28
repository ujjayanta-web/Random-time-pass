// Emerald Wilds offline copy: keeps the game's files so it opens fast and plays without a connection.
// Files with a version stamp (?v=N) never change, so they are served from the copy; the page itself is
// fetched fresh when the network answers quickly, so an update reaches players on their next visit.
const CACHE = 'emerald-wilds-1';
const SCOPE = new URL('./', self.registration.scope);

// the files a page needs: the stamped modules in its import map, its stylesheet, three.js and the icons
function filesOf(html) {
  const out = new Set(['lib/three.min.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png']);
  for (const m of html.matchAll(/"\.\/(js\/[\w-]+\.js\?v=\w+)"/g)) out.add(m[1]);
  for (const m of html.matchAll(/(?:src|href)="([\w./-]+(?:\?v=\w+)?)"/g)) if (!m[1].startsWith('..')) out.add(m[1].replace(/^\.\//, ''));
  return [...out].map(f => new URL(f, SCOPE).href);
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const page = await fetch(SCOPE.href, { cache: 'no-cache' });
    if (!page.ok) throw new Error('page ' + page.status);
    const files = filesOf(await page.clone().text());
    const c = await caches.open(CACHE);
    await c.addAll(files.map(f => new Request(f, { cache: 'no-cache' })));
    await c.put(SCOPE.href, page);
    // drop files left over from older versions of the game
    const keep = new Set([...files, SCOPE.href]);
    for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

// after an update, forget the files only older versions of the page used
async function tidy(html) {
  const c = await caches.open(CACHE), keep = new Set([...filesOf(html), SCOPE.href]);
  for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r);
}

async function page(req) {
  const c = await caches.open(CACHE);
  const fresh = fetch(req).then(r => {
    if (r.ok) { c.put(SCOPE.href, r.clone()); r.clone().text().then(tidy).catch(() => {}); }
    return r;
  });
  // wait a few seconds for the network, then fall back to the copy (the network answer still updates it)
  const late = new Promise(res => setTimeout(res, 3500));
  try {
    const r = await Promise.race([fresh, late.then(() => null)]);
    if (r) return r;
  } catch { /* offline */ }
  return (await c.match(SCOPE.href)) || fresh;
}

async function file(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req);
  const stamped = new URL(req.url).searchParams.has('v');
  if (hit && stamped) return hit;
  // unstamped files (three.js, icons) are served from the copy and refreshed behind the scenes
  const fresh = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== SCOPE.origin || !u.pathname.startsWith(SCOPE.pathname)) return;
  if (req.mode === 'navigate') {
    // only the game page itself; anything else under the folder goes straight to the network
    if (u.pathname === SCOPE.pathname || u.pathname === SCOPE.pathname + 'index.html') e.respondWith(page(req));
    return;
  }
  e.respondWith(file(req));
});
