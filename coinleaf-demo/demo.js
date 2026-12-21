/* Runs the whole site inside one browser tab, with no server.

   It uses the same engine and rules as the full site, on a database kept in
   memory, with two sample people to switch between. Nobody signs up, nothing
   leaves the browser, and it all starts again when the page is reloaded. */

import { createApi } from './src/api.js';
import { createExchange } from './src/exchange.js';
import { createPriceFeed } from './src/price.js';
import { quote } from './public/money.js';

const PEOPLE = [
  { username: 'asha', name: 'Asha Kurian', short: 'Asha' },
  { username: 'dev', name: 'Dev Reang', short: 'Dev' },
];
const HOUR = 3_600_000;
const $ = (id) => document.getElementById(id);

/** Gives sql.js the small part of node:sqlite's shape that the engine uses. */
function likeNode(sqlite) {
  const using = (sql, args, read) => {
    const statement = sqlite.prepare(sql);
    try { statement.bind(args); return read(statement); } finally { statement.free(); }
  };
  return {
    exec: (sql) => { sqlite.exec(sql); },
    prepare: (sql) => ({
      get: (...args) => using(sql, args, (s) => (s.step() ? s.getAsObject() : undefined)),
      all: (...args) => using(sql, args, (s) => { const rows = []; while (s.step()) rows.push(s.getAsObject()); return rows; }),
      run: (...args) => using(sql, args, (s) => { s.step(); }),
    }),
  };
}

let hoursAgo = 150;
const now = () => Date.now() - hoursAgo * HOUR;
const { Database } = await globalThis.initSqlJs({ locateFile: (file) => file });
const exchange = createExchange(likeNode(new Database()), { now });

/* A few days of history, made by the engine itself so the books balance. */
{
  const [asha, dev] = PEOPLE.map((person) => exchange.openAccount({ ...person, password: '' }));
  let n = 0;
  const requestId = () => `history-${++n}`;
  const later = (hours) => { hoursAgo -= hours; };
  exchange.topUp(asha, { requestId: requestId() });
  exchange.topUp(dev, { requestId: requestId() });
  later(26.3);
  exchange.send(dev, { to: 'asha', sats: 1_200_000, note: 'Train tickets', requestId: requestId() });
  later(21.7);
  const price = exchange.addPrice({ paise: 423_150_000, source: 'practice' });
  const { sats, paise } = quote({ side: 'sell', unit: 'BTC', amount: 2_000_000, price: price.paise });
  exchange.convert(asha, { side: 'sell', unit: 'BTC', amount: 2_000_000, priceId: price.id, expect: { sats, paise }, requestId: requestId() });
  later(4.1);
  exchange.cashOut(asha, { paise: 5_000_000, requestId: requestId() });
  later(51.2);
  exchange.send(asha, { to: 'dev', sats: 400_000, note: 'Dinner', requestId: requestId() });
  hoursAgo = 0;
}

const handle = createApi({
  exchange,
  currentPrice: createPriceFeed({ exchange, now, services: [] }), // always the practice price
  passwords: null, // nobody signs up or logs in here
  now,
});
let userId = null; // whoever is chosen at the top

async function ask(method, route, body = {}) {
  const url = new URL(route, 'http://demo/');
  const answer = await handle({
    route: `${method} ${url.pathname.slice(1)}`,
    query: Object.fromEntries(url.searchParams),
    body, userId, ip: 'demo',
  });
  if (answer.status !== 200) throw Object.assign(new Error(answer.body.message), { code: answer.body.code });
  return structuredClone(answer.body);
}

let site;
const chosen = () => document.querySelector('.people [aria-pressed="true"]');

async function become(person) {
  if (chosen()?.value === person.username) return;
  const other = PEOPLE.find((one) => one !== person);
  site.leave();
  userId = exchange.findUser(person.username).id;
  const next = await ask('GET', 'account');
  for (const button of document.querySelectorAll('.people button')) button.setAttribute('aria-pressed', String(button.value === person.username));
  $('receive-help').textContent = `Scan this code with a phone to see the page that pays you. The demo keeps everything inside one browser, so to see a payment arrive, switch to ${other.short} at the top and send some from there.`;
  site.enter(next);
  if (!$('send-to').value) { // there is only one person to pay
    $('send-to').value = other.username;
    $('send-to').dispatchEvent(new Event('input'));
  }
}

/* A payment code opens the demo as the other person, ready to pay. */
const first = PEOPLE.find(({ username }) => location.hash !== `#pay-${username}`);

globalThis.coinleafDemo = {
  ask,
  invitation: `Try it as ${first.short}`,
  begin: () => become(first),
  start(hooks) {
    site = hooks;
    const people = document.createElement('div');
    people.className = 'people';
    people.setAttribute('role', 'group');
    people.setAttribute('aria-label', 'Use the demo as');
    for (const person of PEOPLE) {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: person.short, value: person.username });
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => become(person));
      people.append(button);
    }
    const as = Object.assign(document.createElement('div'), { className: 'as' });
    const label = Object.assign(document.createElement('span'), { textContent: 'Use it as', ariaHidden: 'true' });
    as.append(label, people);
    document.querySelector('.top').append(as);
  },
};
await import('./public/app.js');
