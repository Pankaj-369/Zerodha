import axios from "axios";
import { useCallback, useEffect, useRef, useState } from "react";

export const backendUrl = process.env.REACT_APP_BACKEND_URL || "http://localhost:3002";
export const loginUrl = process.env.REACT_APP_LOGIN_URL || "http://localhost:3000/login";

// One axios instance for the whole dashboard: adds the login token to every
// request, and sends you back to the login page when the token has expired.
export const api = axios.create({ baseURL: backendUrl, timeout: 90000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err?.response?.status === 401 || err?.response?.status === 403) logout("expired");
    return Promise.reject(err);
  }
);

export function logout(reason) {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  window.location.href = reason ? `${loginUrl}?reason=${reason}` : loginUrl;
}

export function currentUser() {
  try {
    return JSON.parse(localStorage.getItem("user")) || {};
  } catch {
    return {};
  }
}

export function errorText(err, fallback = "Something went wrong. Please try again.") {
  return err?.response?.data?.message || err?.response?.data?.error || fallback;
}

// After an order or a funds change, every page refetches its data.
const REFRESH_EVENT = "dashboard:refresh";
export const refreshAll = () => window.dispatchEvent(new Event(REFRESH_EVENT));

// Loads `path` and keeps it fresh. Returns { data, error, loading, reload }.
// `pollMs` refreshes in the background (prices are cached ~60s on the server).
export function useApi(path, { initial = null, pollMs = 0 } = {}) {
  const [state, setState] = useState({ data: initial, error: "", loading: true });
  const alive = useRef(true);

  const load = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setState((s) => ({ ...s, loading: true, error: "" }));
      try {
        const res = await api.get(path);
        if (alive.current) setState({ data: res.data, error: "", loading: false, headers: res.headers });
      } catch (err) {
        if (alive.current) setState((s) => ({ ...s, error: errorText(err, "Couldn't load data."), loading: false }));
      }
    },
    [path]
  );

  useEffect(() => {
    alive.current = true;
    load();
    const onRefresh = () => load({ quiet: true });
    window.addEventListener(REFRESH_EVENT, onRefresh);
    const timer = pollMs ? setInterval(() => !document.hidden && load({ quiet: true }), pollMs) : null;
    return () => {
      alive.current = false;
      window.removeEventListener(REFRESH_EVENT, onRefresh);
      if (timer) clearInterval(timer);
    };
  }, [load, pollMs]);

  return { ...state, reload: load };
}

// True on screens at least `minWidth` wide; updates when the window is resized.
export function useMediaQuery(query) {
  const get = () => typeof window !== "undefined" && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}
