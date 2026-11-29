import React, { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { HomeOutlined, ListAlt, ReceiptLongOutlined, PieChartOutline, AccountBalanceWalletOutlined } from "@mui/icons-material";
import { useApi, logout, currentUser } from "../api";
import { formatUSD, formatPercent, trend } from "../utils/formatters";
import { useLivePrices, useLiveStatus, useFlash } from "../live";

const NAV = [
  { name: "Dashboard", path: "/", end: true },
  { name: "Orders", path: "/orders" },
  { name: "Holdings", path: "/holdings" },
  { name: "Positions", path: "/positions" },
  { name: "Funds", path: "/funds" },
];

// Free Finnhub plans have no index quotes, so these are the ETFs that track the indices.
const INDICES = [
  { key: "sp500", symbol: "SPY", label: "S&P 500", hint: "via SPY ETF" },
  { key: "dowJones", symbol: "DIA", label: "Dow", hint: "via DIA ETF" },
];

function IndexItem({ label, hint, value, change }) {
  const flash = useFlash(value);
  return (
    <div className="index" title={`${label} ${hint}`}>
      <span className="index-name">{label}</span>
      <span className={`index-value num ${flash}`}>{value ? formatUSD(value) : "—"}</span>
      <span className={`index-change num ${trend(change)}`}>{value ? formatPercent(change) : ""}</span>
    </div>
  );
}

function Indices() {
  const { data } = useApi("/indices");
  const live = useLivePrices(INDICES.map((i) => i.symbol));
  return (
    <div className="indices">
      {INDICES.map(({ key, symbol, label, hint }) => {
        const l = live[symbol];
        const d = data?.[key] || {};
        return <IndexItem key={key} label={label} hint={hint} value={l?.price || d.value} change={l ? l.percent : d.change} />;
      })}
    </div>
  );
}

// "Live" while trades are streaming, otherwise market closed / reconnecting.
function LiveBadge() {
  const { market, connected, streaming } = useLiveStatus();
  if (!connected) return <span className="live-badge off" title="Reconnecting to live prices">● Reconnecting</span>;
  if (streaming) return <span className="live-badge on" title="Prices update in real time">● Live</span>;
  if (market && !market.open) return <span className="live-badge off" title="US market hours: 9:30 AM – 4:00 PM New York">● Market closed</span>;
  return <span className="live-badge delayed" title="Prices refresh every 30 seconds">● Delayed</span>;
}

function Profile() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const user = currentUser();
  const name = user.username || "Trader";

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div className="profile" ref={ref}>
      <button className="profile-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        <span className="avatar">{name.slice(0, 2).toUpperCase()}</span>
        <span className="profile-name">{name}</span>
      </button>
      {open && (
        <div className="profile-menu" role="menu">
          <div className="who">
            <strong>{name}</strong>
            {user.email && <span>{user.email}</span>}
          </div>
          <button className="menu-item danger" role="menuitem" onClick={() => logout()}>
            Log out
          </button>
        </div>
      )}
    </div>
  );
}

// Bottom navigation on phones. "Portfolio" covers Holdings and Positions.
function TabBar() {
  const { pathname } = useLocation();
  const portfolio = pathname.startsWith("/holdings") || pathname.startsWith("/positions");
  return (
    <nav className="tabbar" aria-label="Main">
      <NavLink to="/" end><HomeOutlined />Home</NavLink>
      <NavLink to="/watchlist"><ListAlt />Watchlist</NavLink>
      <NavLink to="/orders"><ReceiptLongOutlined />Orders</NavLink>
      <NavLink to="/holdings" className={portfolio ? "active" : undefined}><PieChartOutline />Portfolio</NavLink>
      <NavLink to="/funds"><AccountBalanceWalletOutlined />Funds</NavLink>
    </nav>
  );
}

export default function TopBar() {
  return (
    <>
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="Dashboard home">
          <img src={`${process.env.PUBLIC_URL}/logo.png`} alt="" />
        </NavLink>
        <Indices />
        <LiveBadge />
        <nav className="nav" aria-label="Main">
          {NAV.map((item) => (
            <NavLink key={item.path} to={item.path} end={item.end}>
              {item.name}
            </NavLink>
          ))}
        </nav>
        <Profile />
      </header>
      <TabBar />
    </>
  );
}
