import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { quote } from '../public/money.js';
import { createExchange } from '../src/exchange.js';
import { PRACTICE, createPriceFeed } from '../src/price.js';
import { createWebsite } from '../src/web.js';

const folder = path.join(import.meta.dirname, '..', 'public');
const running = [];
after(() => running.forEach((server) => { server.close(); server.closeAllConnections(); }));

async function startSite(options = {}) {
  const db = new DatabaseSync(':memory:');
  const website = createWebsite({ db, folder, priceOptions: { services: [] }, ...options });
  const server = http.createServer(website);
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  running.push(server);
  const base = `http://127.0.0.1:${server.address().port}`;

  /** A separate browser: keeps its own cookie. */
  function visitor() {
    let cookie = '';
    return async function ask(method, route, body, headers = {}) {
      const response = await fetch(`${base}/api/${route}`, {
        method,
        headers: { cookie, ...(method === 'POST' && { 'content-type': 'application/json', origin: base }), ...headers },
        body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      });
      const set = response.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: response.status, set, ...(await response.json()) };
    };
  }
  return { base, db, visitor, website };
}

let made = 0;
const requestId = () => `web-test-${++made}`;
const PASSWORD = 'correct horse battery';

test('two people sign up, pay each other, convert and cash out', async () => {
  const { visitor, website } = await startSite();
  const [asha, dev] = [visitor(), visitor()];
  const opened = await asha('POST', 'signup', { username: 'Asha', name: 'Asha Kurian', password: PASSWORD });
  assert.deepEqual([opened.status, opened.username, opened.sats, opened.paise], [200, 'asha', 0, 0]);
  await dev('POST', 'signup', { username: 'dev', name: 'Dev Reang', password: PASSWORD });

  await asha('POST', 'topup', { requestId: requestId() });
  assert.equal((await asha('GET', 'member?username=dev')).name, 'Dev Reang');
  const sent = await asha('POST', 'send', { to: 'dev', sats: 2_000_000, note: 'rent', requestId: requestId() });
  assert.equal(sent.account.sats, 3_000_000);
  assert.equal(sent.account.lines[0].id, sent.printed);

  const seen = await dev('GET', 'account');
  assert.deepEqual([seen.sats, seen.lines[0].username, seen.lines[0].note], [2_000_000, 'asha', 'rent']);

  const price = await dev('GET', 'price');
  const { sats, paise } = quote({ side: 'sell', unit: 'BTC', amount: 1_000_000, price: price.paise });
  const order = { side: 'sell', unit: 'BTC', amount: 1_000_000, priceId: price.id, expect: { sats, paise }, requestId: requestId() };
  const [one, two] = await Promise.all([dev('POST', 'convert', order), dev('POST', 'convert', order)]);
  assert.equal(one.printed, two.printed, 'a double tap converts once');
  assert.equal((await dev('GET', 'account')).paise, paise);

  const out = await dev('POST', 'cashout', { paise, requestId: requestId() });
  assert.deepEqual([out.account.paise, out.account.lines[0].status], [0, 'on its way']);
  assert.ok(website.exchange.audit().ok);
});

test('you have to be logged in, and logging out really ends the session', async () => {
  const { base, visitor } = await startSite();
  const asha = visitor();
  for (const [method, route] of [['GET', 'account'], ['GET', 'passbook?before=9'], ['GET', 'member?username=dev'], ['POST', 'topup'], ['POST', 'send'], ['POST', 'convert'], ['POST', 'cashout']]) {
    assert.equal((await asha(method, route)).status, 401, `${method} ${route}`);
  }
  const { set } = await asha('POST', 'signup', { username: 'asha', name: 'Asha', password: PASSWORD });
  assert.match(set, /HttpOnly; SameSite=Lax/);
  const stolen = set.split(';')[0];
  assert.equal((await asha('GET', 'account')).status, 200);
  await asha('POST', 'logout');
  const replay = await fetch(`${base}/api/account`, { headers: { cookie: stolen } });
  assert.equal(replay.status, 401);
});

test('logging in needs the right password, and guessing is slowed down', async () => {
  const { db, visitor } = await startSite();
  const asha = visitor();
  assert.match((await asha('POST', 'signup', { username: 'asha', name: 'Asha', password: 'short' })).message, /at least 8/);
  await asha('POST', 'signup', { username: 'asha', name: 'Asha', password: PASSWORD });
  assert.equal((await asha('POST', 'signup', { username: 'asha', name: 'Someone', password: PASSWORD })).status, 409);

  const stored = JSON.stringify(db.prepare('SELECT * FROM users').all()) + JSON.stringify(db.prepare('SELECT * FROM sessions').all());
  assert.ok(!stored.includes(PASSWORD), 'the password itself is never stored');

  const thief = visitor();
  const wrong = await thief('POST', 'login', { username: 'asha', password: 'wrong password' });
  const nobody = await thief('POST', 'login', { username: 'nobody', password: 'wrong password' });
  assert.deepEqual([wrong.status, nobody.status, wrong.message], [401, 401, nobody.message]);
  assert.equal((await thief('POST', 'login', { username: '@Asha ', password: PASSWORD })).status, 200);
  let last;
  for (let i = 0; i < 9; i++) last = await thief('POST', 'login', { username: 'asha', password: 'guess ' + i });
  assert.equal(last.status, 429);
});

test('other websites cannot act for a logged-in visitor', async () => {
  const { visitor } = await startSite();
  const asha = visitor();
  await asha('POST', 'signup', { username: 'asha', name: 'Asha', password: PASSWORD });
  assert.equal((await asha('POST', 'topup', { requestId: requestId() }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await asha('POST', 'topup', { requestId: requestId() }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await asha('POST', 'topup', { requestId: requestId() }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await asha('GET', 'account')).sats, 0);
  assert.equal((await asha('POST', 'topup', { requestId: requestId() })).status, 200);
});

test('odd requests get a clear answer and never bring the site down', async () => {
  const { base, visitor } = await startSite();
  const asha = visitor();
  await asha('POST', 'signup', { username: 'asha', name: 'Asha', password: PASSWORD });
  assert.equal((await asha('GET', 'nothing')).status, 404);
  assert.equal((await asha('GET', 'constructor')).status, 404);
  assert.equal((await asha('GET', 'passbook?before=x')).status, 400);
  assert.equal((await asha('POST', 'send', { to: { a: 1 }, sats: [], requestId: requestId() })).status, 400);
  assert.equal((await asha('POST', 'send', { note: 'x'.repeat(20_000) })).status, 413);
  const broken = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.equal(broken.status, 400);
  assert.equal((await fetch(`${base}/api/price`, { method: 'DELETE' })).status, 405);
  assert.equal((await asha('GET', 'account')).status, 200);
});

test('only public files are served, with protective headers', async () => {
  const { base } = await startSite();
  const raw = (target) => new Promise((done, fail) => {
    const { hostname, port } = new URL(base);
    http.get({ hostname, port, path: target }, (res) => { res.resume(); done(res); }).on('error', fail);
  });
  const file = await raw('/money.js');
  assert.equal(file.statusCode, 200);
  assert.match(file.headers['content-security-policy'], /default-src 'none'/);
  assert.equal(file.headers['x-frame-options'], 'DENY');
  for (const target of ['/../server.js', '/..%2fserver.js', '/%2e%2e/package.json', '/data/coinleaf.db', '/src/login.js', '//evil.example/']) {
    assert.equal((await raw(target)).statusCode, 404, target);
  }
  const { etag } = file.headers;
  assert.equal((await fetch(`${base}/money.js`, { headers: { 'if-none-match': etag } })).status, 304);
});

test('behind a hosting proxy the cookie is marked secure', async () => {
  const { visitor } = await startSite({ trustProxy: true });
  const { set } = await visitor()('POST', 'signup', { username: 'asha', name: 'Asha', password: PASSWORD }, { 'x-forwarded-proto': 'https', 'x-forwarded-for': '10.0.0.1, 203.0.113.7' });
  assert.match(set, /; Secure$/);
});

/* ---------------- price ---------------- */

function feed(get, services) {
  let clock = Date.UTC(2026, 11, 21, 9);
  const exchange = createExchange(new DatabaseSync(':memory:'), { now: () => clock });
  return { currentPrice: createPriceFeed({ exchange, now: () => clock, get, ...(services && { services }) }), wait: (ms) => { clock += ms; } };
}

test('each price service is read correctly, and the next is tried when one fails', async () => {
  const answers = {
    'api.coinbase.com': { data: { amount: '4243012.345', base: 'BTC', currency: 'INR' } },
    'api.coingecko.com': { bitcoin: { inr: 4243100 } },
    'blockchain.info': { INR: { '15m': 4243200.5, last: 4243200.5, buy: 4243200.5, sell: 4243200.5, symbol: 'INR' } },
  };
  const down = new Set();
  const { currentPrice, wait } = feed(async (url) => {
    const { host } = new URL(url);
    if (down.has(host)) throw new Error('unreachable');
    return answers[host];
  });
  const next = async () => { wait(16_000); const { paise, source } = await currentPrice(); return [source, paise]; };
  assert.deepEqual(await next(), ['Coinbase', 424_301_235]);
  down.add('api.coinbase.com');
  assert.deepEqual(await next(), ['CoinGecko', 424_310_000]);
  answers['api.coingecko.com'] = { bitcoin: { inr: 46_010 } }; // a dollar price by mistake
  assert.deepEqual(await next(), ['Blockchain.com', 424_320_050]);
});

test('with no service reachable the price is labelled as practice, near the last one', async () => {
  let up = true;
  let calls = 0;
  const { currentPrice, wait } = feed(async () => { calls++; if (!up) throw new Error('offline'); return 4_243_000; }, [{ name: 'Live', url: 'x', read: (n) => n }]);
  assert.equal((await currentPrice()).source, 'Live');
  up = false;
  wait(16_000);
  const made = await currentPrice();
  assert.equal(made.source, PRACTICE);
  assert.ok(Math.abs(made.paise - 424_300_000) < 424_300_000 * 0.001);
  wait(16_000);
  await currentPrice();
  assert.equal(calls, 2, 'a service that just failed is given a rest');
  up = true;
  wait(60_000);
  assert.equal((await currentPrice()).source, 'Live');
});

test('a crowd asking at once causes one lookup', async () => {
  let calls = 0;
  const { currentPrice } = feed(async () => { calls++; return 4_243_000; }, [{ name: 'Live', url: 'x', read: (n) => n }]);
  const prices = await Promise.all(Array.from({ length: 50 }, currentPrice));
  assert.equal(calls, 1);
  assert.equal(new Set(prices.map((p) => p.id)).size, 1);
});
