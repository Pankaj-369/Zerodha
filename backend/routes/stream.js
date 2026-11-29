// Live prices to the browser with Server-Sent Events (one long HTTP response
// that the server keeps writing to). Simpler than WebSockets for one-way data,
// works through Render's proxy, and reconnects automatically in the browser.
//
// GET /stream/prices?symbols=AAPL,MSFT
// Prices are public market data, so no login is needed. Max 50 symbols.
const express = require("express");
const router = express.Router();
const { priceFeed } = require("../utils/priceFeed");
const { getQuoteOrNull, peekQuote } = require("../utils/quoteCache");
const { mapToUsSymbol } = require("../utils/symbolMapper");
const { marketStatus } = require("../utils/market");

const MAX_SYMBOLS = 50;
const FLUSH_MS = 1000; // send at most one batch per second per browser
const REFRESH_MS = 30000; // without live trades, resend cached prices every 30s
const HEARTBEAT_MS = 20000; // keeps proxies from closing an idle connection
let nextId = 1;

const view = (q) => q && {
  price: q.currentPrice,
  change: q.change,
  percent: q.percent,
  previousClose: q.previousClose,
  live: !!q.live,
  at: q.asOf,
};

router.get("/prices", async (req, res) => {
  const symbols = [...new Set(String(req.query.symbols || "").split(",").map((s) => mapToUsSymbol(s)).filter((s) => /^[A-Z0-9.\-]{1,12}$/.test(s)))].slice(0, MAX_SYMBOLS);
  if (!symbols.length) return res.status(400).json({ error: "Pass ?symbols=AAPL,MSFT" });

  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();

  const owner = `sse:${nextId++}`;
  const send = (event, data) => !closed && res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  const wanted = new Set(symbols);
  const dirty = new Set();
  const onTick = (symbol) => wanted.has(symbol) && dirty.add(symbol);
  let closed = false;
  let flush, refresh, heartbeat;

  // Clean up as soon as the browser goes away (even mid-snapshot).
  req.on("close", () => {
    closed = true;
    clearInterval(flush);
    clearInterval(refresh);
    clearInterval(heartbeat);
    priceFeed.off("tick", onTick);
    priceFeed.release(owner);
  });

  // 1. Snapshot right away (from cache; fetched if missing).
  const snapshot = {};
  await Promise.all(symbols.map(async (s) => { snapshot[s] = view(await getQuoteOrNull(s)); }));
  if (closed) return;
  send("prices", { prices: snapshot, market: marketStatus(), feed: priceFeed.status() });

  // 2. Live ticks, batched once a second.
  priceFeed.want(owner, symbols);
  priceFeed.on("tick", onTick);

  flush = setInterval(() => {
    if (!dirty.size) return;
    const prices = {};
    for (const s of dirty) prices[s] = view(peekQuote(s));
    dirty.clear();
    send("prices", { prices });
  }, FLUSH_MS);

  // 3. Fallback when nothing is streaming (market closed, feed down): cached prices.
  refresh = setInterval(async () => {
    const prices = {};
    await Promise.all(symbols.filter((s) => !priceFeed.isLive(s)).map(async (s) => { prices[s] = view(await getQuoteOrNull(s)); }));
    if (!closed) send("prices", { prices, market: marketStatus(), feed: priceFeed.status() });
  }, REFRESH_MS);

  heartbeat = setInterval(() => !closed && res.write(": keep-alive\n\n"), HEARTBEAT_MS);
});

module.exports = router;
