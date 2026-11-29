// /news: publisher logos repeated on every story are dropped; real photos stay.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const finnhub = require("../utils/finnhubClient");
const LOGO = "https://static.example.com/reuters-logo.png";
finnhub.fetchNews = async () => [
  { id: 1, headline: "Story one", url: "https://a.test/1", source: "Reuters", image: LOGO, datetime: 3 },
  { id: 2, headline: "Story two", url: "https://a.test/2", source: "Reuters", image: LOGO, datetime: 2 },
  { id: 3, headline: "Story three", url: "https://a.test/3", source: "CNBC", image: "https://img.test/photo3.jpg", datetime: 1 },
  { id: 4, headline: "Story one", url: "https://a.test/dup", source: "Reuters", image: "", datetime: 0 }, // duplicate headline
];
const newsRoutes = require("../routes/news");

let server, base;
before(() => {
  const app = express();
  app.use("/news", newsRoutes);
  server = app.listen(0);
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

test("repeated publisher logos are removed, unique photos are kept, duplicate headlines dropped", async () => {
  const items = await (await fetch(`${base}/news`)).json();
  assert.equal(items.length, 3);
  assert.equal(items.find((n) => n.id === 1).image, null);
  assert.equal(items.find((n) => n.id === 2).image, null);
  assert.equal(items.find((n) => n.id === 3).image, "https://img.test/photo3.jpg");
});
