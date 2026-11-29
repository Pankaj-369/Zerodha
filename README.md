# Zerodha clone (paper trading)

A trading platform modelled on Zerodha's Kite, built as a learning project. You get a landing site, a trading dashboard and a backend. It uses real US stock prices from Finnhub, but the money is fake: every account starts with $100,000 of paper money.

The landing site and its UI are inspired by zerodha.com. This project isn't affiliated with Zerodha in any way.

**Try it:** https://zerodha-nu-nine.vercel.app → Login → **Continue as Guest**

The backend runs on Render's free plan, so if nobody has used it for a while the first login can take up to a minute while it wakes up.

![Dashboard](docs/dashboard.jpg)

## What you can do

- Search US stocks and ETFs and keep a watchlist with **live prices** (they tick in real time while the US market is open)
- Place **market, limit and stop** orders, valid for the **day** or **until cancelled (GTC)**
- See open orders and cancel them. You get a notification when one fills
- Track **positions** (bought today) and **holdings** (kept overnight) with live P&L
- At the 4 PM New York close, day positions are closed and the rest move to holdings
- Add or withdraw (fake) funds
- Price chart and company news for each stock, plus market news on the home page
- Works on phones: bottom tab bar, and the watchlist gets its own tab

![Orders](docs/orders.jpg)

## How orders work

Most of the work went into making orders behave correctly with money:

- **The server sets the price.** A market order fills at the live price, not whatever price the browser sends.
- **Placing an order reserves what it needs** (cash for a buy, shares for a sell) in a single database update. Two orders sent at the same moment can't spend the same money or sell the same shares.
- **Limit and stop orders wait** until the live price crosses your level, then fill. Each order is "claimed" before it fills, so it can never fill twice or be filled while you're cancelling it.
- **Orders placed while the market is closed** wait for the open. A buy holds 5% extra in case the price opens higher, and the unused part is returned.
- **Day orders that don't fill expire** at the close and give back what they reserved.

All of this is in `backend/services/orderEngine.js`, with tests in `backend/tests/`.

<img src="docs/order-window.jpg" alt="Placing a limit order" width="720">

## How it's put together

There are three separate apps:

```
frontend/   landing site (React)   home, pricing, about, signup, login
dashboard/  trading app (React)    watchlist, orders, holdings, positions, funds, charts
backend/    API (Express)          auth, orders, portfolio, prices, news
```

You log in on the landing site, and it sends you to the dashboard with a login token. The dashboard talks to the backend.

**Prices.** The backend keeps one WebSocket connection to Finnhub for live trades and passes them on to the browser with Server-Sent Events. Finnhub's free plan allows 50 symbols on that connection. Quotes (open, high, low, previous close) come from Finnhub's REST API and are cached, which also covers the hours when the market is closed and nothing streams.

**Tech:** React 18, React Router, Recharts, MUI icons · Node.js, Express 5, MongoDB/Mongoose, JWT auth, node-cron, ws · Finnhub API · `node:test` with mongodb-memory-server.

## Running it locally

You'll need Node.js 18 or newer, a MongoDB database (MongoDB Atlas free tier or a local install) and a free API key from [finnhub.io](https://finnhub.io).

```bash
git clone https://github.com/Pankaj-369/Zerodha.git
cd Zerodha
```

Each app has a `.env.example`. Copy it to `.env` in the same folder and fill it in:

| App | Variable | Value |
|---|---|---|
| backend | `MONGO_URL` | your MongoDB connection string |
| backend | `JWT_SECRET` | any long random string |
| backend | `FINNHUB_API_KEY` | your Finnhub key |
| frontend | `REACT_APP_BACKEND_URL` | `http://localhost:3002` |
| frontend | `REACT_APP_BASE_URL` | `http://localhost:3001` (the dashboard) |
| dashboard | `PORT` | `3001` (the landing site uses 3000) |
| dashboard | `REACT_APP_BACKEND_URL` | `http://localhost:3002` |
| dashboard | `REACT_APP_LOGIN_URL` | `http://localhost:3000/login` |

Then start each app in its own terminal:

```bash
cd backend && npm install && node index.js      # http://localhost:3002
cd frontend && npm install && npm start         # http://localhost:3000
cd dashboard && npm install && npm start        # http://localhost:3001
```

Open http://localhost:3000, go to Login and click **Continue as Guest**.

**Testing orders outside US market hours:** the market is open 9:30 AM to 4:00 PM New York time (7 PM to 1:30 AM in India). Outside those hours orders just wait. Add `SIMULATE_MARKET_OPEN=true` to `backend/.env` to let them fill at any time.

## Tests

```bash
cd backend
npm test
```

They cover the order engine (pricing, funds, simultaneous orders, limit/stop fills, cancel, expiry), live price updates, the end-of-day job, the watchlist and the order routes. The first run downloads a MongoDB binary for the in-memory test database, so give it a minute. It never touches your real database.

## Deploying

This is how I run it:

- **backend** → Render web service. Root directory `backend`, build command `npm install`, start command `node index.js`, plus the backend environment variables.
- **dashboard** → Render static site. Root directory `dashboard`, build command `npm install && npm run build`, publish directory `build`. Set the two `REACT_APP_` variables to your live URLs.
- **frontend** → Vercel, root directory `frontend`, with its two `REACT_APP_` variables.

Add your live frontend and dashboard URLs to `allowedOrigins` in `backend/index.js` (CORS).

Render's free plan puts the backend to sleep after about 15 minutes idle. `.github/workflows/keep-alive.yml` pings it every 10 minutes to keep it awake, which also matters for the 4 PM end-of-day job. If your backend URL is different, set a repository variable called `BACKEND_URL`.

## Limitations

- It's paper trading only. No real money, broker or exchange is involved.
- US stocks only. Prices come from Finnhub's free plan.
- The free plan has no daily price history, so the chart shows an estimated line between yesterday's close and today's price. It's labelled as an estimate.
- The live feed covers 50 symbols at a time. Others update every 30 seconds.
- Market holidays aren't handled, only weekends and trading hours.
- After login, the token is passed to the dashboard in the URL. It's removed straight away, but a proper shared session would be better.

<img src="docs/mobile.jpg" alt="Positions on a phone" width="300">
