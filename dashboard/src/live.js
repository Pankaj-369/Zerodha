import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { backendUrl } from "./api";

// Live prices for the whole dashboard over ONE connection to /stream/prices
// (Server-Sent Events). Components call useLivePrices([...symbols]); the provider
// collects every symbol on screen and keeps a single stream open for all of them.
const LiveContext = createContext({ prices: {}, market: null, connected: false, register: () => () => {} });

export function LivePriceProvider({ children }) {
  const [prices, setPrices] = useState({}); // symbol -> { price, change, percent, previousClose, live, at }
  const [market, setMarket] = useState(null); // { open, simulated, label }
  const [connected, setConnected] = useState(false);
  const [symbols, setSymbols] = useState([]);
  const counts = useRef(new Map()); // symbol -> how many components want it

  // Components register the symbols they show; we keep a sorted, de-duplicated list.
  const register = useMemo(() => {
    let timer;
    const publish = () => {
      clearTimeout(timer);
      // Wait a moment so a page that mounts many rows reconnects only once.
      timer = setTimeout(() => setSymbols([...counts.current.keys()].sort()), 250);
    };
    return (list) => {
      const clean = [...new Set(list.filter(Boolean).map((s) => String(s).toUpperCase()))];
      clean.forEach((s) => counts.current.set(s, (counts.current.get(s) || 0) + 1));
      publish();
      return () => {
        clean.forEach((s) => {
          const n = (counts.current.get(s) || 1) - 1;
          if (n <= 0) counts.current.delete(s);
          else counts.current.set(s, n);
        });
        publish();
      };
    };
  }, []);

  const key = symbols.join(",");
  useEffect(() => {
    if (!key) return undefined;
    const es = new EventSource(`${backendUrl}/stream/prices?symbols=${encodeURIComponent(key)}`);
    es.addEventListener("open", () => setConnected(true));
    es.addEventListener("error", () => setConnected(false)); // the browser retries on its own
    es.addEventListener("prices", (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.prices) {
          setPrices((prev) => {
            const next = { ...prev };
            for (const [s, p] of Object.entries(msg.prices)) if (p && p.price > 0) next[s] = p;
            return next;
          });
        }
        if (msg.market) setMarket(msg.market);
      } catch {
        /* ignore a malformed message */
      }
    });
    return () => es.close();
  }, [key]);

  const value = useMemo(() => ({ prices, market, connected, register }), [prices, market, connected, register]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

// Returns { SYMBOL: { price, change, percent, previousClose, live, at } } for the given symbols.
export function useLivePrices(symbols) {
  const { prices, register } = useContext(LiveContext);
  const key = [...new Set((symbols || []).filter(Boolean).map((s) => String(s).toUpperCase()))].sort().join(",");
  useEffect(() => (key ? register(key.split(",")) : undefined), [key, register]);
  return prices;
}

export function useLivePrice(symbol) {
  return useLivePrices(symbol ? [symbol] : [])[String(symbol || "").toUpperCase()] || null;
}

// Market open/closed (from the server, so the demo switch is respected) + stream state.
export function useLiveStatus() {
  const { market, connected, prices } = useContext(LiveContext);
  const anyLive = Object.values(prices).some((p) => p.live && Date.now() - p.at < 60000);
  return { market, connected, streaming: connected && anyLive };
}

// Briefly returns "flash-up" / "flash-down" when a value changes, for a tick animation.
export function useFlash(value) {
  const prev = useRef(value);
  const [cls, setCls] = useState("");
  useEffect(() => {
    if (prev.current !== undefined && value !== undefined && value !== prev.current) {
      setCls(value > prev.current ? "flash-up" : "flash-down");
      const t = setTimeout(() => setCls(""), 700);
      prev.current = value;
      return () => clearTimeout(t);
    }
    prev.current = value;
    return undefined;
  }, [value]);
  return cls;
}
