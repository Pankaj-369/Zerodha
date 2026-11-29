const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const verifyToken = require("../middleware/verifyToken");
const { UsersModel } = require("../model/UsersModel");
const { OrdersModel } = require("../model/OrdersModel");

const MAX_AMOUNT = 10000000;
const validAmount = (n) => Number.isFinite(n) && n > 0 && n <= MAX_AMOUNT;
const round2 = (n) => Math.round(n * 100) / 100;

// GET current funds
router.get("/", verifyToken, async (req, res) => {
  try {
    const user = await UsersModel.findById(req.user.id).lean();
    if (!user) return res.status(404).json({ error: "User not found" });

    // Cash set aside by open BUY orders (part of usedMargin).
    const [reserved] = await OrdersModel.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(req.user.id), status: "PENDING", mode: "BUY" } },
      { $group: { _id: null, total: { $sum: "$reservedCash" } } },
    ]);

    res.json({
      availableMargin: round2(user.availableMargin),
      usedMargin: round2(user.usedMargin),
      reservedForOrders: round2(reserved?.total || 0),
      funds: user.funds,
      openingBalance: user.openingBalance,
    });
  } catch (err) {
    res.status(500).json({ error: "Server error", message: err.message });
  }
});

// POST: Add Funds (one atomic update)
router.post("/add", verifyToken, async (req, res) => {
  const amount = round2(Number(req.body.amount));
  if (!validAmount(amount)) return res.status(400).json({ success: false, message: "Enter an amount between $0.01 and $10,000,000." });

  try {
    const user = await UsersModel.findOneAndUpdate(
      { _id: req.user.id },
      { $inc: { funds: amount, availableMargin: amount, openingBalance: amount } },
      { new: true }
    );
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    res.json({ success: true, message: "Funds added successfully.", availableMargin: user.availableMargin, openingBalance: user.openingBalance });
  } catch (err) {
    console.error("Add funds error:", err);
    res.status(500).json({ success: false, message: "Error adding funds." });
  }
});

// POST: Withdraw Funds. Only free cash can be withdrawn, not cash held by open orders.
router.post("/withdraw", verifyToken, async (req, res) => {
  const amount = round2(Number(req.body.amount));
  if (!validAmount(amount)) return res.status(400).json({ success: false, message: "Enter a valid amount." });

  try {
    const user = await UsersModel.findOneAndUpdate(
      { _id: req.user.id, availableMargin: { $gte: amount } },
      { $inc: { funds: -amount, availableMargin: -amount } },
      { new: true }
    );
    if (!user) return res.status(400).json({ success: false, message: "You can only withdraw cash that isn't invested or held by open orders." });
    res.json({ success: true, message: "Funds withdrawn successfully.", availableMargin: user.availableMargin });
  } catch (err) {
    console.error("Withdraw funds error:", err);
    res.status(500).json({ success: false, message: "Error withdrawing funds." });
  }
});

module.exports = router;
