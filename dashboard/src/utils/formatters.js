const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatUSD = (value = 0) => {
  const numeric = Number(value);
  return usdFormatter.format(Number.isFinite(numeric) ? numeric : 0);
};

// "+$12.30" / "-$4.00"
export const formatSignedUSD = (value = 0) => {
  const n = Number(value) || 0;
  return `${n > 0 ? "+" : n < 0 ? "-" : ""}${formatUSD(Math.abs(n))}`;
};

// "+1.25%" / "-0.40%"
export const formatPercent = (value = 0) => {
  const n = Number(value) || 0;
  return `${n > 0 ? "+" : ""}${n.toFixed(2)}%`;
};

// CSS class for a number: "up", "down" or "" for zero.
export const trend = (value) => {
  const n = Number(String(value).replace("%", "")) || 0;
  return n > 0 ? "up" : n < 0 ? "down" : "";
};
