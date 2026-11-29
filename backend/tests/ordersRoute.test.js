// The /orders HTTP routes, end to end (request -> engine -> response).
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const express = require("express");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server-core");

process.env.JWT_SECRET = "test-secret";
process.env.FINNHUB_WS_DISABLED = "true";
const { UsersModel } = require("../model/UsersModel");
const { configure } = require("../services/orderEngine");
const ordersRoutes = require("../routes/ordersRoutes");

let mongo, server, base, auth;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  configure({ getPrice: async (s) => ({ AAPL: 100 }[s] || null), isMarketOpen: () => true, now: () => new Date() });
  const user = await UsersModel.create({ username: "r", email: "r@example.test", password: "x", availableMargin: 10000 });
  auth = { Authorization: `Bearer ${jwt.sign({ id: user._id }, "test-secret")}`, "Content-Type": "application/json" };
  const app = express();
  app.use(express.json());
  app.use("/orders", ordersRoutes);
  server = app.listen(0);
  base = `http://localhost:${server.address().port}`;
});

after(async () => {
  server.close();
  await mongoose.disconnect();
  await mongo.stop();
});

const post = (path, body) => fetch(base + path, { method: "POST", headers: auth, body: body && JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json() }));

test("a pending limit order returns 200 with a clear message (no fill price yet)", async () => {
  const r = await post("/orders/new", { name: "AAPL", qty: 1, price: 90, mode: "BUY", orderType: "LIMIT" });
  assert.equal(r.status, 200);
  assert.equal(r.body.success, true);
  assert.equal(r.body.order.status, "PENDING");
  assert.match(r.body.message, /LIMIT buy order placed for AAPL/);
});

test("a market order returns the server's fill price", async () => {
  const r = await post("/orders/new", { name: "AAPL", qty: 1, price: 1, mode: "BUY" });
  assert.equal(r.status, 200);
  assert.match(r.body.message, /Bought 1 AAPL at \$100\.00/);
});

test("bad input gets a 400 with a readable message", async () => {
  const r = await post("/orders/new", { name: "AAPL", qty: 0, mode: "BUY" });
  assert.equal(r.status, 400);
  assert.match(r.body.message, /Quantity/);
});

test("cancel works once, then explains why it can't", async () => {
  const placed = await post("/orders/new", { name: "AAPL", qty: 1, price: 80, mode: "BUY", orderType: "LIMIT" });
  const first = await post(`/orders/${placed.body.order._id}/cancel`);
  assert.equal(first.status, 200);
  const second = await post(`/orders/${placed.body.order._id}/cancel`);
  assert.equal(second.status, 400);
  assert.match(second.body.message, /already cancelled/);
});

test("requests without a login are refused", async () => {
  const r = await fetch(`${base}/orders/new`, { method: "POST" });
  assert.equal(r.status, 401);
});
