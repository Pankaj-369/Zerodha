const { WatchListModel } = require("../model/WatchListModel");

// Adds symbols to a user's watchlist, skipping ones already there.
// "Insert if missing" (upsert) + the unique index = safe even if called twice at once.
async function addToWatchlist(userId, items) {
  if (!items.length) return;
  try {
    await WatchListModel.bulkWrite(
      items.map(({ symbol, name }) => ({
        updateOne: { filter: { userId, symbol }, update: { $setOnInsert: { userId, symbol, name } }, upsert: true },
      })),
      { ordered: false }
    );
  } catch (err) {
    if (err.code !== 11000) throw err; // a parallel call inserted it first: fine
  }
}

// Removes duplicate rows saved before the unique index existed, then builds the index.
async function cleanUpWatchlistDuplicates() {
  const dupes = await WatchListModel.aggregate([
    { $group: { _id: { userId: "$userId", symbol: "$symbol" }, ids: { $push: "$_id" }, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
  ]);
  const extra = dupes.flatMap((d) => d.ids.slice(1));
  if (extra.length) {
    await WatchListModel.deleteMany({ _id: { $in: extra } });
    console.log(`Watchlist: removed ${extra.length} duplicate item(s)`);
  }
  await WatchListModel.syncIndexes();
}

module.exports = { addToWatchlist, cleanUpWatchlistDuplicates };
