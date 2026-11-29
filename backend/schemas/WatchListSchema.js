const mongoose = require("mongoose");

const WatchListSchema = new mongoose.Schema({
  name: String,
  symbol: String,
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
});

// A stock can be in your watchlist only once. The database enforces this, so two
// requests at the same moment (e.g. a double-clicked guest login) can't add it twice.
WatchListSchema.index({ userId: 1, symbol: 1 }, { unique: true });

module.exports = { WatchListSchema };
