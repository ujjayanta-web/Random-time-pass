/* Starts the site: npm start, then open http://localhost:3000

   Settings, all optional:
     PORT         which port to use (3000)
     DATA_DIR     where to keep the database (the data folder next to this file)
     TRUST_PROXY  set to 1 on a hosting service that puts a proxy in front */

import { mkdirSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`This site needs Node 22.13 or newer, and this is ${process.version}. Get the current one from https://nodejs.org`);
  process.exit(1);
}
const { DatabaseSync } = await import('node:sqlite');
const { createWebsite } = await import('./src/web.js');

const dataDir = process.env.DATA_DIR || path.join(import.meta.dirname, 'data');
mkdirSync(dataDir, { recursive: true, mode: 0o700 }); // only this user can read it
const db = new DatabaseSync(path.join(dataDir, 'coinleaf.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

const website = createWebsite({
  db,
  folder: path.join(import.meta.dirname, 'public'),
  trustProxy: process.env.TRUST_PROXY === '1',
});
const { ok, wrong, totals } = website.exchange.audit();
if (!ok) {
  console.error('The books do not balance, so the site will not start.', { wrong, totals });
  process.exit(1);
}

const server = http.createServer(website);
const port = Number(process.env.PORT) || 3000;
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Close the other program, or set PORT to another number.` : error);
  process.exit(1);
});
server.listen(port, () => console.log(`Coinleaf is running at http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(() => { db.close(); process.exit(0); });
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 3_000).unref();
  });
}
