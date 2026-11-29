import React, { useCallback, useEffect, useRef, useState } from "react";
import { api, refreshAll } from "../api";
import { formatUSD } from "../utils/formatters";
import BuyActionWindow from "./BuyActionWindow";
import SellActionWindow from "./SellActionWindow";

// Shared app actions: open the buy/sell windows from anywhere, and show toasts.
const GeneralContext = React.createContext({
  openBuyWindow: (uid, currentPrice) => {},
  closeBuyWindow: () => {},
  openSellWindow: (uid, currentPrice, mode, position) => {},
  closeSellWindow: () => {},
  notify: (message, kind) => {},
});

// Tells you when a pending order fills, expires or is rejected, on whatever page you are.
function OrderWatcher({ notify }) {
  const known = useRef(null); // orderId -> status from the last check
  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (document.hidden) return;
      try {
        const { data } = await api.get("/orders");
        if (!alive) return;
        const now = new Map(data.map((o) => [o._id, o]));
        if (known.current) {
          let changed = false;
          for (const [id, prevStatus] of known.current) {
            const o = now.get(id);
            if (prevStatus !== "PENDING" || !o || o.status === "PENDING" || o.status === "PROCESSING") continue;
            changed = true;
            const what = `${o.type} ${o.mode.toLowerCase()} for ${o.qty} ${o.symbol}`;
            if (o.status === "EXECUTED") notify(`Your ${what} was filled at ${formatUSD(o.fillPrice)}`, "success");
            else if (o.status === "EXPIRED") notify(`Your ${what} expired at market close`);
            else if (o.status === "REJECTED") notify(`Your ${what} was rejected: ${o.reason || ""}`, "error");
          }
          if (changed) refreshAll();
        }
        known.current = new Map(data.map((o) => [o._id, o.status]));
      } catch {
        /* try again next time */
      }
    };
    check();
    const t = setInterval(check, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [notify]);
  return null;
}

export const GeneralContextProvider = (props) => {
  const [buy, setBuy] = useState(null); // { uid, currentPrice }
  const [sell, setSell] = useState(null); // { uid, currentPrice, mode, position }
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, kind = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  const value = {
    openBuyWindow: (uid, currentPrice) => setBuy({ uid, currentPrice }),
    closeBuyWindow: () => setBuy(null),
    openSellWindow: (uid, currentPrice, mode = "holdings", position = null) =>
      setSell({ uid, currentPrice, mode, position }),
    closeSellWindow: () => setSell(null),
    notify,
  };

  return (
    <GeneralContext.Provider value={value}>
      {props.children}
      <OrderWatcher notify={notify} />
      {buy && <BuyActionWindow uid={buy.uid} currentPrice={buy.currentPrice} />}
      {sell && (
        <SellActionWindow uid={sell.uid} currentPrice={sell.currentPrice} mode={sell.mode} position={sell.position} />
      )}
      <div className="toast-wrap" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.message}
          </div>
        ))}
      </div>
    </GeneralContext.Provider>
  );
};

export default GeneralContext;
