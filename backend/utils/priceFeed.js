// Live prices from Finnhub's WebSocket feed.
//
// The free plan allows one WebSocket connection with up to 50 symbols, and it
// streams every trade in real time. We keep ONE connection for the whole
// backend and share it: browsers (through /stream/prices) and the order engine
// each say which symbols they care about, and we subscribe to the union.
//
// Only trades are streamed, so outside market hours nothing arrives; the
// REST quote cache (quoteCache.js) covers that time.
const EventEmitter = require("events");
const WebSocket = require("ws");

const MAX_SYMBOLS = 50; // Finnhub free plan limit
const ORDERS_OWNER = "orders"; // the order engine's symbols always come first

class PriceFeed extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(0);
    this.latest = new Map(); // symbol -> { price, at }
    this.wanted = new Map(); // owner -> Set(symbols)
    this.subscribed = new Set();
    this.ws = null;
    this.connected = false;
    this.retryMs = 1000;
    this.lastMessageAt = 0;
  }

  start() {
    const key = process.env.FINNHUB_API_KEY;
    if (!key || process.env.FINNHUB_WS_DISABLED === "true" || this.ws) return;
    this.key = key;
    this.connect();
  }

  connect() {
    const ws = new WebSocket(`wss://ws.finnhub.io?token=${this.key}`);
    this.ws = ws;

    ws.on("open", () => {
      this.connected = true;
      this.retryMs = 1000;
      this.subscribed.clear();
      console.log("Live price feed connected");
      this.sync();
    });

    ws.on("message", (raw) => {
      this.lastMessageAt = Date.now();
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (msg.type !== "trade" || !Array.isArray(msg.data)) return;
      // A message can hold many trades; keep the newest price per symbol.
      const newest = {};
      for (const t of msg.data) {
        if (!t || !t.s || !Number.isFinite(t.p) || t.p <= 0) continue;
        if (!newest[t.s] || t.t >= newest[t.s].at) newest[t.s] = { price: t.p, at: t.t || Date.now() };
      }
      for (const [symbol, tick] of Object.entries(newest)) {
        this.latest.set(symbol, tick);
        this.emit("tick", symbol, tick.price, tick.at);
      }
    });

    const retry = (why) => {
      if (this.ws !== ws) return;
      this.connected = false;
      this.ws = null;
      console.error(`Live price feed ${why}; retrying in ${Math.round(this.retryMs / 1000)}s`);
      setTimeout(() => this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, 60000);
    };
    ws.on("close", () => retry("closed"));
    ws.on("error", (err) => {
      console.error("Live price feed error:", err.message);
      ws.terminate();
    });
  }

  // `owner` (a browser connection or the order engine) now wants these symbols.
  want(owner, symbols) {
    this.wanted.set(owner, new Set(symbols.map((s) => String(s).toUpperCase())));
    this.sync();
  }

  release(owner) {
    this.wanted.delete(owner);
    this.sync();
  }

  // Subscribe to what's wanted (order engine first, then the most-requested),
  // capped at the plan limit; unsubscribe from what nobody needs any more.
  sync() {
    const counts = new Map();
    for (const [owner, set] of this.wanted) {
      for (const s of set) counts.set(s, (counts.get(s) || 0) + (owner === ORDERS_OWNER ? 1000 : 1));
    }
    const desired = new Set([...counts].sort((a, b) => b[1] - a[1]).slice(0, MAX_SYMBOLS).map(([s]) => s));
    if (!this.connected || !this.ws) return;
    for (const s of this.subscribed) {
      if (!desired.has(s)) {
        this.ws.send(JSON.stringify({ type: "unsubscribe", symbol: s }));
        this.subscribed.delete(s);
      }
    }
    for (const s of desired) {
      if (!this.subscribed.has(s)) {
        this.ws.send(JSON.stringify({ type: "subscribe", symbol: s }));
        this.subscribed.add(s);
      }
    }
  }

  // Latest streamed trade for a symbol, or null.
  get(symbol) {
    return this.latest.get(String(symbol).toUpperCase()) || null;
  }

  // True if a trade for this symbol arrived in the last 2 minutes.
  isLive(symbol, now = Date.now()) {
    const t = this.get(symbol);
    return !!t && now - t.at < 2 * 60 * 1000;
  }

  status() {
    return { connected: this.connected, subscribed: this.subscribed.size, lastMessageAt: this.lastMessageAt || null };
  }
}

const priceFeed = new PriceFeed();
priceFeed.ORDERS_OWNER = ORDERS_OWNER;
module.exports = { priceFeed, PriceFeed };
