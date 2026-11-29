import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ReceiptLongOutlined } from "@mui/icons-material";
import { useApi } from "../api";
import { formatUSD } from "../utils/formatters";
import { Empty, ErrorNote, SkeletonRows } from "./ui";

const STATUS_BADGE = {
  EXECUTED: "badge-up",
  PENDING: "badge-warn",
  CANCELLED: "badge-down",
  REJECTED: "badge-down",
  EXPIRED: "badge-muted",
};

const FILTERS = ["ALL", "EXECUTED", "PENDING"];

const Orders = () => {
  const { data, loading, error, reload } = useApi("/orders", { initial: [] });
  const [filter, setFilter] = useState("ALL");

  const orders = [...(data || [])].sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
  const shown = filter === "ALL" ? orders : orders.filter((o) => (o.status || "EXECUTED") === filter);

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Orders <span className="count">({orders.length})</span></h1>
        <div className="tabs" role="tablist">
          {FILTERS.map((f) => (
            <button key={f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)} role="tab" aria-selected={filter === f}>
              {f === "ALL" ? "All" : f.charAt(0) + f.slice(1).toLowerCase()}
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
                </tr>
              </thead>
              <tbody>
                {loading && !orders.length ? (
                  <SkeletonRows cols={8} />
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
                        <td data-label="Price">{formatUSD(o.price)}</td>
                        <td data-label="Value">{formatUSD(o.price * o.qty)}</td>
                        <td data-label="Status"><span className={`badge ${STATUS_BADGE[status] || "badge-muted"}`}>{status}</span></td>
                        <td data-label="Time" className="muted">
                          {o.timestamp ? new Date(o.timestamp).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—"}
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
