/* What the pages can ask for. This file knows nothing about HTTP or cookies:
   src/web.js deals with those, and the browser preview calls it directly. */

import { Refusal } from './exchange.js';

const MINUTE = 60_000;

/** Refuses anything done too often. Counts are kept in memory and start again when the server restarts. */
function createLimiter(now) {
  const recent = new Map();
  return function limit(what, most, per) {
    if (recent.size > 5_000) {
      for (const [key, times] of recent) if (times.at(-1) < now() - 60 * MINUTE) recent.delete(key);
    }
    const times = (recent.get(what) ?? []).filter((time) => time > now() - per);
    if (times.length >= most) throw new Refusal('Too many tries. Wait a few minutes, then try again.', { code: 'slow', status: 429 });
    recent.set(what, [...times, now()]);
  };
}

/**
 * passwords needs hash(text) and check(text, hash).
 * Returns handle({ route, query, body, userId, ip }), which gives back
 * { status, body } and sometimes signIn: userId or signOut: true.
 */
export function createApi({ exchange, currentPrice, passwords, now = Date.now }) {
  const limit = createLimiter(now);

  function page(userId, before) {
    const lines = exchange.lines(userId, { before });
    return { lines, more: lines.length > 0 && exchange.lines(userId, { before: lines.at(-1).id }).length > 0 };
  }
  const account = (userId) => ({ ...exchange.overview(userId), ...page(userId) });

  /** Every way of moving money answers with the line it printed and the account as it is now. */
  const movement = (act) => ({ userId, body }) => {
    limit(`move ${userId}`, 30, MINUTE);
    const line = act(userId, body);
    return { body: { printed: line.id, account: account(userId) } };
  };

  const forAnyone = {
    'GET price': async () => ({ body: await currentPrice() }),

    'POST signup': async ({ body, ip }) => {
      limit(`signup ${ip}`, 30, 60 * MINUTE);
      exchange.checkNewMember(body);
      const password = String(body.password ?? '');
      if (password.length < 8 || password.length > 200) throw new Refusal('Choose a password of at least 8 characters.');
      const id = exchange.openAccount({ username: body.username, name: body.name, password: await passwords.hash(password) });
      return { signIn: id, body: account(id) };
    },

    'POST login': async ({ body, ip }) => {
      const username = String(body.username ?? '').trim().replace(/^@/, '').toLowerCase().slice(0, 40);
      limit(`login ${ip}`, 60, 10 * MINUTE);
      limit(`login ${ip} ${username}`, 10, 10 * MINUTE);
      const user = exchange.findUser(username);
      if (!user || !(await passwords.check(String(body.password ?? '').slice(0, 200), user.password))) {
        throw new Refusal("That username and password don't match.", { code: 'login', status: 401 });
      }
      return { signIn: user.id, body: account(user.id) };
    },

    'POST logout': () => ({ signOut: true, body: {} }),
  };

  const forMembers = {
    'GET account': ({ userId }) => ({ body: account(userId) }),

    'GET passbook': ({ userId, query }) => {
      const before = Number(query.before);
      if (!Number.isSafeInteger(before)) throw new Refusal('Reload the page and try again.');
      return { body: page(userId, before) };
    },

    'GET member': ({ userId, query }) => {
      limit(`look up ${userId}`, 60, MINUTE);
      const { username, name } = exchange.member(query.username);
      return { body: { username, name } };
    },

    'POST topup': movement(exchange.topUp),
    'POST send': movement(exchange.send),
    'POST convert': movement(exchange.convert),
    'POST cashout': movement(exchange.cashOut),
  };

  return async function handle(request) {
    try {
      const open = Object.hasOwn(forAnyone, request.route) && forAnyone[request.route];
      const closed = Object.hasOwn(forMembers, request.route) && forMembers[request.route];
      if (!open && !closed) throw new Refusal('There is nothing here.', { code: 'missing', status: 404 });
      if (closed && !request.userId) throw new Refusal('Log in to continue.', { code: 'login', status: 401 });
      return { status: 200, ...(await (open || closed)(request)) };
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return { status: error.status, body: { code: error.code, message: error.message } };
    }
  };
}
