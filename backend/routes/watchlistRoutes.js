const express = require("express");
const router = express.Router();
const verifyToken = require("../middleware/verifyToken");
const { WatchListModel } = require("../model/WatchListModel");
const { getQuoteOrNull } = require("../utils/quoteCache");
const {
  mapToUsSymbol,
  getSymbolLookupCandidates,
  getCompanyName,
} = require("../utils/symbolMapper");

// Live price in the shape the watchlist UI expects (uses the shared cache).
async function getCachedQuote(symbol) {
  const quote = await getQuoteOrNull(symbol);
  if (!quote) return { price: null, change: null, percent: null, isDown: false };
  return {
    price: quote.currentPrice,
    change: quote.change,
    percent: quote.percent,
    isDown: quote.change < 0,
  };
}

router.get("/", verifyToken, async (req, res) => {
  try {
    const userId = req.user.id;

    // Step 1: Fetch user's saved stocks
    // Older data can hold the same stock under a legacy and a US symbol; show it once.
    const seen = new Set();
    const watchlist = (await WatchListModel.find({ userId })).filter((item) => {
      const s = mapToUsSymbol(item.symbol);
      if (seen.has(s)) return false;
      seen.add(s);
      return true;
    });

    // Step 2: Fetch live price for each stock
    const enrichedWatchlist = await Promise.all(
      watchlist.map(async (item) => {
        const mappedSymbol = mapToUsSymbol(item.symbol);
        const liveData = await getCachedQuote(mappedSymbol);
        return {
          _id: item._id,
          symbol: mappedSymbol,
          name: getCompanyName(mappedSymbol, item.name),
          ...liveData, // price, change, percent, isDown
        };
      })
    );

    res.json(enrichedWatchlist);
  } catch (err) {
    res.status(500).json({
      error: "Failed to fetch watchlist",
      details: err.message,
    });
  }
});

router.post("/add", verifyToken, async (req, res) => {
  const { symbol, name } = req.body;
  const userId = req.user.id;
  const mappedSymbol = mapToUsSymbol(symbol);
  const symbolCandidates = getSymbolLookupCandidates(mappedSymbol);


  if (!mappedSymbol || !name) {
    return res.status(400).json({ success: false, message: "Missing fields" });
  }

  try {
    const exists = await WatchListModel.findOne({
      userId,
      symbol: { $in: symbolCandidates },
    });
    if (exists) {
      return res.json({ success: false, message: "Already in watchlist" });
    }

    const newItem = new WatchListModel({
      userId,
      symbol: mappedSymbol,
      name: getCompanyName(mappedSymbol, name),
    });
    await newItem.save();
    res.json({ success: true, message: "Added to watchlist" });
  } catch (err) {
    if (err.code === 11000) return res.json({ success: false, message: "Already in watchlist" });
    console.error("Error adding to watchlist", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

router.delete("/remove", verifyToken, async (req, res) => {
  const userId = req.user.id;
  const { symbol } = req.body;
  const symbolCandidates = getSymbolLookupCandidates(symbol);

  try {
    // Match both legacy and mapped symbols without requiring DB migration.
    await WatchListModel.deleteMany({
      userId,
      symbol: { $in: symbolCandidates },
    });
    res.json({ success: true, message: "Removed from watchlist" });
  } catch (err) {
    console.error("Watchlist delete error:", err);
    res.status(500).json({ success: false, message: "Failed to remove" });
  }
});


module.exports = router;
