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

// Stories without a real photo get a small tile with the source's initials,
// in a colour picked from the source name (so Reuters is always the same colour).
const TILE_COLORS = ["#387ed1", "#0f8a4f", "#f2994a", "#9b51e0", "#eb5757", "#2d9cdb", "#6d4c41", "#00897b"];
const KNOWN_SOURCES = {
  reuters: "#f2994a",
  bloomberg: "#1d2129",
  cnbc: "#387ed1",
  marketwatch: "#0f8a4f",
  yahoo: "#7b3fe4",
  "seeking alpha": "#eb5757",
  benzinga: "#2d9cdb",
};
function SourceTile({ source = "" }) {
  const name = source.trim() || "News";
  const initials = name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "N";
  const label = initials.length === 1 ? name.slice(0, 2).toUpperCase() : initials;
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const color = KNOWN_SOURCES[name.toLowerCase()] || TILE_COLORS[hash % TILE_COLORS.length];
  return (
    <span className="news-tile" style={{ background: color }} aria-hidden="true">
      {label}
    </span>
  );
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
                {n.image ? (
                  <img src={n.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = "none")} />
                ) : (
                  <SourceTile source={n.source} />
                )}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
