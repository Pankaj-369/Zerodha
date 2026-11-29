import React, { useContext, useEffect, useState } from "react";
import GeneralContext from "./GeneralContext";
import { api, refreshAll, errorText } from "../api";
import { formatUSD, formatSignedUSD, trend } from "../utils/formatters";
import { Sheet, Skeleton } from "./ui";

const TYPES = [
  { key: "MARKET", label: "Market" },
  { key: "LIMIT", label: "Limit" },
  { key: "STOP", label: "Stop" },
];

// mode "holdings": sell shares you own. mode "positions": exit an open position.
const SellActionWindow = ({ uid, currentPrice, mode = "holdings", position }) => {
  const { closeSellWindow, notify } = useContext(GeneralContext);
  const fromPosition = mode === "positions" && position;
  const [available, setAvailable] = useState(fromPosition ? position.qty : null);
  const [avg, setAvg] = useState(fromPosition ? position.price : 0);
  const [qty, setQty] = useState(fromPosition ? String(position.qty) : "1");
  const [orderType, setOrderType] = useState("MARKET");
  const [price, setPrice] = useState(currentPrice ? String(currentPrice) : "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Selling from holdings: look up how many shares you own.
  useEffect(() => {
    if (fromPosition) return;
    let alive = true;
    api
      .get("/holdings")
      .then((res) => {
        const h = (res.data || []).find((x) => x.symbol === uid);
        if (!alive) return;
        setAvailable(h ? h.qty : 0);
        setAvg(h ? h.avg : 0);
      })
      .catch(() => alive && setAvailable(0));
    return () => { alive = false; };
  }, [uid, fromPosition]);

  const isMarket = orderType === "MARKET";
  const quantity = Number(qty);
  const unitPrice = isMarket ? Number(currentPrice) || 0 : Number(price);
  const total = quantity > 0 && unitPrice > 0 ? quantity * unitPrice : 0;
  const pnl = quantity > 0 ? (unitPrice - avg) * quantity : 0;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!Number.isInteger(quantity) || quantity < 1) return setError("Enter a whole number of shares (1 or more).");
    if (quantity > available) return setError(`You only have ${available} share${available === 1 ? "" : "s"}.`);
    if (!(unitPrice > 0)) return setError(isMarket ? "No live price right now. Try again in a moment." : "Enter a valid price.");

    setBusy(true);
    const body = fromPosition
      ? { positionId: position._id, name: position.name, qty: quantity, price: unitPrice, orderType, isPositionSell: true, mode: "SELL" }
      : { name: uid, symbol: uid, qty: quantity, price: unitPrice, mode: "SELL", orderType };
    try {
      const res = await api.post("/orders/new", body);
      if (res.data.success === false) throw new Error(res.data.message);
      notify(fromPosition ? `Exited ${quantity} ${uid}` : isMarket ? `Sold ${quantity} ${uid}` : `${orderType} sell order placed for ${uid}`, "success");
      refreshAll();
      closeSellWindow();
    } catch (err) {
      setError(err.message && !err.response ? err.message : errorText(err, "Couldn't place the order."));
      setBusy(false);
    }
  };

  const loading = available === null;
  const nothingToSell = !loading && available === 0;

  return (
    <Sheet onClose={closeSellWindow} labelledBy="sell-title">
      <form onSubmit={submit}>
        <div className="sheet-head sell">
          <div>
            <h3 id="sell-title">{fromPosition ? "Exit" : "Sell"} {uid}</h3>
            <p>LTP {formatUSD(currentPrice)}</p>
          </div>
          <button type="button" className="sheet-close" onClick={closeSellWindow} aria-label="Close">×</button>
        </div>

        <div className="sheet-body">
          {loading ? (
            <div style={{ display: "grid", gap: 10, paddingBottom: 14 }}><Skeleton height={36} /><Skeleton height={36} /><Skeleton height={60} /></div>
          ) : nothingToSell ? (
            <div className="notice notice-warn">You don't own any {uid} shares yet. Buy some first to be able to sell.</div>
          ) : (
            <>
              <div className="summary-box">
                <div className="kv"><span>You own</span><span>{available} share{available === 1 ? "" : "s"}</span></div>
                <div className="kv"><span>Average buy price</span><span>{formatUSD(avg)}</span></div>
              </div>

              {!fromPosition && (
                <div className="segmented" role="tablist" aria-label="Order type">
                  {TYPES.map((t) => (
                    <button type="button" key={t.key} className={orderType === t.key ? "active" : ""} onClick={() => { setOrderType(t.key); setError(""); }} role="tab" aria-selected={orderType === t.key}>
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="field-row">
                <div className="field">
                  <label htmlFor="sell-qty">Quantity</label>
                  <input id="sell-qty" className="input" type="number" min="1" max={available} step="1" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
                </div>
                <div className="field">
                  <label htmlFor="sell-price">{isMarket ? "Price" : orderType === "STOP" ? "Trigger price" : "Limit price"}</label>
                  <input id="sell-price" className="input" type="number" min="0" step="0.01" inputMode="decimal" value={isMarket ? (currentPrice || "") : price} onChange={(e) => setPrice(e.target.value)} disabled={isMarket} />
                </div>
              </div>

              <div className="summary-box">
                <div className="kv"><span>You'll receive</span><span>{formatUSD(total)}</span></div>
                <div className="kv"><span>Profit / loss</span><span className={trend(pnl)}>{formatSignedUSD(pnl)}</span></div>
              </div>
            </>
          )}

          {error && <div className="notice notice-error" role="alert">{error}</div>}
        </div>

        <div className="sheet-foot">
          <button type="button" className="btn btn-ghost" onClick={closeSellWindow}>{nothingToSell ? "Close" : "Cancel"}</button>
          {!nothingToSell && (
            <button type="submit" className="btn btn-sell" disabled={busy || loading}>
              {busy ? <span className="spinner" /> : fromPosition ? "Exit position" : isMarket ? "Sell now" : "Place order"}
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
};

export default SellActionWindow;
