// Market news from Finnhub (free plan), cached so it barely touches the API limit.
// GET /news            -> latest market headlines (refreshed every 10 minutes)
// GET /news?symbol=AAPL -> one company's news from the last 7 days (every 30 minutes)
const express = require("express");
const router = express.Router();
const { fetchNews } = require("../utils/finnhubClient");
const { mapToUsSymbol } = require("../utils/symbolMapper");

const cache = new Map(); // key -> { items, at }
const inFlight = new Map();
const MARKET_TTL = 10 * 60 * 1000;
const COMPANY_TTL = 30 * 60 * 1000;
const LIMIT = 20;

const ymd = (d) => d.toISOString().slice(0, 10);

function tidy(items) {
  const seen = new Set();
  // Publishers attach their logo to every story that has no photo (e.g. Reuters).
  // An image URL used by 2+ stories is a logo, not a photo, so we drop it.
  const imageUses = new Map();
  for (const n of items) if (n && n.image) imageUses.set(n.image, (imageUses.get(n.image) || 0) + 1);
  const isPhoto = (url) => /^https:\/\//.test(url || "") && imageUses.get(url) === 1;
  return items
    .filter((n) => n && n.headline && n.url && /^https?:\/\//.test(n.url))
    .filter((n) => !seen.has(n.headline) && seen.add(n.headline))
    .sort((a, b) => (b.datetime || 0) - (a.datetime || 0))
    .slice(0, LIMIT)
    .map((n) => ({
      id: n.id,
      headline: n.headline,
      summary: (n.summary || "").slice(0, 280),
      source: n.source,
      url: n.url,
      image: isPhoto(n.image) ? n.image : null,
      datetime: n.datetime ? n.datetime * 1000 : null,
      related: n.related || "",
    }));
}

async function load(key, symbol) {
  const to = new Date();
  const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  const items = tidy(await fetchNews(symbol ? { symbol, from: ymd(from), to: ymd(to) } : {}));
  cache.set(key, { items, at: Date.now() });
  return items;
}

router.get("/", async (req, res) => {
  const symbol = req.query.symbol ? mapToUsSymbol(req.query.symbol) : "";
  if (symbol && !/^[A-Z0-9.\-]{1,12}$/.test(symbol)) return res.status(400).json({ error: "Invalid symbol" });
  const key = symbol || "market";
  const ttl = symbol ? COMPANY_TTL : MARKET_TTL;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return res.json(hit.items);

  if (!inFlight.has(key)) inFlight.set(key, load(key, symbol).finally(() => inFlight.delete(key)));
  try {
    res.json(await inFlight.get(key));
  } catch (err) {
    console.error("News error:", err.message);
    if (hit) return res.json(hit.items); // old news is better than none
    res.status(502).json({ error: "News is unavailable right now" });
  }
});

module.exports = router;
