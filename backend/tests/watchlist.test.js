// Watchlist duplicates (the "16 / 50" bug: every stock listed twice).
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server-core");

const { WatchListModel } = require("../model/WatchListModel");
const { addToWatchlist, cleanUpWatchlistDuplicates } = require("../utils/watchlistStore");

let mongo;
const DEFAULTS = ["AAPL", "MSFT", "NVDA", "JPM"].map((symbol) => ({ symbol, name: symbol }));

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

test("existing duplicates are cleaned up, then the unique index is built", async () => {
  const userId = new mongoose.Types.ObjectId();
  // Simulate old data: every stock saved twice (inserted without the index).
  await WatchListModel.collection.insertMany([...DEFAULTS, ...DEFAULTS].map((d) => ({ ...d, userId })));
  assert.equal(await WatchListModel.countDocuments({ userId }), 8);

  await cleanUpWatchlistDuplicates();
  assert.equal(await WatchListModel.countDocuments({ userId }), 4);
  const indexes = await WatchListModel.collection.indexes();
  assert.ok(indexes.some((i) => i.unique && i.key.userId === 1 && i.key.symbol === 1));
});

test("two guest logins at the same moment don't double the watchlist", async () => {
  const userId = new mongoose.Types.ObjectId();
  // What guest login does: clear, then seed. Run it twice in parallel.
  const login = async () => {
    await WatchListModel.deleteMany({ userId });
    await addToWatchlist(userId, DEFAULTS);
  };
  await Promise.all([login(), login(), login()]);
  assert.equal(await WatchListModel.countDocuments({ userId }), 4);
});
