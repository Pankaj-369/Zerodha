const { Schema } = require("mongoose");

// One order, from placement to its final state.
//
// Lifecycle:  PENDING --(price condition met, market open)--> EXECUTED
//                     --(you cancel)------------------------> CANCELLED
//                     --(DAY order, market closed)-----------> EXPIRED
//                     --(can't be filled, e.g. no funds)----> REJECTED
// PROCESSING is a short-lived state while one worker fills/cancels the order;
// claiming it atomically is what stops an order from being filled twice.
const OrdersSchema = new Schema({
  name: String, // symbol, kept for older orders and the UI
  symbol: String,
  qty: Number,
  price: Number, // fill price once executed; limit/trigger price while pending
  mode: String, // "BUY" or "SELL"
  timestamp: Date, // when the order was placed
  userId: { type: Schema.Types.ObjectId, ref: "User" },
  type: { type: String, enum: ["MARKET", "LIMIT", "STOP"], default: "MARKET" },
  status: {
    type: String,
    enum: ["PENDING", "PROCESSING", "EXECUTED", "CANCELLED", "EXPIRED", "REJECTED"],
    default: "EXECUTED",
  },
  product: { type: String, enum: ["DAY", "GTC"], default: "GTC" },
  limitPrice: Number,
  triggerPrice: Number,
  // What this order is holding back until it fills or is cancelled.
  reservedCash: { type: Number, default: 0 }, // BUY: cash set aside
  reservedQty: { type: Number, default: 0 }, // SELL: shares set aside
  // SELL orders: which holding or position the shares come from.
  sourceModel: { type: String, enum: ["holding", "position"] },
  sourceId: { type: Schema.Types.ObjectId },
  positionId: { type: Schema.Types.ObjectId }, // older orders
  fillPrice: Number,
  executedAt: Date,
  closedAt: Date, // when it was cancelled / expired / rejected
  expiresAt: Date, // DAY orders: next market close
  reason: String, // why it was rejected or expired
});

OrdersSchema.index({ userId: 1, timestamp: -1 });
OrdersSchema.index({ status: 1, symbol: 1 });

module.exports = { OrdersSchema };
