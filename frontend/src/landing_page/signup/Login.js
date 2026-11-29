import "./auth.css";
import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import axios from "axios";
import { useSlowHint, errorMessage } from "./serverWake";

const Login = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(""); // "", "login" or "guest"
  const [error, setError] = useState("");
  const slowHint = useSlowHint(!!busy);
  const justSignedUp = useLocation().state?.justSignedUp;
  const backendUrl = process.env.REACT_APP_BACKEND_URL || "http://localhost:3002";
  const baseUrl = process.env.REACT_APP_BASE_URL || "http://localhost:3001";

  const redirectToDashboard = (payload) => {
    localStorage.setItem("token", payload.token);
    localStorage.setItem("user", JSON.stringify(payload.user));
    window.location.href = `${baseUrl}/?token=${payload.token}&user=${encodeURIComponent(
      JSON.stringify(payload.user)
    )}`;
  };

  const run = async (kind, request) => {
    setBusy(kind);
    setError("");
    try {
      const res = await request();
      redirectToDashboard(res.data);
    } catch (err) {
      setError(errorMessage(err, kind === "guest" ? "Guest login failed. Please try again." : "Login failed. Please try again."));
      setBusy("");
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    run("login", () => axios.post(`${backendUrl}/login`, { username, password }));
  };

  const handleGuestLogin = () => run("guest", () => axios.post(`${backendUrl}/login/guest`));

  return (
    <div className="auth-container">
      <h2>Login</h2>
      {justSignedUp && <p className="auth-success" role="status">Account created. Log in to continue.</p>}
      <form onSubmit={handleSubmit}>
        <input type="text" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} required disabled={!!busy} autoComplete="username" />
        <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={!!busy} autoComplete="current-password" />
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button type="submit" disabled={!!busy}>
          {busy === "login" ? <><span className="auth-spinner" /> Signing in…</> : "Login"}
        </button>
        <button type="button" onClick={handleGuestLogin} className="guest-login-btn" disabled={!!busy}>
          {busy === "guest" ? <><span className="auth-spinner" /> Opening demo account…</> : "Continue as Guest"}
        </button>
        {slowHint && <p className="auth-hint" role="status">{slowHint}</p>}
      </form>
      <p className="auth-switch">
        New here? <Link to="/signup">Create an account</Link>
      </p>
    </div>
  );
};

export default Login;
