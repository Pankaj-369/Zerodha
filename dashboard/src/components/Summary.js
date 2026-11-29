import React from "react";
import { Link } from "react-router-dom";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { useApi, currentUser } from "../api";
import { formatUSD, formatSignedUSD, formatPercent, trend } from "../utils/formatters";
import { marketStatus } from "../utils/market";
import { Skeleton, ErrorNote, Empty } from "./ui";
import { useLivePrices, useLiveStatus } from "../live";
import News from "./News";
import OpenOrders from "./OpenOrders";

const COLORS = ["#387ed1", "#0f8a4f", "#f2994a", "#9b51e0", "#eb5757", "#2d9cdb", "#27ae60", "#f2c94c"];

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const Summary = () => {
  const funds = useApi("/funds");
  const holdings = useApi("/holdings", { initial: [], pollMs: 60000 });
  const positions = useApi("/positions", { initial: [], pollMs: 60000 });
  const name = currentUser().username || "there";
  const live = useLivePrices([...(holdings.data || []).map((x) => x.symbol), ...(positions.data || []).map((x) => x.name)]);
  const market = useLiveStatus().market || marketStatus(); // server status respects the demo switch

  const loading = holdings.loading || positions.loading || funds.loading;
  const h = holdings.data || [];
  const p = positions.data || [];

  // Everything you own, as one list: holdings (delivered shares) + open positions.
  const items = [
    ...h.map((x) => ({ symbol: x.symbol, qty: x.qty, avg: x.avg, price: live[x.symbol]?.price ?? x.price, dayChange: live[x.symbol]?.change ?? (x.dayChange || 0) })),
    ...p.map((x) => ({
      symbol: x.name,
      qty: x.qty,
      avg: x.price,
      price: live[x.name]?.price ?? x.LTP,
      dayChange: live[x.name]?.change ?? (Number.isFinite(Number(x.day)) ? Number(x.day) : 0),
    })),
  ];
  const value = items.reduce((s, x) => s + x.qty * x.price, 0);
  const invested = items.reduce((s, x) => s + x.qty * x.avg, 0);
  const totalPnl = value - invested;
  const dayPnl = items.reduce((s, x) => s + x.qty * x.dayChange, 0);
  const dayBase = value - dayPnl;

  // Allocation by symbol (a stock can be both a holding and a position).
  const bySymbol = Object.values(
    items.reduce((acc, x) => {
      acc[x.symbol] = acc[x.symbol] || { symbol: x.symbol, value: 0, invested: 0 };
      acc[x.symbol].value += x.qty * x.price;
      acc[x.symbol].invested += x.qty * x.avg;
      return acc;
    }, {})
  ).sort((a, b) => b.value - a.value);

  const movers = bySymbol
    .map((x) => ({ ...x, pct: x.invested ? ((x.value - x.invested) / x.invested) * 100 : 0 }))
    .sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
    .slice(0, 5);
  const maxMove = Math.max(1, ...movers.map((m) => Math.abs(m.pct)));

  const stat = (label, val, sub, cls = "") => (
    <div className="card stat">
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${cls}`}>{loading ? <Skeleton width="70%" height={24} /> : val}</div>
      {sub && <div className={`stat-sub ${cls}`}>{loading ? <Skeleton width="40%" height={12} /> : sub}</div>}
    </div>
  );

  return (
    <div className="page page-wide home">
      <div className="home-main">
      <div className="page-head">
        <div>
          <h1 className="hello">{greeting()}, {name}</h1>
          <p className="page-sub">Here's how your portfolio is doing.</p>
        </div>
        <span className={`badge ${market.open ? "badge-up" : "badge-muted"}`}>● {market.label}</span>
      </div>

      {(holdings.error || funds.error) && <ErrorNote message={holdings.error || funds.error} onRetry={() => { holdings.reload(); funds.reload(); }} />}

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        {stat("Portfolio value", formatUSD(value), `${items.length} position${items.length === 1 ? "" : "s"}`)}
        {stat("Today's P&L", formatSignedUSD(dayPnl), dayBase ? formatPercent((dayPnl / dayBase) * 100) : "", trend(dayPnl))}
        {stat("Total P&L", formatSignedUSD(totalPnl), invested ? formatPercent((totalPnl / invested) * 100) : "", trend(totalPnl))}
        {stat("Available funds", formatUSD(funds.data?.availableMargin), `Used ${formatUSD(funds.data?.usedMargin)}`)}
      </div>

      <div className="grid grid-2">
        <section className="card card-pad">
          <div className="card-head">
            <h2 className="section-title" style={{ margin: 0 }}>Allocation</h2>
            <Link to="/holdings" className="btn btn-ghost btn-sm">View holdings</Link>
          </div>
          {loading ? (
            <Skeleton height={180} />
          ) : !bySymbol.length ? (
            <Empty title="No investments yet" text="Buy a stock from your watchlist to get started." />
          ) : (
            <div className="alloc">
              <div style={{ width: 180, height: 180 }}>
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={bySymbol} dataKey="value" nameKey="symbol" innerRadius={52} outerRadius={84} paddingAngle={2} stroke="none">
                      {bySymbol.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip formatter={(v) => formatUSD(v)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="alloc-legend">
                {bySymbol.slice(0, 6).map((x, i) => (
                  <li key={x.symbol}>
                    <span className="dot" style={{ background: COLORS[i % COLORS.length] }} />
                    <span><strong>{x.symbol}</strong> <span className="muted num">{formatUSD(x.value)}</span></span>
                    <span className="pct">{value ? ((x.value / value) * 100).toFixed(1) : 0}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="card card-pad">
          <h2 className="section-title">Biggest movers in your portfolio</h2>
          {loading ? (
            <div className="bar-list">{[1, 2, 3].map((i) => <Skeleton key={i} height={16} />)}</div>
          ) : !movers.length ? (
            <p className="muted">Your gainers and losers will show up here.</p>
          ) : (
            <div className="bar-list">
              {movers.map((m) => (
                <div className="bar-row" key={m.symbol}>
                  <strong>{m.symbol}</strong>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${(Math.abs(m.pct) / maxMove) * 100}%`, background: m.pct >= 0 ? "var(--up)" : "var(--down)" }} />
                  </div>
                  <span className={`num ${trend(m.pct)}`} style={{ textAlign: "right" }}>{formatPercent(m.pct)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="kv" style={{ marginTop: 18 }}>
            <span>Invested</span>
            <span>{loading ? "—" : formatUSD(invested)}</span>
          </div>
          <div className="kv">
            <span>Opening balance</span>
            <span>{funds.data ? formatUSD(funds.data.openingBalance) : "—"}</span>
          </div>
        </section>
      </div>
      <OpenOrders />
      </div>
      <aside className="home-rail">
        <News limit={10} />
      </aside>
    </div>
  );
};

export default Summary;
