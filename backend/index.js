require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bodyParser = require("body-parser");
const { startSquareOffSchedule } = require("./squareoff.js");
const { searchSymbols, fetchCandles } = require("./utils/finnhubClient");
const { mapToUsSymbol } = require("./utils/symbolMapper");
const { getQuote } = require("./utils/quoteCache");

const authRoutes = require("./routes/authRoutes");
const fundsRoutes = require("./routes/fundsRoutes");
const ordersRoutes = require("./routes/ordersRoutes");
const holdingsRoutes = require("./routes/holdingsRoutes");
const positionsRoutes = require("./routes/positionsRoutes");
const watchlistRoutes = require("./routes/watchlistRoutes");
const stockRoutes = require("./routes/stock.js");
const streamRoutes = require("./routes/stream.js");
const newsRoutes = require("./routes/news.js");
const { priceFeed } = require("./utils/priceFeed");
const { engine } = require("./services/orderEngine");
const { marketStatus } = require("./utils/market");
const { cleanUpWatchlistDuplicates } = require("./utils/watchlistStore");

const PORT = process.env.PORT || 3002;
const app = express();

const allowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  "https://zerodha-frontend-swjp.onrender.com",
  "https://zerodha-dashboard-ezcd.onrender.com",
  "https://zerodha-nu-nine.vercel.app",
];

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    exposedHeaders: ["X-Data-Source"], // lets the chart know if history is estimated
  })
);

app.use(bodyParser.json());
app.use(express.json());

mongoose
  .connect(process.env.MONGO_URL)
  .then(async () => {
    console.log("Connected to MongoDB");
    await cleanUpWatchlistDuplicates(); // one-time fix for doubled watchlists
    priceFeed.start(); // live prices over Finnhub's WebSocket
    await engine.start(); // fills, cancels and expires orders
    startSquareOffSchedule(); // 4 PM New York: close DAY positions, move GTC to holdings
    console.log("Order engine running");
  })
  .catch((err) => console.error("Startup error (database, price feed or order engine):", err));

app.use("/", authRoutes);
app.use("/funds", fundsRoutes);
app.use("/orders", ordersRoutes);
app.use("/holdings", holdingsRoutes);
app.use("/positions", positionsRoutes);
app.use("/watchlist", watchlistRoutes);
app.use("/api/stock", stockRoutes);
app.use("/stream", streamRoutes);
app.use("/news", newsRoutes);

// Is the US market open, and is the live feed connected?
app.get("/market/status", (req, res) => {
  res.json({ ...marketStatus(), feed: priceFeed.status() });
});

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

const DEFAULT_INDICES = {
  sp500: { value: 0, change: 0 },
  dowJones: { value: 0, change: 0 },
};

function resolveRangeDays(range) {
  const rangeToDays = {
    "1mo": 30,
    "6mo": 182,
    "1y": 365,
  };
  return rangeToDays[range] || 30;
}

function buildFallbackHistory({ currentPrice, previousClose, rangeDays, interval }) {
  const points = [];
  const steps = interval === "1mo" ? Math.max(2, Math.ceil(rangeDays / 30)) : Math.max(2, rangeDays);
  const stepSeconds = Math.max(1, Math.floor((rangeDays * 24 * 60 * 60) / steps));
  const startTs = Math.floor(Date.now() / 1000) - rangeDays * 24 * 60 * 60;

  for (let i = 0; i <= steps; i += 1) {
    const ratio = i / steps;
    const close = previousClose + (currentPrice - previousClose) * ratio;
    const ts = startTs + i * stepSeconds;
    points.push({
      date: new Date(ts * 1000).toISOString().split("T")[0],
      close: Number(close.toFixed(2)),
    });
  }

  return points;
}

app.get("/indices", async (req, res) => {
  try {
    // Finnhub's free plan has no index quotes, so these are the ETFs that track them
    // (SPY for the S&P 500, DIA for the Dow). The UI labels them as such.
    const [sp500, dowJones] = await Promise.all([getQuote("SPY"), getQuote("DIA")]);

    const response = {
      sp500: {
        value: Number.isFinite(sp500?.currentPrice) ? sp500.currentPrice : 0,
        change: Number.isFinite(sp500?.percent) ? sp500.percent : 0,
      },
      dowJones: {
        value: Number.isFinite(dowJones?.currentPrice) ? dowJones.currentPrice : 0,
        change: Number.isFinite(dowJones?.percent) ? dowJones.percent : 0,
      },
    };

    return res.json(response);
  } catch (error) {
    console.error("Finnhub API error:", error?.message || error);
    return res.json({
      ...DEFAULT_INDICES,
      sourceError: "indices_unavailable",
    });
  }
});

app.get("/search/symbols", async (req, res) => {
  const query = req.query.q;
  if (!query) return res.status(400).json({ error: "Missing query" });

  try {
    const result = await searchSymbols(query);
    const filtered = (result?.result || [])
      .filter((item) => {
        const type = String(item?.type || "").toLowerCase();
        return !type || type.includes("stock") || type.includes("equity");
      })
      .slice(0, 10)
      .map((item) => ({
        symbol: item.symbol || item.displaySymbol,
        name: item.description || item.symbol || item.displaySymbol,
      }));

    res.json(filtered);
  } catch (err) {
    console.error("Finnhub search error:", err?.message || err);
    res.status(500).json({ error: "Search failed" });
  }
});

// Candles (daily prices) need a paid Finnhub plan. After one refusal we skip them
// for an hour instead of wasting an API call on every chart view.
let candlesUnavailableUntil = 0;

// Free-plan fallback: a straight line from yesterday's close to today's price.
// Marked with the X-Data-Source header so the chart can say it's an estimate.
async function sendEstimatedHistory(res, symbol, rangeDays, interval) {
  const quote = await getQuote(symbol);
  res.set("X-Data-Source", "estimated");
  return res.json(
    buildFallbackHistory({
      currentPrice: quote.currentPrice || 0,
      previousClose: quote.previousClose || quote.currentPrice || 0,
      rangeDays,
      interval,
    })
  );
}

app.get("/history/:symbol", async (req, res) => {
  const symbol = mapToUsSymbol(req.params.symbol);
  const { range = "1mo", interval = "1d" } = req.query;
  const rangeDays = resolveRangeDays(range);

  try {
    if (Date.now() >= candlesUnavailableUntil) {
      const now = Math.floor(Date.now() / 1000);
      const candles = await fetchCandles({
        symbol,
        resolution: interval === "1mo" ? "M" : "D",
        from: now - rangeDays * 24 * 60 * 60,
        to: now,
      }).catch(() => null);

      if (candles?.s === "ok" && Array.isArray(candles.t) && Array.isArray(candles.c)) {
        res.set("X-Data-Source", "candles");
        return res.json(
          candles.t
            .map((ts, i) => (candles.c[i] == null ? null : { date: new Date(ts * 1000).toISOString().split("T")[0], close: candles.c[i] }))
            .filter(Boolean)
        );
      }
      candlesUnavailableUntil = Date.now() + 60 * 60 * 1000;
    }
    return await sendEstimatedHistory(res, symbol, rangeDays, interval);
  } catch (err) {
    console.error("Failed to fetch stock history:", err?.message || err);
    return res.status(502).json({ error: "Price history unavailable right now" });
  }
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
