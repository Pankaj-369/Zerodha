const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/verifyToken");
const { HoldingsModel } = require("../model/HoldingsModel");
const { getQuoteOrNull } = require("../utils/quoteCache");
const { mapToUsSymbol, getCompanyName } = require("../utils/symbolMapper");

// GET route for holdings
router.get("/", verifyToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const holdings = await HoldingsModel.find({ userId });

    const enriched = await Promise.all(
      holdings.map(async (h) => {
        const symbol = mapToUsSymbol(h.symbol);
        const quote = await getQuoteOrNull(symbol);
        const avg = Number(h.avgBuyPrice) || 0;
        // No live price: fall back to the buy price so P&L shows 0 instead of a fake loss.
        const price = quote ? quote.currentPrice : avg;
        const netPercent = avg ? ((price - avg) / avg) * 100 : 0; // change since you bought
        const dayPercent = quote ? quote.percent : 0; // change since yesterday's close

        return {
          name: getCompanyName(symbol),
          symbol,
          qty: h.qty,
          reservedQty: h.reservedQty || 0, // held by open sell orders
          avg,
          price,
          net: netPercent.toFixed(2) + "%",
          day: dayPercent.toFixed(2) + "%",
          dayChange: quote ? quote.change : 0,
          stale: !quote || quote.stale,
        };
      })
    );

    res.json(enriched);
  } catch (err) {
    console.error("Error fetching holdings:", err.message);
    res.status(500).json({ error: "Failed to fetch holdings", details: err.message });
  }
});

module.exports = router;
