import React, { useContext } from "react";
import { Link } from "react-router-dom";
import { PieChartOutline } from "@mui/icons-material";
import GeneralContext from "./GeneralContext";
import PortfolioTabs from "./PortfolioTabs";
import { useApi } from "../api";
import { formatUSD, formatSignedUSD, formatPercent, trend } from "../utils/formatters";
import { Empty, ErrorNote, SkeletonRows } from "./ui";
import { useLivePrices } from "../live";

const Holdings = () => {
  const { data, loading, error, reload } = useApi("/holdings", { initial: [], pollMs: 60000 });
  const { openBuyWindow, openSellWindow } = useContext(GeneralContext);
  const saved = data || [];
  // Live prices update LTP, P&L, net and day change as trades happen.
  const live = useLivePrices(saved.map((h) => h.symbol));
  const holdings = saved.map((h) => {
    const l = live[h.symbol];
    if (!l) return h;
    const net = h.avg ? ((l.price - h.avg) / h.avg) * 100 : 0;
    return { ...h, price: l.price, dayChange: l.change, day: l.percent.toFixed(2) + "%", net: net.toFixed(2) + "%", stale: false };
  });

  const invested = holdings.reduce((s, x) => s + x.avg * x.qty, 0);
  const current = holdings.reduce((s, x) => s + x.price * x.qty, 0);
  const pnl = current - invested;
  const dayPnl = holdings.reduce((s, x) => s + (x.dayChange || 0) * x.qty, 0);

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Holdings <span className="count">({holdings.length})</span></h1>
        <PortfolioTabs />
      </div>

      {error && <ErrorNote message={error} onRetry={reload} />}

      <div className="card table-card">
        {!loading && !holdings.length ? (
          <Empty
            icon={<PieChartOutline />}
            title="No holdings yet"
            text="Shares you buy move here from Positions after the market closes."
            action={<Link to="/positions" className="btn btn-ghost">See positions</Link>}
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Instrument</th>
                    <th>Qty</th>
                    <th>Avg. cost</th>
                    <th>LTP</th>
                    <th>Cur. value</th>
                    <th>P&amp;L</th>
                    <th>Net chg.</th>
                    <th>Day chg.</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {loading && !holdings.length ? (
                    <SkeletonRows cols={9} />
                  ) : (
                    holdings.map((s) => {
                      const value = s.price * s.qty;
                      const rowPnl = value - s.avg * s.qty;
                      return (
                        <tr key={s.symbol}>
                          <td data-label="Instrument">
                            <div className="instrument">
                              <strong>{s.symbol}</strong>
                              <span>{s.name}{s.stale ? " · price delayed" : ""}{s.reservedQty ? ` · ${s.reservedQty} in open orders` : ""}</span>
                            </div>
                          </td>
                          <td data-label="Qty">{s.qty}</td>
                          <td data-label="Avg. cost">{formatUSD(s.avg)}</td>
                          <td data-label="LTP">{formatUSD(s.price)}</td>
                          <td data-label="Cur. value">{formatUSD(value)}</td>
                          <td data-label="P&L" className={trend(rowPnl)}>{formatSignedUSD(rowPnl)}</td>
                          <td data-label="Net chg." className={trend(s.net)}>{formatPercent(parseFloat(s.net))}</td>
                          <td data-label="Day chg." className={trend(s.day)}>{formatPercent(parseFloat(s.day))}</td>
                          <td className="cell-actions">
                            <span className="row-actions">
                              <button className="btn btn-buy btn-sm" onClick={() => openBuyWindow(s.symbol, s.price)}>Buy</button>
                              <button className="btn btn-sell btn-sm" onClick={() => openSellWindow(s.symbol, s.price)}>Sell</button>
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {holdings.length > 0 && (
              <div className="table-foot">
                <div><span>Total investment</span><strong>{formatUSD(invested)}</strong></div>
                <div><span>Current value</span><strong>{formatUSD(current)}</strong></div>
                <div><span>Total P&amp;L</span><strong className={trend(pnl)}>{formatSignedUSD(pnl)} ({formatPercent(invested ? (pnl / invested) * 100 : 0)})</strong></div>
                <div><span>Day's P&amp;L</span><strong className={trend(dayPnl)}>{formatSignedUSD(dayPnl)}</strong></div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Holdings;
