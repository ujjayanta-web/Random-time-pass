/* Runs the whole site inside one browser tab, with no server.

   It uses the same engine and rules as the real thing, on an in-memory
   database, with two sample people to switch between. Nobody signs up and no
   passwords are asked for. Everything resets when the page is reloaded. */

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

/* When a newer preview is published, the page reloads by itself for anyone who
   has it open. What they had done and typed is handed over here. */
const hot = globalThis.claude?.hot;
const kept = await new Promise((begin) => { if (hot?.ready) hot.ready(begin); else begin(hot?.data); }) ?? {};
const toText = (bytes) => { let text = ''; for (const byte of bytes) text += String.fromCharCode(byte); return btoa(text); };
const toBytes = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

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

const { Database } = await globalThis.initSqlJs({ locateFile: (file) => file });
let hoursAgo = 0;
const now = () => Date.now() - hoursAgo * HOUR;
let books, exchange;

function open(saved) {
  books = new Database(saved);
  exchange = createExchange(likeNode(books), { now });
  if (!exchange.audit().ok) throw new Error('the books do not balance');
}

try {
  if (kept.books) open(toBytes(kept.books));
} catch {
  exchange = null; // from a version too different to carry on from
}

/* A few days of history, made by the engine itself so the books balance. */
if (!exchange) {
  open();
  hoursAgo = 150;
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
  currentPrice: createPriceFeed({ exchange, now, services: [] }),
  passwords: null, // nobody signs up or logs in here
  now,
});
let userId = null; // whoever is chosen at the top

async function ask(method, route, body = {}) {
  const url = new URL(route, 'http://preview/');
  const answer = await handle({
    route: `${method} ${url.pathname.slice(1)}`,
    query: Object.fromEntries(url.searchParams),
    body, userId, ip: 'preview',
  });
  if (answer.status !== 200) throw Object.assign(new Error(answer.body.message), { code: answer.body.code });
  return structuredClone(answer.body);
}

let site;
const chosen = () => document.querySelector('.people [aria-pressed="true"]');

async function become(person) {
  if (chosen()?.value === person.username) return;
  site.leave();
  userId = exchange.findUser(person.username).id;
  const next = await ask('GET', 'account');
  for (const button of document.querySelectorAll('.people button')) button.setAttribute('aria-pressed', String(button.value === person.username));
  const other = PEOPLE.find((one) => one !== person);
  $('receive-help').textContent = `On the live site this code opens a page that pays you. Here, switch to ${other.short} at the top and send some bitcoin to @${person.username}.`;
  site.enter(next);
}

globalThis.coinleafPreview = {
  ask,
  invitation: `Try it as ${PEOPLE[0].short}`,
  begin: () => become(PEOPLE[0]),
  start(hooks) {
    site = hooks;
    document.querySelector('.notice').textContent = 'Preview with two sample people. The bitcoin and rupees are play money, and it starts again when you reload.';
    $('copy').hidden = true;
    const people = document.createElement('div');
    people.className = 'people';
    people.setAttribute('role', 'group');
    people.setAttribute('aria-label', 'Use the site as');
    for (const person of PEOPLE) {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: person.short, value: person.username });
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => become(person));
      people.append(button);
    }
    document.querySelector('.top').append(people);
  },
};

const typed = new Set(); // boxes that were typed in, the latest last
document.addEventListener('input', ({ target }) => { typed.delete(target.id); typed.add(target.id); });
hot?.snapshot(() => ({
  books: toText(books.export()),
  person: chosen()?.value,
  buying: $('flip').classList.contains('back'),
  typed: [...typed].map((id) => [id, $(id).value]),
}));

await import('./public/app.js');
if (kept.person) await become(PEOPLE.find(({ username }) => username === kept.person));
if (kept.buying) $('flip').click();
for (const [id, value] of kept.typed ?? []) {
  $(id).value = value;
  $(id).dispatchEvent(new Event('input', { bubbles: true }));
}
