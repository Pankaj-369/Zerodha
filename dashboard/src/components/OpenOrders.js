import React, { useContext, useState } from "react";
import { Link } from "react-router-dom";
import GeneralContext from "./GeneralContext";
import { api, useApi, refreshAll, errorText } from "../api";
import { formatUSD } from "../utils/formatters";
import { useLivePrices } from "../live";

// What has to happen for a pending order to fill, in plain words.
export function orderCondition(o) {
  if (o.type === "LIMIT") return `${o.mode === "BUY" ? "Buy" : "Sell"} when price ${o.mode === "BUY" ? "≤" : "≥"} ${formatUSD(o.limitPrice ?? o.price)}`;
  if (o.type === "STOP") return `${o.mode === "BUY" ? "Buy" : "Sell"} when price ${o.mode === "BUY" ? "≥" : "≤"} ${formatUSD(o.triggerPrice ?? o.price)}`;
  return "Fills when the market opens";
}

export function useCancelOrder() {
  const { notify } = useContext(GeneralContext);
  const [busyId, setBusyId] = useState(null);
  const cancel = async (order) => {
    setBusyId(order._id);
    try {
      const res = await api.post(`/orders/${order._id}/cancel`);
      notify(res.data.message || "Order cancelled", "success");
      refreshAll();
    } catch (err) {
      notify(errorText(err, "Couldn't cancel the order"), "error");
    } finally {
      setBusyId(null);
    }
  };
  return { cancel, busyId };
}

// Pending orders with a Cancel button (shown on the dashboard home).
export default function OpenOrders() {
  const { data } = useApi("/orders", { initial: [], pollMs: 15000 });
  const pending = (data || []).filter((o) => o.status === "PENDING");
  const live = useLivePrices(pending.map((o) => o.symbol));
  const { cancel, busyId } = useCancelOrder();
  if (!pending.length) return null;

  return (
    <section className="card card-pad" style={{ marginTop: 16 }}>
      <div className="card-head">
        <h2 className="section-title" style={{ margin: 0 }}>Open orders <span className="muted">({pending.length})</span></h2>
        <Link to="/orders" className="btn btn-ghost btn-sm">All orders</Link>
      </div>
      <ul className="open-orders">
        {pending.map((o) => (
          <li key={o._id}>
            <div>
              <strong>{o.mode} {o.qty} {o.symbol}</strong> <span className="badge badge-muted">{o.type} · {o.product}</span>
              <div className="muted" style={{ fontSize: "0.85rem" }}>
                {orderCondition(o)}{live[o.symbol] ? ` · now ${formatUSD(live[o.symbol].price)}` : ""}
              </div>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => cancel(o)} disabled={busyId === o._id}>
              {busyId === o._id ? <span className="spinner" /> : "Cancel"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
