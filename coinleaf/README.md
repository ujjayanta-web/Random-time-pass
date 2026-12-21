# Coinleaf: a practice bitcoin exchange

People open an account, send bitcoin to each other by username or QR code, convert it to rupees (or back), and cash
out. The site works from end to end, but **all the money on it is play money**. No real coins or bank accounts are
connected, and nobody should ever send real bitcoin to anyone on it.

**Demo:** https://ujjayanta-web.github.io/Random-time-pass/coinleaf-demo/ (see [The demo](#the-demo))

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer. There is nothing else to install.

```
cd coinleaf
npm start
```

Open http://localhost:3000. To try both sides of a payment, open a second account in a private window.

Everything people do is kept in `coinleaf/data/`. Stop the site and delete that folder to start afresh. After changing
any file, stop the site and start it again. `npm test` runs the automatic checks.

## Put it online

GitHub Pages can show the demo but can't run the full site, because Pages only hands out files and this site needs a
server that remembers balances. Use a host that runs Node and keeps a disk between restarts, and set:

| Setting | Value |
|---|---|
| Folder | `coinleaf` |
| Start command | `npm start` |
| `DATA_DIR` | a folder on the host's permanent disk; without it, many hosts wipe all accounts at every update |
| `TRUST_PROXY` | `1`, so logins are marked secure and visitors are told apart |

Run one copy only, over https, and back up the `DATA_DIR` folder.

## The demo

The demo is this same site running inside one browser tab, with two sample people to switch between. There is no sign-up
and no server: nothing people do in it is kept or sent anywhere, and it starts again when the page is reloaded. The
homepage doesn't link to it, and it asks search engines not to list it.

It is built into the `coinleaf-demo` folder, next to this one. After changing the site, build it again:

```
npm install      # only needed the first time
npm run demo
```

To put a new version online, commit the `coinleaf-demo` folder to `main`. To take the demo offline, delete the folder
from `main`.

## What is real and what is pretend

This is about the full site. In the demo, everything is pretend.

| Real | Pretend |
|---|---|
| Accounts, passwords and logins | The bitcoin: people add up to 0.05 at a time, five times a day |
| Payments between people on the site | The bank: every cash-out is marked "paid" after a few seconds |
| The bitcoin price, when Coinbase, CoinGecko or Blockchain.com can be reached | The price when none of them can; it is then labelled "practice price" |
| The sums, the 0.5% fee and the passbook | |

There is no "forgot my password" yet, and no admin page.

## What real money would take

This is a summary to start from, not legal advice. In India, before handling anyone's real bitcoin or rupees:

1. **Register with FIU-IND.** Businesses that exchange crypto for money, or transfer it for others, have to register and
   follow the money-laundering rules, which include checking who each customer is
   ([government notice](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2173758&reg=48&lang=2)).
2. **Handle the tax.** Gains are taxed at 30% ([rules](https://incometaxindia.gov.in/w/taxation-of-virtual-digital-asset-vda-)),
   and 1% is deducted when crypto is sold
   ([rules](https://www.incometaxindia.gov.in/w/tds-on-payment-for-the-transfer-of-virtual-digital-assets-vdas-)).
3. **Work with licensed partners** to hold the coins and to pay rupees into banks.
4. **Have the site's security tested by professionals**, and add two-step login and password recovery.

In the code, real providers would take the place of `house:practice` (where coins come from) and `house:bank` (where
cash-outs go) in `src/exchange.js`.

## Where things are

```
server.js            starts the site
src/exchange.js      balances, the ledger and every way money can move
src/price.js         the bitcoin price
src/login.js         passwords and logins
src/api.js           what the pages can ask the server for, and how often
src/web.js           hands out the pages and guards the door
public/              the pages: index.html, style.css, app.js
public/money.js      amounts, the fee and the smallest amounts, shared by the pages and the server
public/engraving.js  the engraved background
test/                automatic checks
demo/                builds the demo; share.jpg is the picture shown when its link is shared
```

## Credits

Fonts: Anek Latin and Sometype Mono (SIL Open Font License, see `public/fonts/LICENSE.txt`). QR codes: uqr (MIT, see
`public/qr.js`). The demo uses sql.js (MIT).
