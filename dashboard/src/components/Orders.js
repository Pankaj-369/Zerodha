import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ReceiptLongOutlined } from "@mui/icons-material";
import { useApi } from "../api";
import { formatUSD } from "../utils/formatters";
import { Empty, ErrorNote, SkeletonRows } from "./ui";
import { orderCondition, useCancelOrder } from "./OpenOrders";

const STATUS_BADGE = {
  EXECUTED: "badge-up",
  PENDING: "badge-warn",
  CANCELLED: "badge-down",
  REJECTED: "badge-down",
  EXPIRED: "badge-muted",
};

const FILTERS = ["ALL", "PENDING", "EXECUTED", "CLOSED"];
const FILTER_LABEL = { ALL: "All", PENDING: "Open", EXECUTED: "Executed", CLOSED: "Cancelled / rejected" };
const CLOSED = ["CANCELLED", "REJECTED", "EXPIRED"];

const Orders = () => {
  const { data, loading, error, reload } = useApi("/orders", { initial: [], pollMs: 15000 });
  const { cancel, busyId } = useCancelOrder();
  const [filter, setFilter] = useState("ALL");

  const orders = [...(data || [])].filter((o) => o.status !== "PROCESSING").sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
  const shown = orders.filter((o) => {
    const st = o.status || "EXECUTED";
    return filter === "ALL" || (filter === "CLOSED" ? CLOSED.includes(st) : st === filter);
  });

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Orders <span className="count">({orders.length})</span></h1>
        <div className="tabs" role="tablist">
          {FILTERS.map((f) => (
            <button key={f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)} role="tab" aria-selected={filter === f}>
              {FILTER_LABEL[f]}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorNote message={error} onRetry={reload} />}

      <div className="card table-card">
        {!loading && !shown.length ? (
          <Empty
            icon={<ReceiptLongOutlined />}
            title={orders.length ? "No orders match this filter" : "No orders yet"}
            text={orders.length ? "Try another filter." : "Place your first order from the watchlist."}
            action={!orders.length && <Link to="/watchlist" className="btn btn-primary">Open watchlist</Link>}
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Instrument</th>
                  <th>Side</th>
                  <th>Type</th>
                  <th>Qty</th>
                  <th>Price</th>
                  <th>Value</th>
                  <th>Status</th>
                  <th>Time</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {loading && !orders.length ? (
                  <SkeletonRows cols={9} />
                ) : (
                  shown.map((o) => {
                    const status = o.status || "EXECUTED";
                    return (
                      <tr key={o._id}>
                        <td data-label="Instrument">
                          <div className="instrument">
                            <strong>{o.name}</strong>
                            {o.displayName && o.displayName !== o.name && <span>{o.displayName}</span>}
                          </div>
                        </td>
                        <td data-label="Side"><span className={`badge ${o.mode === "BUY" ? "badge-accent" : "badge-down"}`}>{o.mode}</span></td>
                        <td data-label="Type">{o.type || "MARKET"}</td>
                        <td data-label="Qty">{o.qty}</td>
                        <td data-label="Price">{status === "PENDING" ? <span title={orderCondition(o)}>{o.type === "MARKET" ? "Market" : formatUSD(o.limitPrice ?? o.triggerPrice ?? o.price)}</span> : formatUSD(o.fillPrice ?? o.price)}</td>
                        <td data-label="Value">{formatUSD((o.fillPrice ?? o.limitPrice ?? o.triggerPrice ?? o.price) * o.qty)}</td>
                        <td data-label="Status">
                          <span className={`badge ${STATUS_BADGE[status] || "badge-muted"}`} title={o.reason || (status === "PENDING" ? orderCondition(o) : "")}>{status === "PENDING" ? "OPEN" : status}</span>
                          {status === "PENDING" && <div className="muted cell-note">{orderCondition(o)}</div>}
                          {CLOSED.includes(status) && o.reason && <div className="muted cell-note">{o.reason}</div>}
                        </td>
                        <td data-label="Time" className="muted">
                          {o.timestamp ? new Date(o.timestamp).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—"}
                        </td>
                        <td className="cell-actions">
                          {status === "PENDING" && (
                            <button className="btn btn-ghost btn-sm" onClick={() => cancel(o)} disabled={busyId === o._id}>
                              {busyId === o._id ? <span className="spinner" /> : "Cancel"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default Orders;
