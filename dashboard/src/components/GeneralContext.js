import React, { useCallback, useState } from "react";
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
