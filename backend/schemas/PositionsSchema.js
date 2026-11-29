const mongoose = require("mongoose");

const PositionsSchema = new mongoose.Schema({
  product: String,
  name: String,
  qty: Number,
  price: Number,
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
  },
  // Shares set aside by a pending exit order, so they can't be sold twice.
  reservedQty: { type: Number, default: 0 },
});

module.exports = { PositionsSchema };
