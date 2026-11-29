import React from "react";
import { NewspaperOutlined } from "@mui/icons-material";
import { useApi } from "../api";
import { Skeleton } from "./ui";

function timeAgo(ms) {
  if (!ms) return "";
  const mins = Math.round((Date.now() - ms) / 60000);
  if (mins < 60) return `${Math.max(mins, 1)}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

// Market news (or one company's news when `symbol` is given). Opens articles in a new tab.
export default function News({ symbol, limit = 8, title }) {
  const { data, loading, error } = useApi(symbol ? `/news?symbol=${encodeURIComponent(symbol)}` : "/news", { initial: [], pollMs: 10 * 60 * 1000 });
  const items = (data || []).slice(0, limit);

  return (
    <section className="card card-pad news">
      <div className="card-head">
        <h2 className="section-title" style={{ margin: 0 }}>{title || (symbol ? `${symbol} news` : "Market news")}</h2>
        <NewspaperOutlined fontSize="small" style={{ color: "var(--muted)" }} />
      </div>

      {loading && !items.length ? (
        <div style={{ display: "grid", gap: 14 }}>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} style={{ display: "grid", gap: 6 }}><Skeleton width="90%" /><Skeleton width="60%" height={10} /></div>
          ))}
        </div>
      ) : error && !items.length ? (
        <p className="muted">News is unavailable right now.</p>
      ) : !items.length ? (
        <p className="muted">No recent news{symbol ? ` for ${symbol}` : ""}.</p>
      ) : (
        <ul className="news-list">
          {items.map((n) => (
            <li key={n.id || n.url}>
              <a href={n.url} target="_blank" rel="noopener noreferrer" className="news-item">
                <div className="news-text">
                  <strong>{n.headline}</strong>
                  <span className="news-meta">{n.source}{n.datetime ? ` · ${timeAgo(n.datetime)}` : ""}</span>
                </div>
                {n.image && <img src={n.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = "none")} />}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
