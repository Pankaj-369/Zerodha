// End of day, 4:00 PM New York (Mon-Fri):
// - DAY orders that didn't fill expire (the order engine does this).
// - DAY positions are closed at the market price.
// - GTC positions become holdings (shares you keep overnight).
// The backend has to be awake at 4 PM for this to run; the keep-alive workflow
// (.github/workflows/keep-alive.yml) keeps it awake on Render's free plan.
const cron = require("node-cron");
const { PositionsModel } = require("./model/PositionsModel");
const { HoldingsModel } = require("./model/HoldingsModel");
const { OrdersModel } = require("./model/OrdersModel");
const { UsersModel } = require("./model/UsersModel");
const { getQuote } = require("./utils/quoteCache");
const { mapToUsSymbol, mapProductToUs, getSymbolLookupCandidates } = require("./utils/symbolMapper");
const { expireDueOrders, claim, close } = require("./services/orderEngine");

const round2 = (n) => Math.round(n * 100) / 100;

async function closeDayPosition(pos, symbol) {
  // Cancel pending exits on this position first, so their shares are free.
  const exits = await OrdersModel.find({ status: "PENDING", sourceModel: "position", sourceId: pos._id }).select("_id").lean();
  for (const { _id } of exits) {
    const order = await claim({ _id });
    if (order) await close(order, "CANCELLED", "Day position closed at market close");
  }

  const price = (await getQuote(symbol)).currentPrice;
  // Delete first: if two runs overlap, only one gets the position (and pays out).
  const removed = await PositionsModel.findOneAndDelete({ _id: pos._id });
  if (!removed) return;
  await UsersModel.updateOne({ _id: pos.userId }, { $inc: { availableMargin: round2(removed.qty * price), usedMargin: -round2(removed.qty * removed.price) } });
  await UsersModel.updateOne({ _id: pos.userId, usedMargin: { $lt: 0 } }, { $set: { usedMargin: 0 } });
  console.log(`Day position closed: ${symbol} x${removed.qty} at ${price}`);
}

async function moveToHoldings(pos, symbol) {
  const removed = await PositionsModel.findOneAndDelete({ _id: pos._id });
  if (!removed) return;
  const reserved = removed.reservedQty || 0;
  const existing = await HoldingsModel.findOne({ userId: removed.userId, symbol: { $in: getSymbolLookupCandidates(symbol) } });

  let holding;
  if (existing) {
    const qty = existing.qty + removed.qty;
    const avg = (existing.avgBuyPrice * existing.qty + removed.price * removed.qty) / qty;
    holding = await HoldingsModel.findOneAndUpdate(
      { _id: existing._id },
      { $set: { symbol, avgBuyPrice: avg }, $inc: { qty: removed.qty, reservedQty: reserved } },
      { new: true }
    );
  } else {
    holding = await HoldingsModel.create({ userId: removed.userId, symbol, qty: removed.qty, avgBuyPrice: removed.price, reservedQty: reserved });
  }

  // Pending sells that were taking shares from the position now take them from the holding.
  await OrdersModel.updateMany(
    { status: "PENDING", sourceModel: "position", sourceId: removed._id },
    { $set: { sourceModel: "holding", sourceId: holding._id } }
  );
  console.log(`Moved to holdings: ${symbol} x${removed.qty}`);
}

async function runSquareOff() {
  console.log("Starting end-of-day square-off...");
  await expireDueOrders();
  const positions = await PositionsModel.find().lean();
  for (const pos of positions) {
    const symbol = mapToUsSymbol(pos.name);
    try {
      if (mapProductToUs(pos.product) === "DAY") await closeDayPosition(pos, symbol);
      else await moveToHoldings(pos, symbol);
    } catch (err) {
      console.error(`Square-off failed for ${symbol} (${pos._id}):`, err.message);
    }
  }
  console.log("End-of-day square-off completed.");
}

// Called once from index.js (not on require, so tests can load this file).
function startSquareOffSchedule() {
  return cron.schedule("0 16 * * 1-5", () => runSquareOff().catch((err) => console.error("Square-off error:", err.message)), {
    timezone: "America/New_York",
  });
}

module.exports = { runSquareOff, startSquareOffSchedule };
