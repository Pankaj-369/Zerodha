const mongoose = require("mongoose");

const HoldingsSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  symbol: String, // e.g. AAPL (or legacy value mapped at runtime)
  qty: Number, // e.g. 5
  avgBuyPrice: Number, // e.g. 3850
  // Shares set aside by pending sell orders, so they can't be sold twice.
  reservedQty: { type: Number, default: 0 },
});

module.exports = { HoldingsSchema };
