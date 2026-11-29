import React, { useEffect } from "react";

// Modal on desktop, bottom sheet on phones. Closes on Escape or backdrop click.
export function Sheet({ onClose, children, labelledBy }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        {children}
      </div>
    </div>
  );
}

export function Empty({ icon, title, text, action }) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ width = "100%", height = 14, style }) {
  return <span className="skeleton" style={{ width, height, ...style }} />;
}

// Placeholder table rows while data loads.
export function SkeletonRows({ rows = 4, cols = 6 }) {
  return Array.from({ length: rows }).map((_, r) => (
    <tr key={r}>
      {Array.from({ length: cols }).map((__, c) => (
        <td key={c} data-label="">
          <Skeleton width={c === 0 ? "70%" : "60%"} style={{ marginLeft: c === 0 ? 0 : "auto" }} />
        </td>
      ))}
    </tr>
  ));
}

export function ErrorNote({ message, onRetry }) {
  return (
    <div className="notice notice-error" role="alert">
      {message}{" "}
      {onRetry && (
        <button className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }} onClick={() => onRetry()}>
          Retry
        </button>
      )}
    </div>
  );
}
