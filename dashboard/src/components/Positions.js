import React, { useContext } from "react";
import { TrendingUp } from "@mui/icons-material";
import GeneralContext from "./GeneralContext";
import PortfolioTabs from "./PortfolioTabs";
import { useApi } from "../api";
import { formatUSD, formatSignedUSD, formatPercent, trend } from "../utils/formatters";
import { Empty, ErrorNote, SkeletonRows } from "./ui";
import { useLivePrices } from "../live";

const Positions = () => {
  const { data, loading, error, reload } = useApi("/positions", { initial: [], pollMs: 60000 });
  const { openBuyWindow, openSellWindow } = useContext(GeneralContext);
  const saved = data || [];
  const live = useLivePrices(saved.map((p) => p.name));
  const positions = saved.map((p) => {
    const l = live[p.name];
    return l ? { ...p, LTP: l.price, day: String(l.change) } : p;
  });

  const totalPnl = positions.reduce((s, x) => s + (x.LTP - x.price) * x.qty, 0);

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Positions <span className="count">({positions.length})</span></h1>
        <PortfolioTabs />
      </div>

      {error && <ErrorNote message={error} onRetry={reload} />}

      <div className="card table-card">
        {!loading && !positions.length ? (
          <Empty icon={<TrendingUp />} title="No open positions" text="Stocks you buy today show up here." />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Instrument</th>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Buy price</th>
                    <th>LTP</th>
                    <th>Cur. value</th>
                    <th>P&amp;L</th>
                    <th>Day chg.</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {loading && !positions.length ? (
                    <SkeletonRows cols={9} />
                  ) : (
                    positions.map((s) => {
                      const pnl = (s.LTP - s.price) * s.qty;
                      const pct = s.price ? ((s.LTP - s.price) / s.price) * 100 : 0;
                      const day = Number(s.day);
                      return (
                        <tr key={s._id}>
                          <td data-label="Instrument"><div className="instrument"><strong>{s.name}</strong>{s.reservedQty > 0 && <span>{s.reservedQty} in open orders</span>}</div></td>
                          <td data-label="Product"><span className="badge badge-accent">{s.product}</span></td>
                          <td data-label="Qty">{s.qty}</td>
                          <td data-label="Buy price">{formatUSD(s.price)}</td>
                          <td data-label="LTP">{formatUSD(s.LTP)}</td>
                          <td data-label="Cur. value">{formatUSD(s.LTP * s.qty)}</td>
                          <td data-label="P&L" className={trend(pnl)}>{formatSignedUSD(pnl)} <span className="muted">({formatPercent(pct)})</span></td>
                          <td data-label="Day chg." className={trend(day)}>{Number.isFinite(day) ? formatSignedUSD(day) : "—"}</td>
                          <td className="cell-actions">
                            <span className="row-actions">
                              <button className="btn btn-buy btn-sm" onClick={() => openBuyWindow(s.name, s.LTP)}>Add</button>
                              <button className="btn btn-sell btn-sm" onClick={() => openSellWindow(s.name, s.LTP, "positions", s)}>Exit</button>
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {positions.length > 0 && (
              <div className="table-foot">
                <div><span>Total P&amp;L</span><strong className={trend(totalPnl)}>{formatSignedUSD(totalPnl)}</strong></div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default Positions;
