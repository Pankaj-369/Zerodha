// One shared price cache for the whole backend.
//
// Finnhub's free plan allows about 60 calls a minute. Before this, holdings,
// watchlist and live-quote routes each had their own cache (and positions had
// none), so the same symbol was fetched several times per page load.
//
// - Fresh for 60 seconds: repeat requests are answered from memory.
// - In-flight sharing: if 5 requests ask for AAPL at the same moment, Finnhub
//   is called once and all 5 wait for that one answer.
// - Stale fallback: if Finnhub fails or rate-limits us, the last good price
//   (up to 30 minutes old) is returned instead of an error or $0.
const { fetchQuote, mapFinnhubQuote } = require("./finnhubClient");

const FRESH_MS = 60 * 1000;
const STALE_MS = 30 * 60 * 1000;

const cache = new Map(); // symbol -> { quote, at }
const inFlight = new Map(); // symbol -> Promise

function isUsable(quote) {
  return quote && Number.isFinite(quote.currentPrice) && quote.currentPrice > 0;
}

async function fetchAndStore(symbol) {
  const quote = mapFinnhubQuote(await fetchQuote(symbol));
  // Finnhub answers unknown symbols with zeros; don't cache those as real prices.
  if (!isUsable(quote)) throw new Error(`No price for ${symbol}`);
  cache.set(symbol, { quote, at: Date.now() });
  return quote;
}

// Returns { currentPrice, open, high, low, previousClose, change, percent, stale, asOf }.
// Throws only if Finnhub fails and there is no recent cached price.
async function getQuote(symbol) {
  const key = String(symbol || "").toUpperCase();
  const hit = cache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;

  if (age < FRESH_MS) return { ...hit.quote, stale: false, asOf: hit.at };

  if (!inFlight.has(key)) {
    inFlight.set(key, fetchAndStore(key).finally(() => inFlight.delete(key)));
  }

  try {
    const quote = await inFlight.get(key);
    return { ...quote, stale: false, asOf: cache.get(key).at };
  } catch (err) {
    if (hit && age < STALE_MS) return { ...hit.quote, stale: true, asOf: hit.at };
    throw err;
  }
}

// Same as getQuote, but never throws: returns null when no price is available.
async function getQuoteOrNull(symbol) {
  try {
    return await getQuote(symbol);
  } catch (err) {
    console.error(`Price unavailable for ${symbol}:`, err.message);
    return null;
  }
}

module.exports = { getQuote, getQuoteOrNull };
