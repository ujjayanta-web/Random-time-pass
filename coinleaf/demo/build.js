/* Builds the demo: the site running in one browser tab, with two sample people
   and no server. The result goes to coinleaf-demo, next to the coinleaf folder,
   and is plain files that any website can hand out.

   Run `npm install` once, then `npm run demo`. */

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ADDRESS = 'https://ujjayanta-web.github.io/Random-time-pass/coinleaf-demo/'; // where it is published
const here = import.meta.dirname;
const from = (...parts) => path.join(here, '..', ...parts);
const to = (...parts) => path.join(here, '..', '..', 'coinleaf-demo', ...parts);

rmSync(to(), { recursive: true, force: true });
mkdirSync(to(), { recursive: true });
cpSync(from('public'), to('public'), { recursive: true });
rmSync(to('public', 'index.html'));
const engine = ['api.js', 'exchange.js', 'price.js'];
for (const file of engine) cpSync(from('src', file), to('src', file));
for (const file of ['demo.js', 'demo.css', 'share.jpg']) cpSync(path.join(here, file), to(file));
for (const file of ['sql-wasm.js', 'sql-wasm.wasm']) cpSync(from('node_modules', 'sql.js', 'dist', file), to(file));
cpSync(from('node_modules', 'sql.js', 'LICENSE'), to('sql-wasm-LICENSE.txt'));

let page = readFileSync(from('public', 'index.html'), 'utf8');

/** Replaces text that must be there exactly once, so a changed page can't quietly break the demo. */
function swap(old, next) {
  if (page.split(old).length !== 2) throw new Error(`Expected to find this once: ${old}`);
  page = page.replace(old, () => next);
}

swap('<!DOCTYPE html>', '<!DOCTYPE html>\n<!-- Built by "npm run demo" in the coinleaf project. Changes made here are lost at the next build. -->');
swap('<title>Coinleaf</title>', `<title>Coinleaf, a play-money bitcoin demo</title>
<meta name="robots" content="noindex" />
<meta property="og:type" content="website" />
<meta property="og:title" content="Coinleaf, a play-money bitcoin demo" />
<meta property="og:description" content="Send bitcoin between two sample people, convert it to rupees and cash out. None of it is real." />
<meta property="og:url" content="${ADDRESS}" />
<meta property="og:image" content="${ADDRESS}share.jpg" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />`);

/* Everything the page needs is asked for at once, which matters on a slow phone. */
const modules = ['public/app.js', 'public/engraving.js', 'public/money.js', 'public/qr.js', ...engine.map((file) => `src/${file}`)];
swap('href="icon.svg"', 'href="public/icon.svg"');
swap('href="fonts/anek-latin.woff2"', 'href="public/fonts/anek-latin.woff2"');
swap('<link rel="stylesheet" href="style.css" />', `<script>
/* Until the demo has started, pressing its button only reloads the page. If a file didn't arrive, that is what helps. */
addEventListener('error', () => {
  const button = document.getElementById('convert-go');
  if (button?.textContent !== 'Loading') return;
  button.textContent = "Couldn't load. Try again";
  button.disabled = false;
}, true);
</script>
<link rel="preload" href="sql-wasm.wasm" as="fetch" type="application/wasm" crossorigin />
${modules.map((file) => `<link rel="modulepreload" href="${file}" />`).join('\n')}
<link rel="stylesheet" href="public/style.css" />
<link rel="stylesheet" href="demo.css" />`);
swap('<script type="module" src="app.js"></script>', '<script defer src="sql-wasm.js"></script>\n<script type="module" src="demo.js"></script>');

/* Strangers see this page, so it says plainly that nothing on it is real, and it has no box for a password. */
swap('Practice site. The bitcoin and rupees here are play money. Never send real bitcoin to anyone on it.', 'Demo with two sample people. The bitcoin and rupees are play money, and it starts again when you reload.');
swap('Receive bitcoin, and send it to anyone here by username.', 'Receive play bitcoin, and send it to someone by username.');
swap('Convert at the current price, then cash out to your bank.', 'Convert it at a practice price, then cash out to a pretend bank.');
swap('Everything else is the real thing: your login, payments between people here, the sums and the passbook.', 'The two people are made up too. The demo runs inside your browser, and nothing you type is sent anywhere.');
swap('<input id="join-password" type="password" autocomplete="new-password" />', '<input id="join-password" />');

writeFileSync(to('index.html'), page);
console.log('The demo is in coinleaf-demo');
