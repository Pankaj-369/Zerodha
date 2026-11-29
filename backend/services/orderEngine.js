// The order engine: places, fills, cancels and expires orders.
//
// Rules that keep money correct:
// 1. The server decides the price. A MARKET order fills at the live price, never
//    at a price sent by the browser.
// 2. Placing an order RESERVES what it needs in one atomic database update:
//    cash for a BUY, shares for a SELL. Two orders sent at the same moment can't
//    both spend the same money or sell the same shares.
// 3. Filling, cancelling or expiring an order first CLAIMS it (PENDING ->
//    PROCESSING, atomically). Only one worker can win that claim, so an order is
//    never filled twice, or filled and cancelled at once.
//
// Order types:
//   MARKET  fills right away while the market is open. Placed while it's closed,
//           it waits and fills when the market opens (an "after-market order").
//   LIMIT   BUY fills when price <= limit; SELL fills when price >= limit.
//   STOP    BUY fills when price >= trigger; SELL (stop-loss) when price <= trigger.
// Validity:
//   DAY     expires at the next market close if not filled.
//   GTC     stays open until filled or cancelled.
const { OrdersModel } = require("../model/OrdersModel");
const { UsersModel } = require("../model/UsersModel");
const { HoldingsModel } = require("../model/HoldingsModel");
const { PositionsModel } = require("../model/PositionsModel");
const { getQuoteOrNull } = require("../utils/quoteCache");
const { priceFeed } = require("../utils/priceFeed");
const { isMarketOpen, nextMarketClose } = require("../utils/market");
const { mapToUsSymbol, getSymbolLookupCandidates, mapProductToUs } = require("../utils/symbolMapper");

// An error with a message that is safe to show the user.
class OrderError extends Error {}

// Swappable for tests.
const cfg = {
  getPrice: async (symbol) => (await getQuoteOrNull(symbol))?.currentPrice || null,
  isMarketOpen: () => isMarketOpen(),
  now: () => new Date(),
};
function configure(overrides) {
  Object.assign(cfg, overrides);
}

// Prices can jump between placing and filling (stop orders, orders placed while
// the market is closed), so those reserve 5% extra. The unused part is returned on fill.
const PRICE_BUFFER = 0.05;
const MAX_QTY = 100000;
const round2 = (n) => Math.round(n * 100) / 100;
const usd = (n) => `$${round2(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const SOURCE_MODELS = { holding: HoldingsModel, position: PositionsModel };
const freeQty = { $subtract: ["$qty", { $ifNull: ["$reservedQty", 0] }] };

// ---------- Cash and shares (each change is one atomic update) ----------

// Moves `amount` from available to used, only if enough is available.
async function reserveCash(userId, amount) {
  const res = await UsersModel.updateOne(
    { _id: userId, availableMargin: { $gte: amount } },
    { $inc: { availableMargin: -amount, usedMargin: amount } }
  );
  return res.modifiedCount === 1;
}

// usedMargin = cash reserved by open BUY orders + cost of shares you own.
async function adjustCash(userId, availableDelta, usedDelta) {
  await UsersModel.updateOne({ _id: userId }, { $inc: { availableMargin: round2(availableDelta), usedMargin: round2(usedDelta) } });
  await UsersModel.updateOne({ _id: userId, usedMargin: { $lt: 0 } }, { $set: { usedMargin: 0 } }); // older accounts
}

// Sets aside `qty` shares that aren't already held by another order.
// Sells from a specific position if given, otherwise from holdings, then positions.
async function reserveShares(userId, symbol, qty, positionId) {
  const free = { $expr: { $gte: [freeQty, qty] } };
  const inc = { $inc: { reservedQty: qty } };
  if (positionId) {
    const doc = await PositionsModel.findOneAndUpdate({ _id: positionId, userId, ...free }, inc, { new: true });
    return doc && { sourceModel: "position", doc };
  }
  const names = getSymbolLookupCandidates(symbol);
  const holding = await HoldingsModel.findOneAndUpdate({ userId, symbol: { $in: names }, ...free }, inc, { new: true });
  if (holding) return { sourceModel: "holding", doc: holding };
  const position = await PositionsModel.findOneAndUpdate({ userId, name: { $in: names }, ...free }, inc, { new: true });
  return position && { sourceModel: "position", doc: position };
}

// Gives back whatever an order was holding.
async function releaseReservation(order) {
  if (order.mode === "BUY" && order.reservedCash > 0) {
    await adjustCash(order.userId, order.reservedCash, -order.reservedCash);
  }
  if (order.mode === "SELL" && order.reservedQty > 0 && order.sourceModel) {
    await SOURCE_MODELS[order.sourceModel].updateOne(
      { _id: order.sourceId, reservedQty: { $gte: order.reservedQty } },
      { $inc: { reservedQty: -order.reservedQty } }
    );
  }
}

// ---------- Placing ----------

function shouldFill(order, price) {
  if (!(price > 0)) return false;
  if (order.type === "MARKET") return true;
  if (order.type === "LIMIT") return order.mode === "BUY" ? price <= order.limitPrice : price >= order.limitPrice;
  if (order.type === "STOP") return order.mode === "BUY" ? price >= order.triggerPrice : price <= order.triggerPrice;
  return false;
}

async function placeOrder({ userId, symbol, side, type = "MARKET", qty, price, product = "GTC", positionId }) {
  const sym = mapToUsSymbol(symbol);
  const mode = String(side || "").toUpperCase();
  const orderType = String(type || "MARKET").toUpperCase();
  const validity = mapProductToUs(product);
  const quantity = Number(qty);
  const levelPrice = Number(price);

  if (!sym) throw new OrderError("Choose a stock.");
  if (!["BUY", "SELL"].includes(mode)) throw new OrderError("Side must be BUY or SELL.");
  if (!["MARKET", "LIMIT", "STOP"].includes(orderType)) throw new OrderError("Order type must be MARKET, LIMIT or STOP.");
  if (!["DAY", "GTC"].includes(validity)) throw new OrderError("Validity must be DAY or GTC.");
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) throw new OrderError(`Quantity must be a whole number from 1 to ${MAX_QTY}.`);
  if (orderType !== "MARKET" && !(levelPrice > 0)) throw new OrderError(`Enter a valid ${orderType === "LIMIT" ? "limit" : "trigger"} price.`);

  const marketPrice = await cfg.getPrice(sym);
  if (!(marketPrice > 0)) throw new OrderError(`No live price for ${sym} right now. Please try again in a minute.`);

  const now = cfg.now();
  const open = cfg.isMarketOpen(now);
  const doc = {
    name: sym,
    symbol: sym,
    qty: quantity,
    mode,
    type: orderType,
    product: validity,
    userId,
    timestamp: now,
    status: "PENDING",
    price: orderType === "MARKET" ? marketPrice : levelPrice,
    expiresAt: validity === "DAY" ? nextMarketClose(now) : undefined,
  };
  if (orderType === "LIMIT") doc.limitPrice = levelPrice;
  if (orderType === "STOP") doc.triggerPrice = levelPrice;

  if (mode === "BUY") {
    const unit =
      orderType === "LIMIT" ? levelPrice
      : orderType === "STOP" ? levelPrice * (1 + PRICE_BUFFER)
      : open ? marketPrice
      : marketPrice * (1 + PRICE_BUFFER);
    doc.reservedCash = round2(quantity * unit);
    if (!(await reserveCash(userId, doc.reservedCash))) {
      throw new OrderError(`Not enough funds. This order needs ${usd(doc.reservedCash)}.`);
    }
  } else {
    const reserved = await reserveShares(userId, sym, quantity, positionId);
    if (!reserved) throw new OrderError(`You don't have ${quantity} free ${sym} share${quantity === 1 ? "" : "s"} to sell. Some may already be in another open order.`);
    doc.reservedQty = quantity;
    doc.sourceModel = reserved.sourceModel;
    doc.sourceId = reserved.doc._id;
  }

  let order;
  try {
    order = await OrdersModel.create(doc);
  } catch (err) {
    await releaseReservation(doc); // don't leave money or shares stuck
    throw err;
  }

  engine.track(order);
  // If the condition is already met (e.g. a market order while open), fill now.
  const filled = await tryFill(order._id, marketPrice);
  return filled || (await OrdersModel.findById(order._id).lean());
}

// ---------- Filling, cancelling, expiring ----------

// Claims a PENDING order. Returns the order, or null if someone else got it first.
function claim(filter) {
  return OrdersModel.findOneAndUpdate({ ...filter, status: "PENDING" }, { $set: { status: "PROCESSING" } }, { new: true }).lean();
}

async function finish(order, update) {
  const done = await OrdersModel.findOneAndUpdate({ _id: order._id, status: "PROCESSING" }, { $set: update }, { new: true }).lean();
  engine.untrack(order);
  return done;
}

async function close(order, status, reason) {
  await releaseReservation(order);
  return finish(order, { status, reason, closedAt: cfg.now(), reservedCash: 0, reservedQty: 0 });
}

async function execute(order, price) {
  const now = cfg.now();
  if (order.mode === "BUY") {
    const cost = round2(order.qty * price);
    const leftover = round2(order.reservedCash - cost);
    if (leftover < 0 && !(await reserveCash(order.userId, -leftover))) {
      return close(order, "REJECTED", `The price moved to ${usd(price)} and your funds no longer cover it.`);
    }
    if (leftover > 0) await adjustCash(order.userId, leftover, -leftover); // return the unused reserve
    await PositionsModel.create({ product: order.product, name: order.symbol, qty: order.qty, price, userId: order.userId });
  } else {
    const Model = SOURCE_MODELS[order.sourceModel];
    const lot = await Model.findOneAndUpdate(
      { _id: order.sourceId, qty: { $gte: order.qty }, reservedQty: { $gte: order.qty } },
      { $inc: { qty: -order.qty, reservedQty: -order.qty } },
      { new: true }
    );
    if (!lot) return finish(order, { status: "REJECTED", reason: "Those shares are no longer available.", closedAt: now, reservedQty: 0 });
    const avg = order.sourceModel === "holding" ? lot.avgBuyPrice : lot.price;
    await adjustCash(order.userId, order.qty * price, -(order.qty * (avg || 0)));
    if (lot.qty <= 0) await Model.deleteOne({ _id: lot._id, qty: { $lte: 0 } });
  }
  return finish(order, { status: "EXECUTED", fillPrice: price, price, executedAt: now, reservedCash: 0, reservedQty: 0 });
}

// Fills the order at `price` if the market is open and its condition is met.
async function tryFill(orderId, price) {
  if (!cfg.isMarketOpen(cfg.now())) return null;
  const peek = await OrdersModel.findById(orderId).lean();
  if (!peek || peek.status !== "PENDING" || !shouldFill(peek, price)) return null;
  const order = await claim({ _id: orderId });
  if (!order) return null; // another worker got there first
  try {
    return await execute(order, price);
  } catch (err) {
    console.error(`Fill failed for order ${orderId}:`, err.message);
    return close(order, "REJECTED", "Something went wrong while filling this order.");
  }
}

async function cancelOrder(orderId, userId) {
  const order = await claim({ _id: orderId, userId });
  if (order) return close(order, "CANCELLED", "Cancelled by you");
  const existing = await OrdersModel.findOne({ _id: orderId, userId }).select("status").lean();
  if (!existing) throw new OrderError("Order not found.");
  throw new OrderError(`This order is already ${existing.status.toLowerCase()} and can't be cancelled.`);
}

async function expireDueOrders() {
  const due = await OrdersModel.find({ status: "PENDING", expiresAt: { $lte: cfg.now() } }).select("_id").lean();
  for (const { _id } of due) {
    const order = await claim({ _id });
    if (order) await close(order, "EXPIRED", "Day order expired at market close");
  }
  return due.length;
}

// Orders left PENDING by the old code had already moved money/shares when placed.
// Convert them once so the engine treats them correctly.
async function migrateLegacyPendingOrders() {
  const legacy = await OrdersModel.find({ status: "PENDING", reservedCash: { $exists: false }, reservedQty: { $exists: false } }).lean();
  for (const o of legacy) {
    const symbol = mapToUsSymbol(o.symbol || o.name);
    if (o.mode === "BUY") {
      // Old code already took qty x price from available funds: that IS the reservation.
      await OrdersModel.updateOne({ _id: o._id }, {
        $set: {
          symbol, name: symbol, product: mapProductToUs(o.product),
          reservedCash: round2(o.qty * o.price), reservedQty: 0,
          ...(o.type === "LIMIT" ? { limitPrice: o.price } : {}),
          ...(o.type === "STOP" ? { triggerPrice: o.price } : {}),
          ...(o.type === "MARKET" ? { type: "LIMIT", limitPrice: o.price } : {}),
        },
      });
    } else {
      // Old code already removed the shares and paid out: settle it as executed.
      await OrdersModel.updateOne({ _id: o._id }, {
        $set: { status: "EXECUTED", symbol, fillPrice: o.price, executedAt: o.timestamp, reservedCash: 0, reservedQty: 0, reason: "Settled when placed (before the order engine)" },
      });
    }
  }
  if (legacy.length) console.log(`Order engine: converted ${legacy.length} older pending order(s)`);
}

// ---------- The runner ----------

const engine = {
  pending: new Map(), // symbol -> Set(orderId)
  busy: new Set(),
  timer: null,

  track(order) {
    if (order.status !== "PENDING") return;
    const set = this.pending.get(order.symbol) || new Set();
    set.add(String(order._id));
    this.pending.set(order.symbol, set);
    priceFeed.want(priceFeed.ORDERS_OWNER, [...this.pending.keys()]);
  },

  untrack(order) {
    const set = this.pending.get(order.symbol);
    if (!set) return;
    set.delete(String(order._id));
    if (!set.size) this.pending.delete(order.symbol);
    priceFeed.want(priceFeed.ORDERS_OWNER, [...this.pending.keys()]);
  },

  async reload() {
    const open = await OrdersModel.find({ status: "PENDING" }).select("_id symbol status").lean();
    this.pending = new Map();
    for (const o of open) this.track(o);
    priceFeed.want(priceFeed.ORDERS_OWNER, [...this.pending.keys()]);
  },

  // Try every pending order for one symbol at this price (one run per symbol at a time).
  async processSymbol(symbol, price) {
    if (this.busy.has(symbol) || !this.pending.has(symbol)) return;
    this.busy.add(symbol);
    try {
      for (const id of [...(this.pending.get(symbol) || [])]) await tryFill(id, price);
    } finally {
      this.busy.delete(symbol);
    }
  },

  // Every 15s: expire DAY orders, then check pending orders against cached prices
  // (covers symbols the live feed isn't streaming).
  async sweep() {
    try {
      await expireDueOrders();
      await this.reload();
      if (!cfg.isMarketOpen(cfg.now())) return;
      for (const symbol of [...this.pending.keys()]) {
        const price = await cfg.getPrice(symbol);
        if (price) await this.processSymbol(symbol, price);
      }
    } catch (err) {
      console.error("Order engine sweep failed:", err.message);
    }
  },

  async start({ intervalMs = 15000 } = {}) {
    await migrateLegacyPendingOrders();
    const stuck = await OrdersModel.countDocuments({ status: "PROCESSING" });
    if (stuck) console.warn(`Order engine: ${stuck} order(s) were mid-update when the server stopped; check them in the database.`);
    priceFeed.on("tick", (symbol, price) => this.processSymbol(symbol, price));
    await this.sweep();
    this.timer = setInterval(() => this.sweep(), intervalMs);
  },

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  },
};

module.exports = {
  OrderError,
  configure,
  placeOrder,
  cancelOrder,
  tryFill,
  expireDueOrders,
  migrateLegacyPendingOrders,
  shouldFill,
  releaseReservation,
  claim,
  close,
  engine,
};
