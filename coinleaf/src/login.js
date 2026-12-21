/* Passwords and sessions. Neither is ever stored in a form that could be used
   to log in: passwords are kept as scrypt hashes and session tokens as SHA-256. */

import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export const SESSION_MS = 7 * 86_400_000;

const stretch = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

export const passwords = {
  async hash(password) {
    const salt = randomBytes(16);
    const key = await stretch(password.normalize('NFKC'), salt, 32, COST);
    return `${salt.toString('base64url')}.${key.toString('base64url')}`;
  },
  async check(password, stored) {
    const [salt, key] = stored.split('.').map((part) => Buffer.from(part, 'base64url'));
    return timingSafeEqual(key, await stretch(password.normalize('NFKC'), salt, 32, COST));
  },
};

export function createSessions(db, { now = Date.now } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
    expires_at INTEGER NOT NULL
  )`);
  const hash = (token) => createHash('sha256').update(token).digest('base64url');

  return {
    start(userId) {
      const token = randomBytes(32).toString('base64url');
      db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now());
      db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hash(token), userId, now() + SESSION_MS);
      return token;
    },
    find(token) {
      if (!token) return null;
      return db.prepare('SELECT user_id AS id FROM sessions WHERE token_hash = ? AND expires_at > ?').get(hash(token), now())?.id ?? null;
    },
    end(token) {
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
    },
  };
}
