import React, { useContext, useState } from "react";
import GeneralContext from "./GeneralContext";
import { api, useApi, refreshAll, errorText } from "../api";
import { formatUSD } from "../utils/formatters";
import { Sheet } from "./ui";
import { useLivePrice, useLiveStatus } from "../live";

const BUFFER = 0.05; // matches the server: extra held for stop orders and after-hours market orders

const TYPES = [
  { key: "MARKET", label: "Market" },
  { key: "LIMIT", label: "Limit" },
  { key: "STOP", label: "Stop" },
];

const BuyActionWindow = ({ uid, currentPrice: initialPrice }) => {
  const live = useLivePrice(uid);
  const currentPrice = live?.price || initialPrice;
  const marketOpen = useLiveStatus().market?.open !== false;
  const { closeBuyWindow, notify } = useContext(GeneralContext);
  const funds = useApi("/funds");
  const [qty, setQty] = useState("1");
  const [orderType, setOrderType] = useState("MARKET");
  const [price, setPrice] = useState(currentPrice ? String(currentPrice) : "");
  const [product, setProduct] = useState("GTC");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const isMarket = orderType === "MARKET";
  const quantity = Number(qty);
  const unitPrice = isMarket ? Number(currentPrice) || 0 : Number(price);
  const total = quantity > 0 && unitPrice > 0 ? quantity * unitPrice : 0;
  const needsBuffer = orderType === "STOP" || (isMarket && !marketOpen);
  const held = needsBuffer ? total * (1 + BUFFER) : total;
  const available = funds.data?.availableMargin;
  const short = available !== undefined && held > available;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!Number.isInteger(quantity) || quantity < 1) return setError("Enter a whole number of shares (1 or more).");
    if (!(unitPrice > 0)) return setError(isMarket ? "No live price right now. Try again in a moment." : "Enter a valid price.");
    if (short) return setError(`Not enough funds. This order holds ${formatUSD(held)} but you have ${formatUSD(available)}.`);

    setBusy(true);
    try {
      // For MARKET orders the server ignores this price and uses the live one.
      const res = await api.post("/orders/new", { name: uid, qty: quantity, price: unitPrice, mode: "BUY", orderType, product });
      if (res.data.success === false) throw new Error(res.data.message);
      notify(res.data.message || `Order placed for ${uid}`, res.data.order?.status === "EXECUTED" ? "success" : "info");
      refreshAll();
      closeBuyWindow();
    } catch (err) {
      setError(err.message && !err.response ? err.message : errorText(err, "Couldn't place the order."));
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={closeBuyWindow} labelledBy="buy-title">
      <form onSubmit={submit}>
        <div className="sheet-head buy">
          <div>
            <h3 id="buy-title">Buy {uid}</h3>
            <p>LTP {formatUSD(currentPrice)}</p>
          </div>
          <button type="button" className="sheet-close" onClick={closeBuyWindow} aria-label="Close">×</button>
        </div>

        <div className="sheet-body">
          <div className="segmented" role="tablist" aria-label="Order type">
            {TYPES.map((t) => (
              <button type="button" key={t.key} className={orderType === t.key ? "active" : ""} onClick={() => { setOrderType(t.key); setError(""); }} role="tab" aria-selected={orderType === t.key}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="buy-qty">Quantity</label>
              <input id="buy-qty" className="input" type="number" min="1" step="1" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus />
            </div>
            <div className="field">
              <label htmlFor="buy-price">{isMarket ? "Price" : orderType === "STOP" ? "Trigger price" : "Limit price"}</label>
              <input id="buy-price" className="input" type="number" min="0" step="0.01" inputMode="decimal" value={isMarket ? (currentPrice || "") : price} onChange={(e) => setPrice(e.target.value)} disabled={isMarket} />
            </div>
          </div>

          <div className="field">
            <label htmlFor="buy-validity">Validity</label>
            <select id="buy-validity" className="select" value={product} onChange={(e) => setProduct(e.target.value)}>
              <option value="DAY">Day (cancels at market close)</option>
              <option value="GTC">GTC (good till cancelled)</option>
            </select>
          </div>

          <div className="notice notice-info">
            {isMarket && marketOpen && "Buys right away at the live market price."}
            {isMarket && !marketOpen && "The market is closed. Your order will wait and buy at the opening price. 5% extra is held in case it opens higher; the rest comes back."}
            {orderType === "LIMIT" && "Buys only if the price falls to your limit or lower. The cash is held until it fills or you cancel."}
            {orderType === "STOP" && "Buys once the price rises to your trigger, e.g. to enter on a breakout. 5% extra is held in case the price jumps past it."}
          </div>

          <div className="summary-box">
            <div className="kv"><span>Estimated cost</span><span>{formatUSD(total)}</span></div>
            {needsBuffer && <div className="kv"><span>Held until filled</span><span>{formatUSD(held)}</span></div>}
            <div className="kv"><span>Available funds</span><span className={short ? "down" : ""}>{available === undefined ? "…" : formatUSD(available)}</span></div>
          </div>

          {error && <div className="notice notice-error" role="alert">{error}</div>}
        </div>

        <div className="sheet-foot">
          <button type="button" className="btn btn-ghost" onClick={closeBuyWindow}>Cancel</button>
          <button type="submit" className="btn btn-buy" disabled={busy}>
            {busy ? <span className="spinner" /> : isMarket && marketOpen ? "Buy now" : "Place order"}
          </button>
        </div>
      </form>
    </Sheet>
  );
};

export default BuyActionWindow;
