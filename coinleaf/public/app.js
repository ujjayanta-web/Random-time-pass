/* Everything the page does. The sums come from money.js, which the server uses too. */

import { engraveField, printLeaf, turnLeaf } from './engraving.js';
import { FEE_BPS, btc, parseBtc, parseRupees, quote, rupees, rupeesInWords, worth } from './money.js';
import { encode } from './qr.js';

const $ = (id) => document.getElementById(id);
const preview = globalThis.coinleafPreview; // only in the preview, which runs without a server
const PANELS = {
  receive: { title: 'Receive bitcoin', form: 'receive-form', print: ['btc', 'btc'] },
  send: { title: 'Send bitcoin', form: 'send-form', print: ['btc', 'btc'] },
  convert: { title: 'Convert', form: 'convert-form', print: ['btc', 'inr'] },
  'cash-out': { title: 'Cash out', form: 'cash-form', print: ['inr', 'inr'] },
};

let price = null; // { id, paise, source, at }, and when this page first saw it
let account = null; // null until someone logs in
let panel = 'convert'; // the open tab, or 'sign-up' or 'log-in'
let side = 'sell'; // 'sell' is bitcoin to rupees, 'buy' the other way
let typed = 'BTC'; // which converter box was typed in last; the other one follows it
let payee = null; // the member found for the username in "Pay"
let changes = 0; // goes up when money moves or someone logs in or out, so a slow, older answer can be ignored
const lines = new Map(); // passbook entries by id
let moreLines = false;

/* ---------------- talking to the server ---------------- */

class Problem extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

async function askServer(method, route, body) {
  let response, answer;
  try {
    response = await fetch('api/' + route, method === 'POST'
      ? { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }
      : { method });
    answer = await response.json();
  } catch {
    throw new Problem("Can't reach the site. Check your connection and try again.", 'offline');
  }
  if (!response.ok) throw new Problem(answer.message, answer.code);
  return answer;
}
const ask = preview?.ask ?? askServer;

/* If the connection drops we can't know whether the money moved. Trying the same
   thing again reuses the same id, so the server will not move it a second time. */
const attempts = new Map();
function requestId(route, what) {
  const key = JSON.stringify(what);
  if (attempts.get(route)?.key !== key) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
    attempts.set(route, { key, id });
  }
  return attempts.get(route).id;
}

function complain(form, message) {
  form.querySelector('.problem').textContent = message;
}

/** Runs `work` with the form's button switched off, so a second press does nothing. */
async function whileBusy(form, work) {
  const button = form.querySelector('.do');
  if (button.disabled) return false;
  const pressed = document.activeElement === button;
  button.disabled = true;
  complain(form, '');
  try {
    return await work();
  } finally {
    button.disabled = false;
    // Switching a button off takes the keyboard away from it, so hand it back.
    if (pressed && document.activeElement === document.body) button.focus({ preventScroll: true });
  }
}

/** Sends one instruction to move money. `what` identifies it for retries. Returns true if it went through. */
const act = (form, route, what, extra) => whileBusy(form, async () => {
  try {
    const answer = await ask('POST', route, { ...what, ...extra, requestId: requestId(route, what) });
    attempts.delete(route);
    changes++;
    showAccount(answer.account, answer.printed);
    return true;
  } catch (problem) {
    if (problem.code !== 'offline') attempts.delete(route);
    if (problem.code === 'price') await refreshPrice();
    if (problem.code === 'login') loggedOut();
    else complain(form, problem.message);
    return false;
  }
});

/* Enter in a box moves to the button, which spells out what is about to happen. A second Enter does it. */
for (const id of ['convert-form', 'send-form', 'cash-form']) {
  $(id).addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.target.tagName !== 'INPUT') return;
    event.preventDefault();
    $(id).querySelector('.do').focus();
  });
}

/* ---------------- which view is showing ---------------- */

function route() {
  const name = location.hash.slice(1);
  const paying = /^pay-([a-z][a-z0-9]{2,19})$/.exec(name)?.[1];
  if (paying) {
    $('send-to').value = paying;
    findPayee();
  }
  if (account) {
    if (paying) show('member', 'send');
    else if (PANELS[name]) show('member', name);
    else show('member', account.sats || account.paise ? 'convert' : 'receive');
  } else if (preview) show('front', 'convert');
  else if (name === 'sign-up' || name === 'log-in') show('join', name);
  else if (paying || (PANELS[name] && name !== 'convert')) show('join', 'log-in');
  else show('front', 'convert');
}

function show(view, next) {
  const moved = document.body.dataset.view && (document.body.dataset.view !== view || panel !== next);
  panel = next;
  document.body.dataset.view = view;
  for (const element of document.querySelectorAll('[data-for]')) element.hidden = !element.dataset.for.split(' ').includes(view);
  document.querySelector('.book').hidden = view === 'join';

  for (const id of ['convert-form', 'send-form', 'receive-form', 'cash-form', 'join-form']) $(id).hidden = id !== (PANELS[next]?.form ?? 'join-form');
  $('price-line').hidden = next !== 'convert';
  for (const tab of document.querySelectorAll('.tabs a')) {
    if (tab.hash === '#' + next) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (view === 'join') showJoin();
  if (view === 'front') lines.clear();
  document.title = view === 'front' ? 'Coinleaf' : `${title()} · Coinleaf`;
  showConvert();
  showLines();
  reprint();
  if (moved) $('leaf-title').focus({ preventScroll: true });
}

function title() {
  if (PANELS[panel]) return PANELS[panel].title;
  const paying = $('send-to').value && `to pay @${$('send-to').value}`;
  if (panel === 'sign-up') return paying ? `Open an account ${paying}` : 'Your details';
  return paying ? `Log in ${paying}` : 'Welcome back';
}

/* ---------------- price ---------------- */

async function refreshPrice() {
  try {
    const next = await ask('GET', 'price');
    if (next.id !== price?.id) price = { ...next, seen: Date.now() };
  } catch {
    if (price && Date.now() - price.seen > 40_000) price = null; // by now the server would refuse it
  }
  showPrice();
}

function showPrice() {
  $('price-line').textContent = price
    ? `1 BTC = ₹${rupees(price.paise, { whole: true })}, ${price.source === 'practice' ? 'practice price' : `live price from ${price.source}`}`
    : 'Getting the price';
  showConvert();
  showSend();
  showBalances();
}

/* ---------------- convert ---------------- */

/** What the converter comes to right now, or null while it is empty or unreadable. */
function sum() {
  const amount = typed === 'BTC' ? parseBtc($('convert-btc').value) : parseRupees($('convert-inr').value);
  if (!price || !amount) return null;
  return { side, unit: typed, amount, ...quote({ side, unit: typed, amount, price: price.paise }) };
}

function showConvert() {
  const now = sum();
  if (typed === 'BTC') $('convert-inr').value = now ? rupees(now.paise) : '';
  else $('convert-btc').value = now ? btc(now.sats) : '';

  const selling = side === 'sell';
  $('leaf-title').textContent = panel !== 'convert' ? title() : account ? (selling ? 'Convert bitcoin to rupees' : 'Convert rupees to bitcoin') : 'Try an amount';
  $('btc-role').textContent = selling ? 'You give' : 'You get';
  $('inr-role').textContent = selling ? 'You get' : 'You give';
  $('flip').classList.toggle('back', !selling);
  $('flip').setAttribute('aria-label', selling ? 'Converting bitcoin to rupees. Switch direction' : 'Converting rupees to bitcoin. Switch direction');
  $('convert-fee').textContent = now ? `${selling ? 'After' : 'Including'} the ${FEE_BPS / 100}% fee of ₹${rupees(now.fee)}` : '';
  $('convert-words').textContent = now ? rupeesInWords(now.paise) : '';
  $('convert-all').hidden = !(selling ? account?.sats : account?.paise);
  if (account) $('convert-all').textContent = selling ? `Use all ${btc(account.sats)} BTC` : `Use all ₹${rupees(account.paise)}`;

  const [bitcoin, money] = now ? [`${btc(now.sats)} BTC`, `₹${rupees(now.paise)}`] : [];
  $('convert-go').textContent = !account ? (preview?.invitation ?? 'Open an account') : !now ? 'Convert' : selling ? `Convert ${bitcoin} to ${money}` : `Convert ${money} to ${bitcoin}`;
  if (!account) showLines();
  if (panel === 'convert') turnTo(now?.sats ?? 0);
}

for (const [id, unit, read] of [['convert-btc', 'BTC', parseBtc], ['convert-inr', 'INR', parseRupees]]) {
  $(id).addEventListener('input', () => {
    typed = unit;
    const text = $(id).value.trim();
    complain($('convert-form'), text && read(text) === null
      ? (unit === 'BTC' ? 'Enter an amount like 0.01, with up to 8 decimal places.' : 'Enter an amount like 5,000 or 5,000.50.') : '');
    showConvert();
  });
}

$('flip').addEventListener('click', () => {
  side = side === 'sell' ? 'buy' : 'sell';
  complain($('convert-form'), '');
  showConvert();
});

$('convert-all').addEventListener('click', () => {
  typed = side === 'sell' ? 'BTC' : 'INR';
  if (typed === 'BTC') $('convert-btc').value = btc(account.sats);
  else $('convert-inr').value = rupees(account.paise);
  complain($('convert-form'), '');
  showConvert();
});

$('convert-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!account) return preview ? preview.begin() : void (location.hash = 'sign-up');
  const now = sum();
  if (!now) return complain(event.target, price ? 'Enter how much to convert.' : 'The price is not available right now. Try again in a moment.');
  const { sats, paise, ...what } = now;
  delete what.fee;
  if (await act(event.target, 'convert', what, { priceId: price.id, expect: { sats, paise } })) {
    announce(what.side === 'sell' ? `Converted ${btc(sats)} BTC to ₹${rupees(paise)}.` : `Converted ₹${rupees(paise)} to ${btc(sats)} BTC.`);
    $('convert-btc').value = $('convert-inr').value = '';
    showConvert();
  }
});

/* ---------------- send ---------------- */

function showSend() {
  const sats = parseBtc($('send-btc').value);
  $('send-words').textContent = sats && price ? rupeesInWords(Math.round(worth(sats, price.paise) / 100) * 100) : '';
  $('send-name').textContent = payee ? `${payee.name}, @${payee.username}` : '';
  $('send-all').hidden = !account?.sats;
  if (account) $('send-all').textContent = `Use all ${btc(account.sats)} BTC`;
  $('send-go').textContent = sats && payee ? `Send ${btc(sats)} BTC to ${payee.name}` : 'Send';
  if (panel === 'send') turnTo(sats ?? 0);
}

let looking = 0;
async function findPayee() {
  const turn = ++looking;
  const username = $('send-to').value.trim().replace(/^@/, '').toLowerCase();
  payee = null;
  complain($('send-form'), '');
  showSend();
  if (!account || username.length < 3) return;
  await new Promise((wait) => setTimeout(wait, 250)); // let them finish typing
  if (turn !== looking) return;
  try {
    const found = await ask('GET', `member?username=${encodeURIComponent(username)}`);
    if (turn === looking) payee = found;
  } catch (problem) {
    if (turn === looking) complain($('send-form'), problem.message);
  }
  showSend();
}

$('send-to').addEventListener('input', findPayee);
$('send-btc').addEventListener('input', () => {
  const text = $('send-btc').value.trim();
  complain($('send-form'), text && parseBtc(text) === null ? 'Enter an amount like 0.01, with up to 8 decimal places.' : '');
  showSend();
});
$('send-all').addEventListener('click', () => {
  $('send-btc').value = btc(account.sats);
  complain($('send-form'), '');
  showSend();
});

$('send-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const sats = parseBtc($('send-btc').value);
  if (!sats) return complain(event.target, 'Enter how much bitcoin to send.');
  if (!payee) return complain(event.target, event.target.querySelector('.problem').textContent || 'Enter the username of the person to pay.');
  const { name, username } = payee;
  if (await act(event.target, 'send', { to: username, sats, note: $('send-note').value })) {
    announce(`Sent ${btc(sats)} BTC to ${name}.`);
    $('send-btc').value = $('send-note').value = '';
    showSend();
  }
});

/* ---------------- receive ---------------- */

function showReceive() {
  const link = new URL('#pay-' + account.username, preview ? 'https://your-site.example/' : location.href).href;
  if ($('code').dataset.link !== link) {
    $('code').dataset.link = link;
    const { data, size } = encode(link, { ecc: 'M', border: 3 });
    let path = '';
    data.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += `M${x} ${y}h1v1h-1z`; }));
    const code = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    code.setAttribute('viewBox', `0 0 ${size} ${size}`);
    code.setAttribute('role', 'img');
    code.setAttribute('aria-label', `Code that opens a page to pay @${account.username}`);
    code.setAttribute('shape-rendering', 'crispEdges');
    const squares = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    squares.setAttribute('d', path);
    code.append(squares);
    $('code').replaceChildren(code);
  }
  $('handle').textContent = '@' + account.username;
  $('topup-left').textContent = account.topUpsLeft === 0 ? 'That was the last one for today.' : `You can do this ${account.topUpsLeft} more ${account.topUpsLeft === 1 ? 'time' : 'times'} today.`;
}

$('copy').addEventListener('click', async () => {
  const { link } = $('code').dataset;
  try {
    await navigator.clipboard.writeText(link);
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = link; // copying is blocked, so show it instead
  }
  setTimeout(() => { $('copy').textContent = 'Copy payment link'; }, 4_000);
});

$('topup-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (await act(event.target, 'topup', {})) announce('Added 0.05 practice bitcoin.');
});

/* ---------------- cash out ---------------- */

function showCash() {
  const paise = parseRupees($('cash-inr').value);
  $('cash-words').textContent = paise ? rupeesInWords(paise) : '';
  $('cash-go').textContent = paise ? `Cash out ₹${rupees(paise)}` : 'Cash out';
  if (account) {
    $('bank').textContent = account.bankEnding;
    $('cash-all').hidden = !account.paise;
    $('cash-all').textContent = `Use all ₹${rupees(account.paise)}`;
  }
  if (panel === 'cash-out') turnTo(paise ?? 0);
}

$('cash-inr').addEventListener('input', () => {
  const text = $('cash-inr').value.trim();
  complain($('cash-form'), text && parseRupees(text) === null ? 'Enter an amount like 5,000 or 5,000.50.' : '');
  showCash();
});
$('cash-all').addEventListener('click', () => {
  $('cash-inr').value = rupees(account.paise);
  complain($('cash-form'), '');
  showCash();
});
$('cash-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const paise = parseRupees($('cash-inr').value);
  if (!paise) return complain(event.target, 'Enter how much to cash out.');
  if (await act(event.target, 'cashout', { paise })) {
    announce(`₹${rupees(paise)} is on its way to your bank.`);
    $('cash-inr').value = '';
    showCash();
  }
});

/* ---------------- account and passbook ---------------- */

function showAccount(next, printed) {
  account = next;
  const newest = Math.max(0, ...lines.keys());
  for (const line of next.lines) lines.set(line.id, { ...line, isNew: newest > 0 ? line.id > newest : line.id === printed });
  if (lines.size <= next.lines.length) moreLines = next.more;
  $('who').textContent = '@' + account.username;
  showBalances();
  showReceive();
  showConvert();
  showSend();
  showCash();
  showLines();
  if (printed) {
    const row = $('lines').firstElementChild;
    const { top, bottom } = row.getBoundingClientRect();
    if (top < 0 || bottom > innerHeight) row.scrollIntoView({ block: 'center' });
  }
}

function showBalances() {
  if (!account) return;
  $('have-btc').textContent = btc(account.sats);
  $('have-inr').textContent = rupees(account.paise);
  $('have-worth').textContent = !account.sats ? 'Nothing here yet' : price ? `Worth ₹${rupees(worth(account.sats, price.paise))}` : '';
  $('have-ready').textContent = account.paise ? 'Ready to cash out' : 'Nothing to cash out yet';
}

const when = (at) => new Date(at).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
});

/** The heading and the details of one entry. */
function describe(line) {
  const other = '@' + line.username;
  const details = [when(line.at)];
  if (line.fee) details.push(`fee ₹${rupees(line.fee)}`);
  if (line.note) details.push(`“${line.note}”`);
  if (line.kind === 'cashout') details.push(line.status);
  return [{
    topup: 'Practice bitcoin added',
    send: line.sats < 0 ? `Sent to ${other}` : `Received from ${other}`,
    sell: `Converted at ₹${rupees(line.price ?? 0, { whole: true })}`,
    buy: `Converted at ₹${rupees(line.price ?? 0, { whole: true })}`,
    cashout: 'Cashed out to your bank',
  }[line.kind], details.join(', ')];
}

const signed = (amount, write) => (amount < 0 ? '−' : '+') + write(amount);
const fullBtc = (sats) => btc(sats, { full: true });

function row({ left, entry, right, isNew }) {
  const tr = document.createElement('tr');
  if (isNew) tr.className = 'printing';
  for (const [strong, small] of [left ?? [], entry, right ?? []]) {
    const cell = tr.insertCell();
    if (strong) cell.append(Object.assign(document.createElement('b'), { textContent: strong }));
    if (small) cell.append(Object.assign(document.createElement('small'), { textContent: small }));
  }
  return tr;
}

/** On the front page the passbook shows what would happen with the amount in the converter. */
function sampleRows() {
  const amount = parseBtc($('convert-btc').value) || 1_000_000;
  const paise = price?.paise ?? 424_300_000;
  const sold = quote({ side: 'sell', unit: 'BTC', amount, price: paise });
  return [
    { left: ['+' + fullBtc(amount)], entry: ['Received from a friend', 'Anyone here can pay you by username.'] },
    { left: ['−' + fullBtc(amount)], entry: [`Converted at ₹${rupees(paise, { whole: true })}`, `At the current price, less a fee of ₹${rupees(sold.fee)}.`], right: ['+' + rupees(sold.paise)] },
    { entry: ['Cashed out to your bank', 'The rupees leave Coinleaf for your bank account.'], right: ['−' + rupees(sold.paise)] },
  ];
}

let shown = '';
function showLines() {
  if (document.body.dataset.view === 'join') return;
  const rows = !account ? sampleRows() : [...lines.values()].sort((a, b) => b.id - a.id).map((line) => ({
    left: line.sats && [signed(line.sats, fullBtc), fullBtc(line.satsAfter)],
    entry: describe(line),
    right: line.paise && [signed(line.paise, rupees), rupees(line.paiseAfter)],
    isNew: line.isNew,
  }));
  const text = JSON.stringify(rows);
  if (text === shown) return; // leave the page alone, so nothing prints twice
  shown = text;
  $('lines').replaceChildren(...rows.map(row));
  for (const line of lines.values()) line.isNew = false;
  if (account) shown = shown.replaceAll('"isNew":true', '"isNew":false');
  $('empty').hidden = rows.length > 0;
  $('older').hidden = !account || !moreLines;
}

$('older').addEventListener('click', async () => {
  try {
    const { lines: older, more } = await ask('GET', `passbook?before=${Math.min(...lines.keys())}`);
    for (const line of older) lines.set(line.id, { ...line, isNew: false });
    moreLines = more;
    showLines();
  } catch (problem) {
    announce(problem.message);
  }
});

function announce(message) { $('said').textContent = message; }

async function refreshAccount() {
  if (!account) return;
  const before = changes;
  try {
    const next = await ask('GET', 'account');
    if (changes === before) showAccount(next);
  } catch (problem) {
    if (problem.code === 'login' && changes === before) loggedOut();
  }
}

/* ---------------- sign up and log in ---------------- */

function showJoin() {
  const opening = panel === 'sign-up';
  $('join-left').textContent = opening ? 'Open an' : 'Log in to';
  $('join-right').textContent = opening ? 'account' : 'Coinleaf';
  $('name-field').hidden = $('username-hint').hidden = $('password-hint').hidden = !opening;
  $('join-password').autocomplete = opening ? 'new-password' : 'current-password';
  $('join-go').textContent = opening ? 'Open an account' : 'Log in';
  $('join-swap').textContent = opening ? 'I already have an account' : 'I need to open an account';
  $('join-swap').hash = opening ? 'log-in' : 'sign-up';
  complain($('join-form'), '');
}

$('join-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  whileBusy(form, async () => {
    try {
      const details = { name: $('join-name').value, username: $('join-username').value, password: $('join-password').value };
      enter(await ask('POST', panel === 'sign-up' ? 'signup' : 'login', details));
      form.reset();
    } catch (problem) {
      complain(form, problem.message);
    }
  });
});

function enter(next) {
  changes++;
  lines.clear();
  showAccount(next);
  if (/^#(sign-up|log-in)$/.test(location.hash)) location.hash = $('send-to').value ? 'pay-' + $('send-to').value : '';
  else route();
  scrollTo(0, 0);
}

function leave() {
  changes++;
  account = payee = null;
  lines.clear();
  for (const id of ['send-form', 'cash-form', 'convert-form']) { $(id).reset(); complain($(id), ''); }
}
function loggedOut() {
  leave();
  history.replaceState(null, '', '#log-in'); // changes the address without a second redraw, which would clear the message
  route();
  complain($('join-form'), 'You have been logged out. Log in to carry on.');
}
$('log-out').addEventListener('click', async () => {
  try { await ask('POST', 'logout'); } catch (problem) { announce(problem.message); return; }
  leave();
  location.hash = '';
  route();
});

/* ---------------- fine print ---------------- */

const LETTERING = '800 100px Anek';
const colour = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Skips a drawing if it would come out the same as last time. */
function onlyIfChanged(draw) {
  let last;
  return (look) => {
    const next = JSON.stringify(look);
    if (next !== last) draw(look);
    last = next;
  };
}
const drawField = onlyIfChanged((look) => engraveField($('field'), look));
const drawLeaf = onlyIfChanged((look) => printLeaf($('print').children, look));

function engrave() {
  const { clientWidth: width, clientHeight: height } = $('field');
  const lettered = document.fonts.check(LETTERING, 'B₹'); // drawn again once its font has arrived
  drawField({ width, height, left: colour('--btc-line'), right: colour('--inr-line'), lettered });
}

function reprint() {
  const [from, to] = PANELS[panel]?.print ?? ['btc', 'inr'];
  const { clientWidth: width, clientHeight } = $('print');
  const height = Math.ceil(clientHeight / 400) * 400; // in big steps, so a new line of text doesn't redraw it
  drawLeaf({ width, height, from: colour(`--print-${from}`), to: colour(`--print-${to}`) });
}

const turnTo = (amount) => turnLeaf($('print').children, amount);

const redraw = () => { engrave(); reprint(); };
let redrawing;
const resized = new ResizeObserver(() => { clearTimeout(redrawing); redrawing = setTimeout(redraw, 120); });
document.fonts.load(LETTERING, 'B₹').catch(() => { /* drawn with another font */ }).then(() => {
  engrave();
  resized.observe($('field'));
  resized.observe($('print'));
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
new MutationObserver(redraw).observe(document.documentElement, { attributeFilter: ['data-theme'] });

/* ---------------- start ---------------- */

const today = new Date();
$('today').setAttribute('aria-label', today.toLocaleDateString('en-IN', { dateStyle: 'long' }));
$('today').dateTime = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
$('today').replaceChildren(...$('today').dateTime.split('-').reverse().join('').split('').map((digit) => Object.assign(document.createElement('span'), { textContent: digit })));

addEventListener('hashchange', route);
preview?.start({ enter, leave });
try {
  account = await ask('GET', 'account');
  showAccount(account);
} catch { /* nobody is logged in */ }
route();
await refreshPrice();

const everyFew = (seconds, work) => setInterval(() => { if (!document.hidden) work(); }, seconds * 1_000);
everyFew(12, refreshPrice);
everyFew(4, refreshAccount);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshPrice(); refreshAccount(); } });
