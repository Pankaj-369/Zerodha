const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const verifyToken = require("../middleware/verifyToken");
const { OrdersModel } = require("../model/OrdersModel");
const { mapToUsSymbol, getCompanyName } = require("../utils/symbolMapper");
const { placeOrder, cancelOrder, OrderError } = require("../services/orderEngine");

// All your orders, newest first.
router.get("/", verifyToken, async (req, res) => {
  try {
    const orders = await OrdersModel.find({ userId: req.user.id }).sort({ timestamp: -1 }).lean();
    res.json(
      orders.map((order) => {
        const symbol = mapToUsSymbol(order.symbol || order.name);
        return { ...order, name: symbol, symbol, displayName: getCompanyName(symbol, symbol) };
      })
    );
  } catch (err) {
    console.error("Error fetching orders:", err);
    res.status(500).json({ success: false, message: "Error fetching orders" });
  }
});

// Place an order. For MARKET orders any `price` sent is ignored: the server uses
// the live price. For LIMIT/STOP, `price` is the limit/trigger price.
router.post("/new", verifyToken, async (req, res) => {
  const { name, symbol, qty, price, mode, orderType = "MARKET", product = "GTC", positionId, isPositionSell } = req.body;
  try {
    const order = await placeOrder({
      userId: req.user.id,
      symbol: symbol || name,
      side: mode === "SQUAREOFF" ? "SELL" : mode,
      type: orderType,
      qty,
      price,
      product,
      positionId: isPositionSell && mongoose.isValidObjectId(positionId) ? positionId : undefined,
    });
    // Only build the message for the order's actual status (a pending order has no fill price yet).
    let message = "Order placed";
    if (order.status === "EXECUTED") message = `${order.mode === "BUY" ? "Bought" : "Sold"} ${order.qty} ${order.symbol} at $${Number(order.fillPrice).toFixed(2)}`;
    else if (order.status === "PENDING") message = order.type === "MARKET"
      ? `Market ${order.mode.toLowerCase()} order for ${order.symbol} placed. It will fill when the market opens.`
      : `${order.type} ${order.mode.toLowerCase()} order placed for ${order.symbol}. It will fill when the price condition is met.`;
    else if (order.status === "REJECTED") message = order.reason;
    res.status(200).json({ success: order.status !== "REJECTED", message, order });
  } catch (err) {
    if (err instanceof OrderError) return res.status(400).json({ success: false, message: err.message });
    console.error("Order processing error:", err);
    res.status(500).json({ success: false, message: "Couldn't place the order. Please try again." });
  }
});

// Cancel a pending order; its reserved cash or shares are released.
router.post("/:id/cancel", verifyToken, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: "Order not found." });
  try {
    const order = await cancelOrder(req.params.id, req.user.id);
    res.json({ success: true, message: `Cancelled your ${order.symbol} order`, order });
  } catch (err) {
    if (err instanceof OrderError) return res.status(400).json({ success: false, message: err.message });
    console.error("Cancel error:", err);
    res.status(500).json({ success: false, message: "Couldn't cancel the order. Please try again." });
  }
});

module.exports = router;
