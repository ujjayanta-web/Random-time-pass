/* The price of one bitcoin, in paise.

   Public price services are asked in turn and the first sensible answer is
   used. If none of them can be reached, the price drifts gently from the last
   one known and is labelled as a practice price, so the site keeps working
   without ever passing off a made-up price as a live one. */

export const PRACTICE = 'practice';

const SERVICES = [
  { name: 'Coinbase', url: 'https://api.coinbase.com/v2/prices/BTC-INR/spot', read: (answer) => answer.data.amount },
  { name: 'CoinGecko', url: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=inr', read: (answer) => answer.bitcoin.inr },
  { name: 'Blockchain.com', url: 'https://blockchain.info/ticker', read: (answer) => answer.INR.last },
];

const START = 424_300_000; // ₹42,43,000, roughly the price on 21 December 2026
const LOWEST = 1_00_000_00; // ₹1 lakh. Anything lower is in the wrong currency or broken.
const HIGHEST = 100_00_00_000_00; // ₹100 crore
const FRESH_MS = 15_000; // ask again after this long
const PATIENCE_MS = 3_000; // give up on a slow service after this long
const REST_MS = 60_000; // after every service has failed, wait this long before trying them again

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(PATIENCE_MS), headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response.json();
}

export const drift = (paise, random = Math.random) => Math.round(paise * (1 + (random() - 0.5) / 1_000));

/** Returns a function that gives the current price, fetching a new one only when needed. */
export function createPriceFeed({ exchange, now = Date.now, services = SERVICES, get = fetchJson }) {
  let asking = null;
  let restingUntil = 0;

  async function live() {
    if (now() < restingUntil) return null;
    for (const { name, url, read } of services) {
      try {
        const paise = Math.round(Number(read(await get(url))) * 100);
        if (paise >= LOWEST && paise <= HIGHEST) return { paise, source: name };
      } catch { /* try the next service */ }
    }
    restingUntil = now() + REST_MS;
    return null;
  }

  async function refresh() {
    const last = exchange.latestPrice();
    return exchange.addPrice((await live()) ?? { paise: last ? drift(last.paise) : START, source: PRACTICE });
  }

  return async function currentPrice() {
    const last = exchange.latestPrice();
    if (last && now() - last.at < FRESH_MS) return last;
    asking ??= refresh().finally(() => { asking = null; }); // everyone who asks meanwhile shares one answer
    return asking;
  };
}
