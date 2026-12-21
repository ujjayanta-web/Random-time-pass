/* Puts the browser-only preview together in preview/site, ready for any place
   that hosts plain files. Needs `npm install` once, then `npm run preview`. */

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const from = (...parts) => path.join(here, '..', ...parts);
const to = (...parts) => path.join(here, 'site', ...parts);

/** Replaces text that must be there exactly once, so a changed page can't quietly break the preview. */
function swap(text, old, next) {
  if (text.split(old).length !== 2) throw new Error(`Expected to find this once: ${old}`);
  return text.replace(old, () => next);
}

rmSync(to(), { recursive: true, force: true });
mkdirSync(to(), { recursive: true });
cpSync(from('public'), to('public'), { recursive: true });
for (const file of ['api.js', 'exchange.js', 'price.js']) cpSync(from('src', file), to('src', file));
for (const file of ['preview.js', 'preview.css']) cpSync(path.join(here, file), to(file));
for (const file of ['sql-wasm.js', 'sql-wasm.wasm']) cpSync(from('node_modules', 'sql.js', 'dist', file), to(file));
cpSync(from('node_modules', 'sql.js', 'LICENSE'), to('sql-wasm-LICENSE.txt'));

let page = readFileSync(from('public', 'index.html'), 'utf8');
page = swap(page, '<title>Coinleaf</title>', `<title>Coinleaf practice exchange</title>
<meta name="claude:search" content="Coinleaf is a working preview of a practice bitcoin exchange. Switch between two sample people, send bitcoin from one to the other, convert it to rupees and back, and cash out to a pretend bank. Orange bitcoin half, peacock-blue rupee half, a cheque to fill in and a printed passbook. All play money." />`);
page = swap(page, 'href="icon.svg"', 'href="public/icon.svg"');
page = swap(page, 'href="fonts/anek-latin.woff2"', 'href="public/fonts/anek-latin.woff2"');
page = swap(page, '<link rel="stylesheet" href="style.css" />', '<link rel="stylesheet" href="public/style.css" />\n<link rel="stylesheet" href="preview.css" />');
page = swap(page, '<script type="module" src="app.js"></script>', '<script defer src="sql-wasm.js"></script>\n<script type="module" src="preview.js"></script>');
writeFileSync(to('index.html'), page);
rmSync(to('public', 'index.html'));

/* Where the preview is hosted, a data-theme on the page can override the device's light or dark setting. */
const css = readFileSync(from('public', 'style.css'), 'utf8');
const [, light, dark] = /:root \{([^}]*)\}\s*@media \(prefers-color-scheme: dark\) \{\s*:root \{([^}]*)\}/.exec(css);
writeFileSync(to('public', 'style.css'), `${css}
:root[data-theme="light"] {${light}}
:root[data-theme="dark"] {${dark}}
`);
console.log('The preview is in preview/site');
