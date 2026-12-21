/* The engine: who owns what, and every way money can move.

   Each movement is written as a set of ledger lines that add up to zero, so
   bitcoin or rupees can change hands but never appear or vanish. A movement
   happens completely or not at all, and ledger lines can't be edited later.

   Nothing here touches the real Bitcoin network or a real bank. Practice coins
   come from house:practice and cash-outs end in house:bank; those two places
   are where real providers would be connected. */

import { MIN_CASHOUT_PAISE, MIN_CONVERT_PAISE, MIN_SEND_SATS, btc, quote, rupees } from '../public/money.js';

export const PRICE_GOOD_FOR_MS = 60_000; // how long after publishing a price we still honour it
export const TOPUP_SATS = 5_000_000; // 0.05 practice bitcoin at a time
export const TOPUPS_PER_DAY = 5;
const BANK_TAKES_MS = 8_000; // how long the practice bank takes to pay out
const DAY_MS = 86_400_000;
const PAGE = 20;

const RESERVED = new Set(['admin', 'administrator', 'bank', 'coinleaf', 'help', 'official', 'security', 'staff', 'support']);

const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password TEXT NOT NULL,
  bank_ending TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS prices (
  id INTEGER PRIMARY KEY,
  paise INTEGER NOT NULL CHECK (paise > 0),
  source TEXT NOT NULL,
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY,
  owner TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('BTC', 'INR')),
  balance INTEGER NOT NULL DEFAULT 0,
  UNIQUE (owner, currency),
  CHECK (balance >= 0 OR owner LIKE 'house:%')
);

CREATE TABLE IF NOT EXISTS movements (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('topup', 'send', 'sell', 'buy', 'cashout')),
  user_id INTEGER NOT NULL REFERENCES users (id),
  request_id TEXT NOT NULL,
  to_user_id INTEGER REFERENCES users (id),
  price_id INTEGER REFERENCES prices (id),
  fee_paise INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done', 'on its way', 'paid')),
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, request_id)
);

CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY,
  movement_id INTEGER NOT NULL REFERENCES movements (id),
  account_id INTEGER NOT NULL REFERENCES accounts (id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  balance_after INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ledger_by_account ON ledger (account_id, movement_id);

CREATE TRIGGER IF NOT EXISTS ledger_no_edits BEFORE UPDATE ON ledger
  BEGIN SELECT RAISE(ABORT, 'ledger lines are permanent'); END;
CREATE TRIGGER IF NOT EXISTS ledger_no_deletes BEFORE DELETE ON ledger
  BEGIN SELECT RAISE(ABORT, 'ledger lines are permanent'); END;
`;

/** Something the person can fix or needs to know. The message is shown to them as it is. */
export class Refusal extends Error {
  constructor(message, { code = 'refused', status = 400 } = {}) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** One line of plain text, without the invisible characters that can reorder what is on screen. */
function tidyNote(value) {
  const text = String(value ?? '').replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069\s]+/gu, ' ').trim();
  return [...text].slice(0, 60).join('');
}

/**
 * db needs exec(sql) and prepare(sql) returning { get, all, run }, which is what
 * node:sqlite provides. The preview in the browser passes a small stand-in.
 */
export function createExchange(db, { now = Date.now, random = Math.random } = {}) {
  db.exec(SCHEMA);

  const cache = new Map();
  const sql = (text) => {
    if (!cache.has(text)) cache.set(text, db.prepare(text));
    return cache.get(text);
  };

  function atomically(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* SQLite has already undone it, for example when the disk is full */ }
      throw error;
    }
  }

  /* ---------------- ledger ---------------- */

  function accountId(owner, currency) {
    const find = () => sql('SELECT id FROM accounts WHERE owner = ?1 AND currency = ?2').get(owner, currency);
    if (!find()) sql('INSERT INTO accounts (owner, currency) VALUES (?1, ?2)').run(owner, currency);
    return find().id;
  }
  const mine = (userId, currency) => accountId('user:' + userId, currency);

  function balance(userId, currency) {
    return sql('SELECT balance FROM accounts WHERE owner = ?1 AND currency = ?2').get('user:' + userId, currency)?.balance ?? 0;
  }

  /**
   * Records one movement and its ledger lines. `requestId` is made up by the
   * browser for each press of a button: if the same one arrives twice (a double
   * tap, or a retry on a bad connection) the money still moves only once.
   */
  function move({ kind, userId, requestId, legs, toUserId = null, priceId = null, fee = 0, note = '', status = 'done' }) {
    const sums = { BTC: 0, INR: 0 };
    for (const [, currency, amount] of legs) sums[currency] += amount;
    if (sums.BTC !== 0 || sums.INR !== 0) throw new Error('ledger lines do not balance');

    const { id } = sql(`INSERT INTO movements (kind, user_id, request_id, to_user_id, price_id, fee_paise, note, status, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) RETURNING id`)
      .get(kind, userId, requestId, toUserId, priceId, fee, note, status, now());

    for (const [owner, currency, amount] of legs) {
      if (amount === 0) continue;
      const account = accountId(owner, currency);
      const after = sql('UPDATE accounts SET balance = balance + ?1 WHERE id = ?2 RETURNING balance').get(amount, account).balance;
      sql('INSERT INTO ledger (movement_id, account_id, amount, balance_after) VALUES (?1, ?2, ?3, ?4)').run(id, account, amount, after);
    }
    return id;
  }

  /** Runs `work` unless this request was already carried out. Returns the movement either way. */
  function once(userId, requestId, work) {
    if (typeof requestId !== 'string' || !/^[\w-]{8,64}$/.test(requestId)) {
      throw new Refusal('Something went wrong with that request. Reload the page and try again.');
    }
    const id = atomically(() => {
      const done = sql('SELECT id FROM movements WHERE user_id = ?1 AND request_id = ?2').get(userId, requestId);
      return done ? done.id : work();
    });
    return lines(userId, { only: id })[0];
  }

  function atLeast(smallest, value, message) {
    if (!Number.isSafeInteger(value) || value < smallest) throw new Refusal(message);
  }

  function needs(userId, currency, amount) {
    const have = balance(userId, currency);
    if (amount <= have) return;
    if (have === 0) throw new Refusal(currency === 'BTC' ? 'You have no bitcoin yet.' : 'You have no rupees yet.');
    throw new Refusal(`You have ${currency === 'BTC' ? btc(have) + ' BTC' : '₹' + rupees(have)}. Enter that much or less.`);
  }

  /* ---------------- people ---------------- */

  function checkUsername(value) {
    const username = String(value ?? '').trim().replace(/^@/, '').toLowerCase();
    if (!/^[a-z][a-z0-9]{2,19}$/.test(username)) {
      throw new Refusal('Usernames are 3 to 20 letters and numbers, starting with a letter.');
    }
    return username;
  }

  function checkNewMember({ username, name }) {
    const clean = checkUsername(username);
    const tidy = String(name ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!/^[\p{L}\p{M}][\p{L}\p{M} .'’-]{0,39}$/u.test(tidy)) {
      throw new Refusal('Enter your name using letters, up to 40 characters.');
    }
    if (RESERVED.has(clean) || findUser(clean)) {
      throw new Refusal(`@${clean} is taken. Try another username.`, { code: 'taken', status: 409 });
    }
    return { username: clean, name: tidy };
  }

  function openAccount({ username, name, password }) {
    const member = checkNewMember({ username, name });
    const ending = String(Math.floor(random() * 10_000)).padStart(4, '0');
    return atomically(() => {
      const { id } = sql('INSERT INTO users (username, name, password, bank_ending, created_at) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id')
        .get(member.username, member.name, password, ending, now());
      mine(id, 'BTC');
      mine(id, 'INR');
      return id;
    });
  }

  function findUser(username) {
    return sql('SELECT id, username, name, password FROM users WHERE username = ?1').get(String(username));
  }

  function member(username) {
    const found = findUser(checkUsername(username));
    if (!found) throw new Refusal(`Nobody here is called @${checkUsername(username)}. Check the spelling.`, { code: 'unknown', status: 404 });
    return { id: found.id, username: found.username, name: found.name };
  }

  /* ---------------- price ---------------- */

  let clearedAt = 0;

  function addPrice({ paise, source }) {
    if (!Number.isSafeInteger(paise) || paise <= 0) throw new Error('not a usable price');
    if (now() - clearedAt > DAY_MS) {
      // Once a day, forget old prices that nobody converted at.
      sql('DELETE FROM prices WHERE at < ?1 AND id NOT IN (SELECT price_id FROM movements WHERE price_id IS NOT NULL)').run(now() - DAY_MS);
      clearedAt = now();
    }
    sql('INSERT INTO prices (paise, source, at) VALUES (?1, ?2, ?3)').run(paise, source, now());
    return latestPrice();
  }

  function latestPrice() {
    return sql('SELECT id, paise, source, at FROM prices ORDER BY id DESC LIMIT 1').get();
  }

  /* ---------------- the ways money moves ---------------- */

  function topUp(userId, { requestId }) {
    return once(userId, requestId, () => {
      if (topUpsLeft(userId) === 0) {
        throw new Refusal("You've had today's practice bitcoin. You can add more tomorrow.", { code: 'limit', status: 429 });
      }
      return move({
        kind: 'topup', userId, requestId,
        legs: [['house:practice', 'BTC', -TOPUP_SATS], ['user:' + userId, 'BTC', TOPUP_SATS]],
      });
    });
  }

  function topUpsLeft(userId) {
    const used = sql("SELECT COUNT(*) AS n FROM movements WHERE user_id = ?1 AND kind = 'topup' AND created_at > ?2").get(userId, now() - DAY_MS).n;
    return Math.max(0, TOPUPS_PER_DAY - used);
  }

  function send(userId, { to, sats, note, requestId }) {
    const smallest = `The smallest amount you can send is ${btc(MIN_SEND_SATS)} BTC.`;
    return once(userId, requestId, () => {
      const receiver = member(to);
      if (receiver.id === userId) throw new Refusal("That's your own username. Enter the person you want to pay.");
      atLeast(MIN_SEND_SATS, sats, smallest);
      needs(userId, 'BTC', sats);
      return move({
        kind: 'send', userId, requestId, toUserId: receiver.id,
        note: tidyNote(note),
        legs: [['user:' + userId, 'BTC', -sats], ['user:' + receiver.id, 'BTC', sats]],
      });
    });
  }

  /**
   * `expect` is the pair of amounts the person saw on the button. If ours
   * differ for any reason, nothing moves.
   */
  function convert(userId, { side, unit, amount, priceId, expect, requestId }) {
    const smallest = `The smallest conversion is ₹${rupees(MIN_CONVERT_PAISE, { whole: true })}.`;
    return once(userId, requestId, () => {
      if (!['sell', 'buy'].includes(side) || !['BTC', 'INR'].includes(unit)) throw new Refusal('Choose what to convert.');
      atLeast(1, amount, smallest);

      const price = Number.isSafeInteger(priceId) && sql('SELECT id, paise, at FROM prices WHERE id = ?1').get(priceId);
      if (!price || now() - price.at > PRICE_GOOD_FOR_MS) {
        throw new Refusal('The price has changed. Check the new amount and try again.', { code: 'price', status: 409 });
      }
      const { sats, paise, fee } = quote({ side, unit, amount, price: price.paise });
      if (paise < MIN_CONVERT_PAISE || sats <= 0) throw new Refusal(smallest);
      if (expect?.sats !== sats || expect?.paise !== paise) {
        throw new Refusal('The price has changed. Check the new amount and try again.', { code: 'price', status: 409 });
      }

      const me = 'user:' + userId;
      needs(userId, side === 'sell' ? 'BTC' : 'INR', side === 'sell' ? sats : paise);
      const legs = side === 'sell'
        ? [[me, 'BTC', -sats], ['house:desk', 'BTC', sats], ['house:desk', 'INR', -(paise + fee)], [me, 'INR', paise], ['house:fees', 'INR', fee]]
        : [[me, 'INR', -paise], ['house:desk', 'INR', paise - fee], ['house:fees', 'INR', fee], ['house:desk', 'BTC', -sats], [me, 'BTC', sats]];
      return move({ kind: side, userId, requestId, priceId: price.id, fee, legs });
    });
  }

  function cashOut(userId, { paise, requestId }) {
    const smallest = `The smallest cash-out is ₹${rupees(MIN_CASHOUT_PAISE, { whole: true })}.`;
    return once(userId, requestId, () => {
      atLeast(MIN_CASHOUT_PAISE, paise, smallest);
      needs(userId, 'INR', paise);
      return move({
        kind: 'cashout', userId, requestId, status: 'on its way',
        legs: [['user:' + userId, 'INR', -paise], ['house:bank', 'INR', paise]],
      });
    });
  }

  /** The practice bank confirms payouts a few seconds after they are made. */
  function settle() {
    sql("UPDATE movements SET status = 'paid' WHERE status = 'on its way' AND created_at <= ?1").run(now() - BANK_TAKES_MS);
  }

  /* ---------------- reading ---------------- */

  function overview(userId) {
    const user = sql('SELECT username, name, bank_ending AS bankEnding FROM users WHERE id = ?1').get(userId);
    if (!user) return null;
    return { ...user, sats: balance(userId, 'BTC'), paise: balance(userId, 'INR'), topUpsLeft: topUpsLeft(userId) };
  }

  /** One person's passbook, newest first. */
  function lines(userId, { before = Number.MAX_SAFE_INTEGER, only = null } = {}) {
    settle();
    const rows = sql(`
      WITH page AS (
        SELECT DISTINCT movement_id AS id FROM ledger
        WHERE account_id IN (?1, ?2) AND movement_id < ?3 AND (?4 IS NULL OR movement_id = ?4)
        ORDER BY movement_id DESC LIMIT ?5
      )
      SELECT m.id, m.kind, m.created_at AS at, m.note, m.status, m.fee_paise AS fee,
             b.amount AS sats, b.balance_after AS satsAfter, r.amount AS paise, r.balance_after AS paiseAfter,
             p.paise AS price, u.username, u.name
      FROM page JOIN movements m ON m.id = page.id
      LEFT JOIN ledger b ON b.movement_id = m.id AND b.account_id = ?1
      LEFT JOIN ledger r ON r.movement_id = m.id AND r.account_id = ?2
      LEFT JOIN prices p ON p.id = m.price_id
      LEFT JOIN users u ON u.id = CASE WHEN m.user_id = ?6 THEN m.to_user_id ELSE m.user_id END
      ORDER BY m.id DESC`)
      .all(mine(userId, 'BTC'), mine(userId, 'INR'), before, only, PAGE, userId);
    return rows.map((row) => ({ ...row }));
  }

  /** Checks the books: every account matches its ledger lines and each currency adds up to zero. */
  function audit() {
    const wrong = sql(`SELECT a.owner, a.currency, a.balance, COALESCE(SUM(l.amount), 0) AS lines
      FROM accounts a LEFT JOIN ledger l ON l.account_id = a.id GROUP BY a.id HAVING a.balance <> lines`).all();
    const totals = sql('SELECT currency, SUM(balance) AS total FROM accounts GROUP BY currency HAVING total <> 0').all();
    return { ok: wrong.length === 0 && totals.length === 0, wrong, totals };
  }

  return {
    openAccount, checkNewMember, findUser, member, addPrice, latestPrice,
    topUp, send, convert, cashOut, overview, lines, audit,
  };
}
