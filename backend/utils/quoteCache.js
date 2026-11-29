// One shared price cache for the whole backend.
//
// Two sources, combined:
// 1. REST quotes from Finnhub (60 calls/min on the free plan): open, high, low,
//    previous close and a price. Cached here.
// 2. Live trades from the WebSocket feed (priceFeed.js): just the latest price,
//    many times a second while the market is open.
//
// getQuote() returns the REST quote with the live price laid on top whenever a
// newer trade exists. That's why caching still matters with live prices: the
// stream never sends previous close / open / high / low (needed for "+1.4%
// today"), and it sends nothing at all when the market is closed.
//
// - REST quotes stay fresh for 60s, or 10 minutes while a symbol is streaming
//   live (we only need its slow-changing fields then).
// - In-flight sharing: simultaneous requests for one symbol make ONE call.
// - Stale fallback: if Finnhub fails, the last good quote (up to 30 min) is used.
const { fetchQuote, mapFinnhubQuote } = require("./finnhubClient");
const { priceFeed } = require("./priceFeed");

const FRESH_MS = 60 * 1000;
const FRESH_WHILE_LIVE_MS = 10 * 60 * 1000;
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

// Lays the newest live trade over a REST quote and recomputes today's change.
function withLivePrice(symbol, quote, asOf, stale) {
  const tick = priceFeed.get(symbol);
  if (!tick || tick.at <= asOf) return { ...quote, stale, asOf, live: false };
  const price = tick.price;
  const change = quote.previousClose ? price - quote.previousClose : quote.change;
  return {
    ...quote,
    currentPrice: price,
    change,
    percent: quote.previousClose ? (change / quote.previousClose) * 100 : quote.percent,
    high: Math.max(quote.high || 0, price),
    low: quote.low ? Math.min(quote.low, price) : price,
    stale: false,
    asOf: tick.at,
    live: true,
  };
}

// Returns { currentPrice, open, high, low, previousClose, change, percent, stale, live, asOf }.
// Throws only if Finnhub fails and there is no recent cached quote.
async function getQuote(symbol) {
  const key = String(symbol || "").toUpperCase();
  const hit = cache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  const freshFor = priceFeed.isLive(key) ? FRESH_WHILE_LIVE_MS : FRESH_MS;

  if (age < freshFor) return withLivePrice(key, hit.quote, hit.at, false);

  if (!inFlight.has(key)) {
    inFlight.set(key, fetchAndStore(key).finally(() => inFlight.delete(key)));
  }

  try {
    const quote = await inFlight.get(key);
    return withLivePrice(key, quote, cache.get(key).at, false);
  } catch (err) {
    if (hit && age < STALE_MS) return withLivePrice(key, hit.quote, hit.at, true);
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

// Instant, no network: what we know right now (cached quote + latest trade), or null.
function peekQuote(symbol) {
  const key = String(symbol || "").toUpperCase();
  const hit = cache.get(key);
  if (!hit) return null;
  return withLivePrice(key, hit.quote, hit.at, Date.now() - hit.at > STALE_MS);
}

module.exports = { getQuote, getQuoteOrNull, peekQuote };
