/* The web server: hands out the files in public/ and passes /api/ requests on. */

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createApi } from './api.js';
import { createExchange } from './exchange.js';
import { SESSION_MS, createSessions, passwords } from './login.js';
import { createPriceFeed } from './price.js';

const COOKIE = 'coinleaf';
const BODY_LIMIT = 10_000;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
const SECURITY = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'referrer-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
};

/** Reads every public file once, so a request can only ever get a file that was there at the start. */
function loadFiles(folder) {
  const files = new Map();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const type = entry.isFile() && TYPES[path.extname(entry.name)];
    if (!type) continue;
    const full = path.join(entry.parentPath, entry.name);
    const body = readFileSync(full);
    const url = '/' + path.relative(folder, full).split(path.sep).join('/');
    files.set(url, {
      body, type,
      zipped: type.startsWith('font') ? null : gzipSync(body),
      etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"`,
    });
  }
  files.set('/', files.get('/index.html'));
  return files;
}

class BadRequest extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function readJson(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new BadRequest(415, 'Send JSON.');
  if (Number(req.headers['content-length']) > BODY_LIMIT) throw new BadRequest(413, 'That is too long.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new BadRequest(413, 'That is too long.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch { /* fall through */ }
  throw new BadRequest(400, 'That request could not be read.');
}

/** Another website must not be able to press buttons here on a logged-in visitor's behalf. */
function fromThisSite(req) {
  const site = req.headers['sec-fetch-site'];
  if (site) return site === 'same-origin' || site === 'none';
  const { origin, host } = req.headers;
  return !origin || (URL.canParse(origin) && new URL(origin).host === host);
}

/**
 * trustProxy: set this when a hosting service sits in front of the server, so
 * the visitor's address and https are read from the headers it adds.
 */
export function createWebsite({ db, folder, trustProxy = false, now = Date.now, priceOptions = {} }) {
  const exchange = createExchange(db, { now });
  const sessions = createSessions(db, { now });
  const currentPrice = createPriceFeed({ exchange, now, ...priceOptions });
  const handle = createApi({ exchange, currentPrice, passwords, now });
  const files = loadFiles(folder);

  function sendFile(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' });
      return res.end();
    }
    const file = files.get(url.pathname);
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      return res.end('<!DOCTYPE html><html lang="en"><title>Page not found</title><p>There is no page here. <a href="/">Go to the front page</a>');
    }
    const headers = {
      etag: file.etag,
      vary: 'accept-encoding',
      'cache-control': file.type === 'font/woff2' ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (req.headers['if-none-match'] === file.etag) {
      res.writeHead(304, headers);
      return res.end();
    }
    const zipped = file.zipped && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    const body = zipped ? file.zipped : file.body;
    if (zipped) headers['content-encoding'] = 'gzip';
    res.writeHead(200, { ...headers, 'content-type': file.type, 'content-length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  async function answerApi(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'POST') throw new BadRequest(405, 'Use GET or POST.');
    if (req.method === 'POST' && !fromThisSite(req)) throw new BadRequest(403, 'That request came from another website.');

    const forwarded = trustProxy ? req.headers : {};
    const token = new RegExp(`(?:^|; )${COOKIE}=([\\w-]{43})(?:;|$)`).exec(req.headers.cookie ?? '')?.[1];
    const answer = await handle({
      route: `${req.method} ${url.pathname.slice('/api/'.length)}`,
      query: Object.fromEntries(url.searchParams),
      body: req.method === 'POST' ? await readJson(req) : {},
      userId: sessions.find(token),
      ip: String(forwarded['x-forwarded-for'] ?? '').split(',').at(-1).trim() || req.socket.remoteAddress,
    });

    if (answer.signIn || answer.signOut) {
      sessions.end(token);
      const secure = forwarded['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      const [value, age] = answer.signIn ? [sessions.start(answer.signIn), SESSION_MS / 1000] : ['', 0];
      res.setHeader('set-cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`);
    }
    sendJson(res, answer.status, answer.body);
  }

  function sendJson(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  async function website(req, res) {
    for (const [name, value] of Object.entries(SECURITY)) res.setHeader(name, value);
    try {
      if (!URL.canParse('http://site' + req.url)) throw new BadRequest(400, 'That address could not be read.');
      const url = new URL('http://site' + req.url);
      if (url.pathname.startsWith('/api/')) await answerApi(req, res, url);
      else sendFile(req, res, url);
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (error instanceof BadRequest) return sendJson(res, error.status, { code: 'bad request', message: error.message });
      console.error(error);
      sendJson(res, 500, { code: 'broken', message: 'Something went wrong on our side. Check your balance before you try again.' });
    }
  }
  website.exchange = exchange;
  return website;
}
