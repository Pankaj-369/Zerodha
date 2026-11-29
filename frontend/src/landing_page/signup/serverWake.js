import { useEffect, useState } from "react";

// The backend runs on Render's free plan, which sleeps after ~15 minutes idle and
// takes 30-60 seconds to wake. We ping it as soon as any page of the site opens,
// so it is usually awake by the time someone clicks "Login".
const backendUrl = process.env.REACT_APP_BACKEND_URL || "http://localhost:3002";
let wakePromise = null;

export function wakeServer() {
  if (!wakePromise) {
    wakePromise = fetch(`${backendUrl}/health`, { cache: "no-store" }).catch(() => {});
  }
  return wakePromise;
}

// While a request is running, returns a friendly hint once it has taken longer than usual.
export function useSlowHint(busy, afterMs = 4000) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return undefined;
    }
    const t = setTimeout(() => setSlow(true), afterMs);
    return () => clearTimeout(t);
  }, [busy, afterMs]);
  return slow ? "Waking up the server. On free hosting this can take up to a minute, hang tight…" : "";
}

// Turns an axios error into a readable message.
export function errorMessage(err, fallback) {
  if (err?.response?.data?.message) return err.response.data.message;
  if (err?.code === "ERR_NETWORK") return "Can't reach the server. Please check your connection and try again.";
  return fallback;
}
