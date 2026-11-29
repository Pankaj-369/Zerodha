// Order engine tests. Run with:  npm test
// Uses a throwaway in-memory MongoDB and fake prices; nothing real is touched.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server-core");

process.env.FINNHUB_WS_DISABLED = "true";
const { UsersModel } = require("../model/UsersModel");
const { OrdersModel } = require("../model/OrdersModel");
const { HoldingsModel } = require("../model/HoldingsModel");
const { PositionsModel } = require("../model/PositionsModel");
const engineModule = require("../services/orderEngine");
const { placeOrder, cancelOrder, tryFill, expireDueOrders, migrateLegacyPendingOrders, configure, OrderError, engine } = engineModule;

let mongo;
let user;
const prices = {};
let marketOpen = true;
let now = new Date("2030-01-07T15:00:00Z"); // a Monday, 10:00 AM New York

const funds = async () => UsersModel.findById(user._id).lean();
const buy = (symbol, qty, extra = {}) => placeOrder({ userId: user._id, symbol, side: "BUY", qty, ...extra });
const sell = (symbol, qty, extra = {}) => placeOrder({ userId: user._id, symbol, side: "SELL", qty, ...extra });

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  configure({ getPrice: async (s) => prices[s] ?? null, isMarketOpen: () => marketOpen, now: () => now });
});

after(async () => {
  engine.stop();
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([UsersModel.deleteMany({}), OrdersModel.deleteMany({}), HoldingsModel.deleteMany({}), PositionsModel.deleteMany({})]);
  user = await UsersModel.create({ username: "t", email: "t@example.test", password: "x", availableMargin: 10000, usedMargin: 0 });
  Object.assign(prices, { AAPL: 100, MSFT: 400 });
  marketOpen = true;
  now = new Date("2030-01-07T15:00:00Z");
});

test("market buy fills at the server's price, not the price the browser sends", async () => {
  const order = await buy("AAPL", 10, { price: 1 }); // a tampered $1 price
  assert.equal(order.status, "EXECUTED");
  assert.equal(order.fillPrice, 100);
  const f = await funds();
  assert.equal(f.availableMargin, 9000);
  assert.equal(f.usedMargin, 1000);
  const pos = await PositionsModel.findOne({ userId: user._id }).lean();
  assert.equal(pos.qty, 10);
  assert.equal(pos.price, 100);
});

test("a buy you can't afford is rejected and moves no money", async () => {
  await assert.rejects(buy("MSFT", 30), /Not enough funds/);
  assert.equal((await funds()).availableMargin, 10000);
  assert.equal(await OrdersModel.countDocuments(), 0);
});

test("two orders at the same moment can't spend the same money", async () => {
  // Each costs $6,000 of the $10,000 available.
  const results = await Promise.allSettled([buy("AAPL", 60), buy("AAPL", 60)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(results.find((r) => r.status === "rejected").reason.message, /Not enough funds/);
  const f = await funds();
  assert.equal(f.availableMargin, 4000);
  assert.ok(f.availableMargin >= 0);
});

test("limit buy waits, reserves cash, then fills at the lower price and returns the rest", async () => {
  const order = await buy("AAPL", 10, { type: "LIMIT", price: 95 });
  assert.equal(order.status, "PENDING");
  assert.equal(order.reservedCash, 950);
  assert.equal((await funds()).availableMargin, 9050);

  assert.equal(await tryFill(order._id, 97), null); // still above the limit
  const filled = await tryFill(order._id, 94);
  assert.equal(filled.status, "EXECUTED");
  assert.equal(filled.fillPrice, 94);
  const f = await funds();
  assert.equal(f.availableMargin, 9060); // 10000 - 940
  assert.equal(f.usedMargin, 940);
});

test("stop-loss sell triggers when the price falls, and its shares can't be sold twice", async () => {
  await HoldingsModel.create({ userId: user._id, symbol: "AAPL", qty: 10, avgBuyPrice: 80 });
  await UsersModel.updateOne({ _id: user._id }, { $set: { usedMargin: 800 } });

  const stop = await sell("AAPL", 10, { type: "STOP", price: 90 });
  assert.equal(stop.status, "PENDING");
  await assert.rejects(sell("AAPL", 1), /free AAPL share/); // all 10 are reserved

  assert.equal(await tryFill(stop._id, 91), null);
  const filled = await tryFill(stop._id, 89);
  assert.equal(filled.status, "EXECUTED");
  const f = await funds();
  assert.equal(f.availableMargin, 10890); // + 10 x 89
  assert.equal(f.usedMargin, 0); // cost of 10 x 80 released
  assert.equal(await HoldingsModel.countDocuments(), 0);
});

test("limit sell fills only at or above the limit", async () => {
  await HoldingsModel.create({ userId: user._id, symbol: "AAPL", qty: 5, avgBuyPrice: 90 });
  const order = await sell("AAPL", 5, { type: "LIMIT", price: 110 });
  assert.equal(order.status, "PENDING");
  assert.equal(await tryFill(order._id, 109.99), null);
  assert.equal((await tryFill(order._id, 112)).fillPrice, 112);
});

test("cancelling releases the reserved cash or shares, once, and only for the owner", async () => {
  const b = await buy("AAPL", 10, { type: "LIMIT", price: 90 });
  await HoldingsModel.create({ userId: user._id, symbol: "MSFT", qty: 3, avgBuyPrice: 300 });
  const s = await sell("MSFT", 3, { type: "LIMIT", price: 500 });

  const stranger = new mongoose.Types.ObjectId();
  await assert.rejects(cancelOrder(b._id, stranger), /Order not found/);

  assert.equal((await cancelOrder(b._id, user._id)).status, "CANCELLED");
  assert.equal((await funds()).availableMargin, 10000);
  await assert.rejects(cancelOrder(b._id, user._id), /already cancelled/);

  await cancelOrder(s._id, user._id);
  assert.equal((await HoldingsModel.findOne({ symbol: "MSFT" }).lean()).reservedQty, 0);
  assert.equal((await sell("MSFT", 3)).status, "EXECUTED"); // shares are free again
});

test("an order is never filled twice, even when five workers try at once", async () => {
  const order = await buy("AAPL", 10, { type: "LIMIT", price: 95 });
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => tryFill(order._id, 90)));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await PositionsModel.countDocuments(), 1);
  assert.equal((await funds()).availableMargin, 9100);
});

test("fill and cancel racing: exactly one wins", async () => {
  const order = await buy("AAPL", 10, { type: "LIMIT", price: 95 });
  const [filled, cancelled] = await Promise.allSettled([tryFill(order._id, 90), cancelOrder(order._id, user._id)]);
  const final = await OrdersModel.findById(order._id).lean();
  assert.ok(["EXECUTED", "CANCELLED"].includes(final.status));
  const f = await funds();
  if (final.status === "EXECUTED") assert.equal(f.availableMargin, 9100);
  else assert.equal(f.availableMargin, 10000);
  assert.ok(filled && cancelled);
});

test("market order while the market is closed waits, then fills at the open and refunds the buffer", async () => {
  marketOpen = false;
  const order = await buy("AAPL", 10);
  assert.equal(order.status, "PENDING");
  assert.equal(order.reservedCash, 1050); // 5% buffer for a price gap at the open
  assert.equal(await tryFill(order._id, 100), null); // still closed

  marketOpen = true;
  const filled = await tryFill(order._id, 102);
  assert.equal(filled.fillPrice, 102);
  assert.equal((await funds()).availableMargin, 8980); // 10000 - 1020
});

test("a DAY order that doesn't fill expires at the close and gives the cash back", async () => {
  const order = await buy("AAPL", 10, { type: "LIMIT", price: 50, product: "DAY" });
  assert.equal(new Date(order.expiresAt).toISOString(), "2030-01-07T21:00:00.000Z"); // 4 PM New York
  now = new Date("2030-01-07T21:05:00Z");
  assert.equal(await expireDueOrders(), 1);
  const final = await OrdersModel.findById(order._id).lean();
  assert.equal(final.status, "EXPIRED");
  assert.equal((await funds()).availableMargin, 10000);
});

test("selling more than you own is rejected", async () => {
  await HoldingsModel.create({ userId: user._id, symbol: "AAPL", qty: 2, avgBuyPrice: 90 });
  await assert.rejects(sell("AAPL", 3), OrderError);
});

test("no live price: the order is refused instead of using a made-up price", async () => {
  await assert.rejects(buy("ZZZZ", 1), /No live price/);
});

test("old pending orders from before the engine are converted safely", async () => {
  await UsersModel.updateOne({ _id: user._id }, { $set: { availableMargin: 9000, usedMargin: 1000 } }); // old code already took $1,000
  const oldBuy = await OrdersModel.collection.insertOne({ name: "AAPL", qty: 10, price: 100, mode: "BUY", type: "LIMIT", status: "PENDING", userId: user._id, timestamp: now });
  const oldSell = await OrdersModel.collection.insertOne({ name: "MSFT", qty: 1, price: 420, mode: "SELL", type: "LIMIT", status: "PENDING", userId: user._id, timestamp: now });
  await migrateLegacyPendingOrders();

  const b = await OrdersModel.findById(oldBuy.insertedId).lean();
  assert.equal(b.reservedCash, 1000);
  assert.equal(b.limitPrice, 100);
  assert.equal((await cancelOrder(b._id, user._id)).status, "CANCELLED");
  assert.equal((await funds()).availableMargin, 10000); // the old $1,000 came back once

  const s = await OrdersModel.findById(oldSell.insertedId).lean();
  assert.equal(s.status, "EXECUTED"); // old code had already paid out
});
