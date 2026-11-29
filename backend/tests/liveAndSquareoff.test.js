// Live price ticks and the end-of-day square-off.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server-core");

process.env.FINNHUB_WS_DISABLED = "true";
const finnhub = require("../utils/finnhubClient");
finnhub.fetchQuote = async (s) => ({ AAPL: { c: 100, pc: 98, o: 99, h: 101, l: 97 }, MSFT: { c: 400, pc: 400, o: 400, h: 400, l: 400 } }[s] || { c: 0 });

const { priceFeed } = require("../utils/priceFeed");
const { getQuote, peekQuote } = require("../utils/quoteCache");
const { UsersModel } = require("../model/UsersModel");
const { OrdersModel } = require("../model/OrdersModel");
const { HoldingsModel } = require("../model/HoldingsModel");
const { PositionsModel } = require("../model/PositionsModel");
const { placeOrder, configure, engine } = require("../services/orderEngine");
const { runSquareOff } = require("../squareoff");

let mongo;
let user;
const tick = (symbol, price) => {
  const at = Date.now() + 1;
  priceFeed.latest.set(symbol, { price, at });
  priceFeed.emit("tick", symbol, price, at);
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  configure({ isMarketOpen: () => true, now: () => new Date() });
});

after(async () => {
  engine.stop();
  priceFeed.removeAllListeners("tick");
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([UsersModel.deleteMany({}), OrdersModel.deleteMany({}), HoldingsModel.deleteMany({}), PositionsModel.deleteMany({})]);
  user = await UsersModel.create({ username: "t", email: "t@example.test", password: "x", availableMargin: 10000, usedMargin: 0 });
});

test("a live trade updates the price and today's change, without another API call", async () => {
  const rest = await getQuote("AAPL");
  assert.equal(rest.currentPrice, 100);
  tick("AAPL", 103);
  const live = peekQuote("AAPL");
  assert.equal(live.currentPrice, 103);
  assert.equal(live.live, true);
  assert.equal(Number(live.change.toFixed(2)), 5); // vs previous close of 98
  assert.equal(live.high, 103); // a new high for the day
});

test("a live tick fills a pending limit order", async () => {
  const order = await placeOrder({ userId: user._id, symbol: "MSFT", side: "BUY", qty: 2, type: "LIMIT", price: 390 });
  assert.equal(order.status, "PENDING");
  priceFeed.on("tick", (s, p) => engine.processSymbol(s, p));
  tick("MSFT", 389.5);
  await new Promise((r) => setTimeout(r, 300));
  const final = await OrdersModel.findById(order._id).lean();
  assert.equal(final.status, "EXECUTED");
  assert.equal(final.fillPrice, 389.5);
});

test("square-off: GTC positions become holdings and pending sells follow them", async () => {
  const pos = await PositionsModel.create({ userId: user._id, product: "GTC", name: "AAPL", qty: 10, price: 90 });
  const exit = await placeOrder({ userId: user._id, symbol: "AAPL", side: "SELL", qty: 4, type: "LIMIT", price: 500, positionId: pos._id });
  assert.equal(exit.sourceModel, "position");

  await runSquareOff();
  const holding = await HoldingsModel.findOne({ userId: user._id, symbol: "AAPL" }).lean();
  assert.equal(holding.qty, 10);
  assert.equal(holding.reservedQty, 4);
  const moved = await OrdersModel.findById(exit._id).lean();
  assert.equal(moved.status, "PENDING");
  assert.equal(moved.sourceModel, "holding");
  assert.equal(String(moved.sourceId), String(holding._id));
  assert.equal(await PositionsModel.countDocuments(), 0);
});

test("square-off: DAY positions close at market price and their pending exits are cancelled", async () => {
  await UsersModel.updateOne({ _id: user._id }, { $set: { availableMargin: 9100, usedMargin: 900 } });
  const pos = await PositionsModel.create({ userId: user._id, product: "DAY", name: "AAPL", qty: 10, price: 90 });
  const exit = await placeOrder({ userId: user._id, symbol: "AAPL", side: "SELL", qty: 10, type: "LIMIT", price: 500, positionId: pos._id });

  priceFeed.latest.delete("AAPL"); // use the REST price ($100)
  await runSquareOff();
  assert.equal((await OrdersModel.findById(exit._id).lean()).status, "CANCELLED");
  assert.equal(await PositionsModel.countDocuments(), 0);
  const f = await UsersModel.findById(user._id).lean();
  assert.equal(f.availableMargin, 10100); // + 10 x $100
  assert.equal(f.usedMargin, 0);
});
