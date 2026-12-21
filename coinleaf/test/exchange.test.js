import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { btc, parseBtc, parseRupees, quote, rupees, rupeesInWords, worth } from '../public/money.js';
import { PRICE_GOOD_FOR_MS, TOPUPS_PER_DAY, TOPUP_SATS, createExchange } from '../src/exchange.js';

const PRICE = 424_300_000; // ₹42,43,000 for one bitcoin

function setup() {
  let clock = Date.UTC(2026, 11, 21, 9);
  let n = 0;
  const db = new DatabaseSync(':memory:');
  const exchange = createExchange(db, { now: () => clock });
  const asha = exchange.openAccount({ username: 'asha', name: 'Asha Kurian', password: 'x' });
  const dev = exchange.openAccount({ username: 'dev', name: 'Dev Reang', password: 'x' });
  const price = exchange.addPrice({ paise: PRICE, source: 'test' });
  const requestId = () => `request-${++n}`;
  const convert = (who, side, unit, amount, more = {}) => {
    const { sats, paise } = quote({ side, unit, amount, price: PRICE });
    return exchange.convert(who, { side, unit, amount, priceId: price.id, expect: { sats, paise }, requestId: requestId(), ...more });
  };
  return { db, exchange, asha, dev, price, requestId, convert, wait: (ms) => { clock += ms; } };
}

/* ---------------- amounts ---------------- */

test('amounts are read and written exactly', () => {
  assert.equal(parseBtc('0.01'), 1_000_000);
  assert.equal(parseBtc('.5'), 50_000_000);
  assert.equal(parseBtc('0.00000001'), 1);
  assert.equal(parseBtc('0.100000000'), 10_000_000, 'extra zeros are harmless');
  assert.equal(parseRupees('42,218.5'), 4_221_850);
  assert.equal(parseRupees('₹ 1,00,000'), 10_000_000);
  assert.equal(parseRupees('0.1') + parseRupees('0.2'), parseRupees('0.3'));
  for (const bad of ['', '.', 'abc', '1.2.3', '-1', '1e5', '0.000000001', '99999999999999']) {
    assert.equal(parseBtc(bad), null, `"${bad}" is not an amount`);
  }
  assert.equal(parseRupees('10.555'), null, 'there is no half paisa');

  assert.equal(btc(1_000_000), '0.01');
  assert.equal(btc(1_000_000, { full: true }), '0.01000000');
  assert.equal(btc(1_000_000_000), '10');
  assert.equal(btc(0), '0');
  assert.equal(rupees(PRICE), '42,43,000.00');
  assert.equal(rupees(PRICE, { whole: true }), '42,43,000');
  assert.equal(rupees(1_234_567_890), '1,23,45,678.90');
  assert.equal(rupees(99_999), '999.99');
  assert.equal(rupees(5), '0.05');
});

test('amounts in words use lakhs and crores', () => {
  assert.equal(rupeesInWords(4_221_816), 'forty-two thousand two hundred eighteen rupees and sixteen paise only');
  assert.equal(rupeesInWords(PRICE), 'forty-two lakh forty-three thousand rupees only');
  assert.equal(rupeesInWords(1_000_000_000), 'one crore rupees only');
  assert.equal(rupeesInWords(101), 'one rupee and one paisa only');
  assert.equal(rupeesInWords(50), 'fifty paise only');
  assert.equal(rupeesInWords(0), 'zero rupees only');
});

test('a conversion never pays out more than it takes in', () => {
  let seed = 7;
  const next = (max) => { seed = (seed * 48_271) % 2_147_483_647; return 1 + (seed % max); };
  for (let i = 0; i < 20_000; i++) {
    const price = 100_000_000 + next(2_000_000_000);
    const sats = 10_000 + next(500_000_000);

    const sold = quote({ side: 'sell', unit: 'BTC', amount: sats, price });
    assert.equal(sold.sats, sats);
    assert.equal(sold.paise + sold.fee, worth(sats, price), 'payout and fee are exactly what the bitcoin is worth');

    const back = quote({ side: 'buy', unit: 'INR', amount: sold.paise, price });
    assert.ok(back.sats < sats, 'selling and buying straight back loses the fees');

    const target = 10_000 + next(1_000_000_000);
    const wanted = quote({ side: 'sell', unit: 'INR', amount: target, price });
    assert.equal(wanted.paise, target, 'asking for a rupee amount gives exactly that amount');
    assert.ok(worth(wanted.sats, price) >= wanted.paise + wanted.fee);

    const bought = quote({ side: 'buy', unit: 'BTC', amount: sats, price });
    assert.equal(bought.sats, sats);
    assert.ok(bought.paise - bought.fee >= worth(sats, price));
  }
});

/* ---------------- moving money ---------------- */

test('practice bitcoin can be added, up to a daily limit', () => {
  const { exchange, asha, requestId, wait } = setup();
  for (let i = 0; i < TOPUPS_PER_DAY; i++) exchange.topUp(asha, { requestId: requestId() });
  assert.equal(exchange.overview(asha).sats, TOPUP_SATS * TOPUPS_PER_DAY);
  assert.throws(() => exchange.topUp(asha, { requestId: requestId() }), /tomorrow/);
  wait(86_400_001);
  exchange.topUp(asha, { requestId: requestId() });
  assert.ok(exchange.audit().ok);
});

test('sending moves bitcoin from one person to the other', () => {
  const { exchange, asha, dev, requestId } = setup();
  exchange.topUp(asha, { requestId: requestId() });
  const line = exchange.send(asha, { to: '@Dev', sats: 1_500_000, note: ' for \n lunch ', requestId: requestId() });
  assert.deepEqual([line.kind, line.sats, line.satsAfter, line.username, line.note], ['send', -1_500_000, 3_500_000, 'dev', 'for lunch']);

  assert.equal(exchange.overview(asha).sats, 3_500_000);
  assert.equal(exchange.overview(dev).sats, 1_500_000);
  const [received] = exchange.lines(dev);
  assert.deepEqual([received.sats, received.username, received.name], [1_500_000, 'asha', 'Asha Kurian']);
  assert.ok(exchange.audit().ok);
});

test('sends that make no sense are refused and move nothing', () => {
  const { exchange, asha, dev, requestId } = setup();
  const send = (more) => () => exchange.send(asha, { to: 'dev', sats: 1_000_000, requestId: requestId(), ...more });
  assert.throws(send(), /no bitcoin yet/);
  exchange.topUp(asha, { requestId: requestId() });
  assert.throws(send({ to: 'asha' }), /your own username/);
  assert.throws(send({ to: 'nobody' }), /Nobody here is called @nobody/);
  assert.throws(send({ to: '<script>' }), /Usernames are/);
  assert.throws(send({ sats: TOPUP_SATS + 1 }), /You have 0\.05 BTC/);
  for (const sats of [0, -5_000, 1.5, NaN, Infinity, '1000000', null, 999]) {
    assert.throws(send({ sats }), /smallest amount/, `${sats} is refused`);
  }
  assert.equal(exchange.overview(asha).sats, TOPUP_SATS);
  assert.equal(exchange.overview(dev).sats, 0);
  assert.equal(exchange.lines(asha).length, 1);
  assert.ok(exchange.audit().ok);
});

test('pressing the button twice moves the money once', () => {
  const { exchange, asha, dev, requestId } = setup();
  exchange.topUp(asha, { requestId: requestId() });
  const order = { to: 'dev', sats: 1_000_000, requestId: requestId() };
  const first = exchange.send(asha, order);
  const second = exchange.send(asha, order);
  assert.equal(second.id, first.id);
  assert.equal(exchange.overview(dev).sats, 1_000_000);
  assert.throws(() => exchange.send(asha, { ...order, requestId: undefined }), /went wrong/);
});

test('selling bitcoin pays rupees less the fee', () => {
  const { exchange, asha, requestId, convert } = setup();
  exchange.topUp(asha, { requestId: requestId() });
  const line = convert(asha, 'sell', 'BTC', 1_000_000);
  assert.equal(line.fee, 21_215); // 0.5% of ₹42,430
  assert.equal(line.paise, 4_221_785);
  const { sats, paise } = exchange.overview(asha);
  assert.deepEqual([sats, paise], [4_000_000, 4_221_785]);
  assert.ok(exchange.audit().ok);
});

test('rupees can be turned back into bitcoin', () => {
  const { exchange, asha, requestId, convert } = setup();
  exchange.topUp(asha, { requestId: requestId() });
  convert(asha, 'sell', 'INR', 1_000_000); // exactly ₹10,000
  assert.equal(exchange.overview(asha).paise, 1_000_000);
  convert(asha, 'buy', 'INR', 1_000_000);
  assert.equal(exchange.overview(asha).paise, 0);
  assert.ok(exchange.overview(asha).sats < TOPUP_SATS);
  assert.throws(() => convert(asha, 'buy', 'INR', 1_000_000), /no rupees yet/);
  assert.ok(exchange.audit().ok);
});

test('a conversion needs a current price and the amount that was shown', () => {
  const { exchange, asha, requestId, convert, wait } = setup();
  exchange.topUp(asha, { requestId: requestId() });
  assert.throws(() => convert(asha, 'sell', 'BTC', 1_000_000, { expect: { sats: 1_000_000, paise: 9_999_999 } }), /price has changed/);
  assert.throws(() => convert(asha, 'sell', 'BTC', 1_000_000, { priceId: 999 }), /price has changed/);
  assert.throws(() => convert(asha, 'sell', 'BTC', 1_000), /smallest conversion is ₹100/);
  assert.throws(() => convert(asha, 'sell', 'BTC', TOPUP_SATS + 1), /You have 0\.05 BTC/);
  assert.throws(() => exchange.convert(asha, { side: 'gift', unit: 'BTC', amount: 1, requestId: requestId() }), /Choose what/);
  wait(PRICE_GOOD_FOR_MS + 1);
  assert.throws(() => convert(asha, 'sell', 'BTC', 1_000_000), /price has changed/);
  assert.equal(exchange.overview(asha).sats, TOPUP_SATS);
});

test('cashing out leaves the rupee balance and is confirmed by the bank', () => {
  const { exchange, asha, requestId, convert, wait } = setup();
  exchange.topUp(asha, { requestId: requestId() });
  convert(asha, 'sell', 'INR', 1_000_000);
  assert.throws(() => exchange.cashOut(asha, { paise: 1_000_001, requestId: requestId() }), /You have ₹10,000\.00/);
  assert.throws(() => exchange.cashOut(asha, { paise: 9_999, requestId: requestId() }), /smallest cash-out is ₹100/);
  assert.equal(exchange.cashOut(asha, { paise: 600_000, requestId: requestId() }).status, 'on its way');
  assert.equal(exchange.overview(asha).paise, 400_000);
  wait(10_000);
  assert.equal(exchange.lines(asha)[0].status, 'paid');
  assert.ok(exchange.audit().ok);
});

test('if anything fails part-way, nothing is recorded', () => {
  const { db, exchange, asha, requestId, convert } = setup();
  exchange.topUp(asha, { requestId: requestId() });
  db.exec(`CREATE TRIGGER trip BEFORE INSERT ON ledger WHEN NEW.amount = 21215 BEGIN SELECT RAISE(ABORT, 'power cut'); END`);
  assert.throws(() => convert(asha, 'sell', 'BTC', 1_000_000), /power cut/); // trips on the very last line
  assert.equal(exchange.overview(asha).sats, TOPUP_SATS);
  assert.equal(exchange.overview(asha).paise, 0);
  assert.equal(exchange.lines(asha).length, 1);
  assert.ok(exchange.audit().ok);
});

test('ledger lines cannot be changed, and balances cannot go below zero', () => {
  const { db, exchange, asha, requestId } = setup();
  exchange.topUp(asha, { requestId: requestId() });
  assert.throws(() => db.exec('UPDATE ledger SET amount = 1'), /permanent/);
  assert.throws(() => db.exec('DELETE FROM ledger'), /permanent/);
  assert.throws(() => db.exec(`UPDATE accounts SET balance = -1 WHERE owner = 'user:${asha}'`), /CHECK/);
  db.exec(`UPDATE accounts SET balance = balance + 1 WHERE owner = 'user:${asha}' AND currency = 'BTC'`);
  assert.equal(exchange.audit().ok, false, 'the audit notices a balance that was tampered with');
});

test('the books still balance after thousands of random movements', () => {
  const { exchange, asha, dev, requestId, convert, wait } = setup();
  let seed = 11;
  const pick = (max) => { seed = (seed * 48_271) % 2_147_483_647; return seed % max; };
  let done = 0;
  for (let i = 0; i < 3_000; i++) {
    const [me, other] = pick(2) ? [asha, 'dev'] : [dev, 'asha'];
    try {
      [
        () => exchange.topUp(me, { requestId: requestId() }),
        () => exchange.send(me, { to: other, sats: 1_000 + pick(4_000_000), requestId: requestId() }),
        () => convert(me, 'sell', 'BTC', 1 + pick(4_000_000)),
        () => convert(me, 'sell', 'INR', 1 + pick(9_000_000)),
        () => convert(me, 'buy', 'INR', 1 + pick(9_000_000)),
        () => convert(me, 'buy', 'BTC', 1 + pick(3_000_000)),
        () => exchange.cashOut(me, { paise: 1 + pick(3_000_000), requestId: requestId() }),
      ][pick(7)]();
      done++;
    } catch (error) {
      assert.equal(error.constructor.name, 'Refusal', error.stack);
    }
    if (i % 100 === 0) wait(1);
  }
  assert.ok(done > 500, `${done} movements went through`);
  assert.deepEqual(exchange.audit(), { ok: true, wrong: [], totals: [] });
});

/* ---------------- people and passbook ---------------- */

test('usernames are unique, tidy and not misleading', () => {
  const { exchange } = setup();
  const open = (username, name = 'Someone') => () => exchange.openAccount({ username, name, password: 'x' });
  assert.throws(open('ASHA'), /taken/);
  assert.throws(open('support'), /taken/);
  for (const bad of ['ab', '1abc', 'has space', 'a'.repeat(21), 'emoji🙂', '', null]) assert.throws(open(bad), /Usernames are/);
  assert.throws(open('fine', 'Bank ✓ verified'), /Enter your name/);
  assert.throws(open('fine', ''), /Enter your name/);
  open('fine', 'അനു  ജോസഫ്')();
  assert.equal(exchange.member('fine').name, 'അനു ജോസഫ്');
  assert.equal(exchange.member('fine').password, undefined);
});

test('the passbook comes in pages and shows only your own lines', () => {
  const { exchange, asha, dev, requestId } = setup();
  exchange.topUp(asha, { requestId: requestId() });
  for (let i = 0; i < 25; i++) exchange.send(asha, { to: 'dev', sats: 1_000, requestId: requestId() });
  exchange.topUp(dev, { requestId: requestId() });
  const first = exchange.lines(asha);
  const second = exchange.lines(asha, { before: first.at(-1).id });
  assert.deepEqual([first.length, second.length], [20, 6]);
  assert.equal(second.at(-1).kind, 'topup');
  assert.equal(new Set([...first, ...second].map((l) => l.id)).size, 26);
  assert.equal(exchange.lines(dev).length, 20);
});
