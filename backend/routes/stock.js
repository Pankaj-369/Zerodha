const express = require("express");
const router = express.Router();
const { getQuote } = require("../utils/quoteCache");
const { mapToUsSymbol, getCompanyName } = require("../utils/symbolMapper");

router.get("/live/:symbol", async (req, res) => {
  const symbol = mapToUsSymbol(req.params.symbol);

  try {
    const quote = await getQuote(symbol);
    res.status(200).json({
      // Quote endpoint does not include long instrument names; keep stable fallback.
      name: getCompanyName(symbol),
      price: quote.currentPrice,
      change: quote.change,
      percent: quote.percent,
      isDown: quote.change < 0,
      open: quote.open,
      high: quote.high,
      low: quote.low,
      previousClose: quote.previousClose,
      stale: quote.stale,
    });
  } catch (err) {
    console.error("Finnhub quote error:", err?.message || err);
    res.status(502).json({ error: "Live price unavailable right now" });
  }
});

module.exports = router;
