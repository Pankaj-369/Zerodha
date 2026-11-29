import React, { useContext, useState } from "react";
import GeneralContext from "./GeneralContext";
import { api, useApi, refreshAll, errorText } from "../api";
import { formatUSD } from "../utils/formatters";
import { Sheet } from "./ui";

const TYPES = [
  { key: "MARKET", label: "Market" },
  { key: "LIMIT", label: "Limit" },
  { key: "STOP", label: "Stop" },
];

const BuyActionWindow = ({ uid, currentPrice }) => {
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
  const available = funds.data?.availableMargin;
  const short = available !== undefined && total > available;

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!Number.isInteger(quantity) || quantity < 1) return setError("Enter a whole number of shares (1 or more).");
    if (!(unitPrice > 0)) return setError(isMarket ? "No live price right now. Try again in a moment." : "Enter a valid price.");
    if (short) return setError(`Not enough funds. You need ${formatUSD(total)} but have ${formatUSD(available)}.`);

    setBusy(true);
    try {
      const res = await api.post("/orders/new", { name: uid, qty: quantity, price: unitPrice, mode: "BUY", orderType, product });
      if (res.data.success === false) throw new Error(res.data.message);
      notify(isMarket ? `Bought ${quantity} ${uid}` : `${orderType} buy order placed for ${uid}`, "success");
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

          {isMarket && <div className="notice notice-info">Buys right away at the current market price.</div>}

          <div className="summary-box">
            <div className="kv"><span>Estimated cost</span><span>{formatUSD(total)}</span></div>
            <div className="kv"><span>Available funds</span><span className={short ? "down" : ""}>{available === undefined ? "…" : formatUSD(available)}</span></div>
          </div>

          {error && <div className="notice notice-error" role="alert">{error}</div>}
        </div>

        <div className="sheet-foot">
          <button type="button" className="btn btn-ghost" onClick={closeBuyWindow}>Cancel</button>
          <button type="submit" className="btn btn-buy" disabled={busy}>
            {busy ? <span className="spinner" /> : isMarket ? "Buy now" : "Place order"}
          </button>
        </div>
      </form>
    </Sheet>
  );
};

export default BuyActionWindow;
