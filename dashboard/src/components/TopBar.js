import React, { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { HomeOutlined, ListAlt, ReceiptLongOutlined, PieChartOutline, AccountBalanceWalletOutlined } from "@mui/icons-material";
import { useApi, logout, currentUser } from "../api";
import { formatUSD, formatPercent, trend } from "../utils/formatters";

const NAV = [
  { name: "Dashboard", path: "/", end: true },
  { name: "Orders", path: "/orders" },
  { name: "Holdings", path: "/holdings" },
  { name: "Positions", path: "/positions" },
  { name: "Funds", path: "/funds" },
];

// Free Finnhub plans have no index quotes, so these are the ETFs that track the indices.
const INDICES = [
  { key: "sp500", label: "S&P 500", hint: "via SPY ETF" },
  { key: "dowJones", label: "Dow", hint: "via DIA ETF" },
];

function Indices() {
  const { data } = useApi("/indices", { pollMs: 60000 });
  return (
    <div className="indices">
      {INDICES.map(({ key, label, hint }) => {
        const d = data?.[key] || { value: 0, change: 0 };
        return (
          <div className="index" key={key} title={`${label} ${hint}`}>
            <span className="index-name">{label}</span>
            <span className="index-value num">{d.value ? formatUSD(d.value) : "—"}</span>
            <span className={`index-change num ${trend(d.change)}`}>{d.value ? formatPercent(d.change) : ""}</span>
          </div>
        );
      })}
    </div>
  );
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
          <img src="logo.png" alt="" />
        </NavLink>
        <Indices />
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
