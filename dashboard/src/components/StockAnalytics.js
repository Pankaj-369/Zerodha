import React, { useContext, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowBack } from "@mui/icons-material";
import { AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from "recharts";
import GeneralContext from "./GeneralContext";
import { useApi } from "../api";
import { formatUSD, formatSignedUSD, formatPercent, trend } from "../utils/formatters";
import { Skeleton, ErrorNote } from "./ui";
import { useLivePrice, useFlash } from "../live";
import News from "./News";

const RANGES = [
  { key: "1mo", label: "1M" },
  { key: "6mo", label: "6M" },
  { key: "1y", label: "1Y" },
];

const StockAnalytics = () => {
  const { symbol } = useParams();
  const navigate = useNavigate();
  const { openBuyWindow, openSellWindow } = useContext(GeneralContext);
  const [range, setRange] = useState("1mo");
  const quote = useApi(`/api/stock/live/${symbol}`, { pollMs: 60000 });
  const history = useApi(`/history/${symbol}?range=${range}&interval=1d`, { initial: [] });

  const live = useLivePrice(symbol);
  // Live trades update the price and today's change; open/high/low come from the quote.
  const q = quote.data && live ? { ...quote.data, price: live.price, change: live.change, percent: live.percent, high: Math.max(quote.data.high || 0, live.price), low: quote.data.low ? Math.min(quote.data.low, live.price) : live.price } : quote.data;
  const flash = useFlash(q?.price);
  const points = Array.isArray(history.data) ? history.data : [];
  const estimated = history.headers?.["x-data-source"] === "estimated";
  const color = (q?.change ?? 0) >= 0 ? "#0f8a4f" : "#d23f3f";

  return (
    <div className="page page-wide analytics">
      <div className="analytics-main">
      <button className="back-link" onClick={() => navigate(-1)}><ArrowBack fontSize="small" /> Back</button>

      <div className="quote-head">
        <div>
          <h1 className="page-title">{symbol}</h1>
          <p className="page-sub">{q?.name || " "}</p>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginTop: 6 }}>
            <span className={`quote-price ${flash}`}>{q ? formatUSD(q.price) : <Skeleton width={140} height={30} />}</span>
            {q && <span className={`num ${trend(q.change)}`}>{formatSignedUSD(q.change)} ({formatPercent(q.percent)}) today</span>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-buy" disabled={!q?.price} onClick={() => openBuyWindow(symbol, q.price)}>Buy</button>
          <button className="btn btn-sell" disabled={!q?.price} onClick={() => openSellWindow(symbol, q.price)}>Sell</button>
        </div>
      </div>

      {quote.error && <ErrorNote message={quote.error} onRetry={quote.reload} />}

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        {[["Open", q?.open], ["High", q?.high], ["Low", q?.low], ["Prev. close", q?.previousClose]].map(([label, v]) => (
          <div className="card stat" key={label}>
            <div className="stat-label">{label}</div>
            <div className="stat-value" style={{ fontSize: "1.1rem" }}>{q ? (v ? formatUSD(v) : "—") : <Skeleton width="60%" height={20} />}</div>
          </div>
        ))}
      </div>

      <section className="card card-pad">
        <div className="card-head">
          <h2 className="section-title" style={{ margin: 0 }}>Price history</h2>
          <div className="tabs" role="tablist">
            {RANGES.map((r) => (
              <button key={r.key} className={range === r.key ? "active" : ""} onClick={() => setRange(r.key)} role="tab" aria-selected={range === r.key}>{r.label}</button>
            ))}
          </div>
        </div>

        {estimated && (
          <div className="notice notice-warn">
            Daily price history needs a paid market-data plan, so this line is an estimate between yesterday's close and today's price, not real history.
          </div>
        )}
        {history.error && <ErrorNote message={history.error} onRetry={history.reload} />}

        {history.loading && !points.length ? (
          <Skeleton height={320} />
        ) : points.length ? (
          <div style={{ width: "100%", height: 320 }}>
            <ResponsiveContainer>
              <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.18} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#eef0f3" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#7a8291" }} tickLine={false} axisLine={false} minTickGap={32} />
                <YAxis domain={["auto", "auto"]} tickFormatter={(v) => `$${Number(v).toFixed(0)}`} tick={{ fontSize: 12, fill: "#7a8291" }} tickLine={false} axisLine={false} width={56} />
                <Tooltip formatter={(v) => [formatUSD(v), "Close"]} labelStyle={{ color: "#1d2129" }} />
                <Area type="monotone" dataKey="close" stroke={color} strokeWidth={2} fill="url(#priceFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="muted">No price history available for {symbol} right now.</p>
        )}
      </section>
      </div>
      <aside className="analytics-rail">
        <News symbol={symbol} limit={8} />
      </aside>
    </div>
  );
};

export default StockAnalytics;
