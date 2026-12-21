/* All the money arithmetic. The server and the pages both use this file, so the
   amount on the screen is always the amount the server will move.

   Money is held in whole numbers of the smallest unit, never in decimals:
   satoshis for bitcoin (100,000,000 to a bitcoin) and paise for rupees. */

export const FEE_BPS = 50; // the site's fee on a conversion, in hundredths of a percent: 50 is 0.5%

export const MIN_CONVERT_PAISE = 100_00; // ₹100
export const MIN_CASHOUT_PAISE = 100_00; // ₹100
export const MIN_SEND_SATS = 1_000; // 0.00001 BTC
const MAX_AMOUNT = 1_000_000_000_000_000; // far above anything real, and still exact in JavaScript

const SATS_PER_BTC = 100_000_000n;
const WHOLE = 10_000n; // 100% in hundredths of a percent
const FEE = BigInt(FEE_BPS);

const divideUp = (a, b) => (a + b - 1n) / b;

/**
 * Works out one conversion.
 *
 * side    'sell' turns bitcoin into rupees, 'buy' turns rupees into bitcoin
 * unit    which amount was typed in: 'BTC' (amount is satoshis) or 'INR' (amount is paise)
 * price   paise for one whole bitcoin
 *
 * Returns whole satoshis and paise. `paise` is what reaches or leaves the rupee
 * balance, with the fee already taken care of. Fractions round against the
 * customer by less than one paisa or satoshi, so converting back and forth can
 * never create money.
 */
export function quote({ side, unit, amount, price }) {
  const n = BigInt(amount);
  const p = BigInt(price);
  let sats, paise, fee;

  if (side === 'sell' && unit === 'BTC') {
    sats = n;
    const gross = (sats * p) / SATS_PER_BTC;
    fee = divideUp(gross * FEE, WHOLE);
    paise = gross - fee;
  } else if (side === 'sell') {
    paise = n;
    const gross = divideUp(paise * WHOLE, WHOLE - FEE);
    fee = gross - paise;
    sats = divideUp(gross * SATS_PER_BTC, p);
  } else if (unit === 'INR') {
    paise = n;
    fee = divideUp(paise * FEE, WHOLE);
    sats = ((paise - fee) * SATS_PER_BTC) / p;
  } else {
    sats = n;
    const cost = divideUp(sats * p, SATS_PER_BTC);
    paise = divideUp(cost * WHOLE, WHOLE - FEE);
    fee = paise - cost;
  }
  return { sats: Number(sats), paise: Number(paise), fee: Number(fee) };
}

/** What some bitcoin is worth, before any fee. */
export function worth(sats, price) {
  return Number((BigInt(sats) * BigInt(price)) / SATS_PER_BTC);
}

/* ---------------- reading what people type ---------------- */

/** '0.01' or '42,218.5' to whole units. Returns null when it isn't a usable amount. */
function parse(text, places) {
  const clean = String(text).replace(/[\s,₹]/g, '');
  const parts = /^(\d*)(?:\.(\d*))?$/.exec(clean);
  if (!parts || !/\d/.test(clean)) return null;
  const decimals = (parts[2] || '').replace(/0+$/, '');
  if (decimals.length > places || parts[1].length > 12) return null;
  const units = Number((parts[1] || '0') + decimals.padEnd(places, '0'));
  return units <= MAX_AMOUNT ? units : null;
}
export const parseBtc = (text) => parse(text, 8);
export const parseRupees = (text) => parse(text, 2);

/* ---------------- writing amounts ---------------- */

/** 1000000 to '0.01', or '0.01000000' when columns need to line up. */
export function btc(sats, { full = false } = {}) {
  const digits = String(Math.abs(sats)).padStart(9, '0');
  const text = digits.slice(0, -8) + '.' + digits.slice(-8);
  return full ? text : text.replace(/\.?0+$/, '');
}

/** 4221816 to '42,218.16', and 424300000 to '42,43,000.00' (lakhs and crores). */
export function rupees(paise, { whole = false } = {}) {
  const digits = String(Math.abs(paise)).padStart(3, '0');
  const main = digits.slice(0, -2);
  const last3 = main.slice(-3);
  const rest = main.slice(0, -3).replace(/\B(?=(\d\d)+$)/g, ',');
  return (rest ? rest + ',' : '') + last3 + (whole ? '' : '.' + digits.slice(-2));
}

const ONES = ('zero one two three four five six seven eight nine ten eleven twelve thirteen ' +
  'fourteen fifteen sixteen seventeen eighteen nineteen').split(' ');
const TENS = '- - twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const SCALES = [[10_000_000, 'crore'], [100_000, 'lakh'], [1_000, 'thousand'], [100, 'hundred']];

function words(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  const [size, name] = SCALES.find(([s]) => n >= s);
  const rest = n % size;
  return words(Math.floor(n / size)) + ' ' + name + (rest ? ' ' + words(rest) : '');
}

/** The amount in words, as on a cheque. A slipped decimal point is easy to miss in figures, not in words. */
export function rupeesInWords(paise) {
  const main = Math.floor(paise / 100);
  const small = paise % 100;
  const parts = [];
  if (main || !small) parts.push(words(main) + (main === 1 ? ' rupee' : ' rupees'));
  if (small) parts.push(words(small) + (small === 1 ? ' paisa' : ' paise'));
  return parts.join(' and ') + ' only';
}
