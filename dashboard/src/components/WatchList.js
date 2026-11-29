import React, { useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, ShowChartOutlined, DeleteOutline } from "@mui/icons-material";
import GeneralContext from "./GeneralContext";
import { api, useApi, errorText } from "../api";
import { formatUSD, formatPercent, trend } from "../utils/formatters";
import { Skeleton, ErrorNote } from "./ui";
import { useLivePrices, useFlash } from "../live";

const MAX_ITEMS = 50;

const WatchList = ({ standalone = false }) => {
  const { data, loading, error, reload } = useApi("/watchlist", { initial: [], pollMs: 60000 });
  const saved = data || [];
  // Lay live prices over the saved list (falls back to the last fetched price).
  const live = useLivePrices(saved.map((s) => s.symbol));
  const watchlist = saved.map((s) => (live[s.symbol] ? { ...s, price: live[s.symbol].price, percent: live[s.symbol].percent } : s));
  const { notify } = useContext(GeneralContext);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [openSymbol, setOpenSymbol] = useState(null); // phones: tap a row to show actions

  // Search as you type (waits 300ms after the last key).
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSuggestions([]);
      return undefined;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.get(`/search/symbols?q=${encodeURIComponent(q)}`);
        setSuggestions(res.data || []);
        setHighlight(0);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const add = async (stock) => {
    setQuery("");
    setSuggestions([]);
    if (watchlist.some((s) => s.symbol === stock.symbol)) return notify(`${stock.symbol} is already in your watchlist`);
    try {
      const res = await api.post("/watchlist/add", { symbol: stock.symbol, name: stock.name });
      if (res.data.success === false) return notify(res.data.message || "Couldn't add that stock", "error");
      notify(`Added ${stock.symbol}`, "success");
      reload({ quiet: true });
    } catch (err) {
      notify(errorText(err, "Couldn't add to watchlist"), "error");
    }
  };

  const remove = async (symbol) => {
    try {
      await api.delete("/watchlist/remove", { data: { symbol } });
      notify(`Removed ${symbol}`);
      reload({ quiet: true });
    } catch (err) {
      notify(errorText(err, "Couldn't remove from watchlist"), "error");
    }
  };

  const onKeyDown = (e) => {
    if (!suggestions.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHighlight((h) => Math.min(h + 1, suggestions.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); }
    if (e.key === "Enter") { e.preventDefault(); add(suggestions[highlight]); }
    if (e.key === "Escape") setSuggestions([]);
  };

  return (
    <div className={`watchlist ${standalone ? "card" : ""}`}>
      <div className="wl-search">
        <label className="wl-search-box">
          <Search fontSize="small" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={() => setTimeout(() => setSuggestions([]), 150)}
            placeholder="Search & add (e.g. AAPL, TSLA)"
            aria-label="Search stocks to add"
            autoComplete="off"
          />
          {searching && <span className="spinner" style={{ color: "var(--muted)" }} />}
        </label>
        <div className="wl-meta">
          <span>Watchlist</span>
          <span className="num">{watchlist.length} / {MAX_ITEMS}</span>
        </div>
        {suggestions.length > 0 && (
          <ul className="wl-suggest" role="listbox">
            {suggestions.map((s, i) => (
              <li key={s.symbol} className={i === highlight ? "active" : ""} onMouseDown={() => add(s)} role="option" aria-selected={i === highlight}>
                <div style={{ minWidth: 0 }}>
                  <strong>{s.symbol}</strong> <span>{s.name}</span>
                </div>
                <span className="add">+ Add</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && <div style={{ padding: 14 }}><ErrorNote message={error} onRetry={reload} /></div>}

      <ul className="wl-list">
        {loading && !watchlist.length
          ? Array.from({ length: 6 }).map((_, i) => (
              <li className="wl-item" key={i}>
                <div style={{ flex: 1 }}><Skeleton width="40%" /><Skeleton width="65%" height={10} style={{ marginTop: 6 }} /></div>
                <Skeleton width={70} />
              </li>
            ))
          : watchlist.map((stock) => (
              <WatchListItem
                key={stock.symbol}
                stock={stock}
                open={openSymbol === stock.symbol}
                onToggle={() => setOpenSymbol((s) => (s === stock.symbol ? null : stock.symbol))}
                onRemove={remove}
              />
            ))}
      </ul>

      {!loading && !watchlist.length && !error && (
        <p className="muted" style={{ padding: 20, textAlign: "center" }}>Search above to add stocks to your watchlist.</p>
      )}
    </div>
  );
};

const WatchListItem = ({ stock, open, onToggle, onRemove }) => {
  const { openBuyWindow, openSellWindow } = useContext(GeneralContext);
  const navigate = useNavigate();
  const hasPrice = Number.isFinite(stock.price) && stock.price > 0;
  const flash = useFlash(stock.price);

  return (
    <li className={`wl-item ${open ? "open" : ""}`} onClick={onToggle}>
      <div className="wl-name">
        <strong>{stock.symbol}</strong>
        <span>{stock.name}</span>
      </div>
      <div className="wl-price">
        <strong className={flash}>{hasPrice ? formatUSD(stock.price) : "—"}</strong>
        <span className={trend(stock.percent)}>{hasPrice ? formatPercent(stock.percent) : "no price"}</span>
      </div>
      <div className="wl-actions" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-buy" onClick={() => openBuyWindow(stock.symbol, stock.price)} disabled={!hasPrice}>Buy</button>
        <button className="btn btn-sell" onClick={() => openSellWindow(stock.symbol, stock.price)} disabled={!hasPrice}>Sell</button>
        <button className="icon-btn" title="Chart" aria-label={`Chart for ${stock.symbol}`} onClick={() => navigate(`/analytics/${stock.symbol}`)}>
          <ShowChartOutlined fontSize="small" />
        </button>
        <button className="icon-btn" title="Remove" aria-label={`Remove ${stock.symbol}`} onClick={() => onRemove(stock.symbol)}>
          <DeleteOutline fontSize="small" />
        </button>
      </div>
    </li>
  );
};

export default WatchList;
