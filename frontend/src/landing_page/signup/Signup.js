import React, { useState } from "react";
import axios from "axios";
import "./auth.css";
import { Link, useNavigate } from "react-router-dom";
import { useSlowHint, errorMessage } from "./serverWake";

const Signup = () => {
  const [formData, setFormData] = useState({ username: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const slowHint = useSlowHint(busy);
  const navigate = useNavigate();
  const backendUrl = process.env.REACT_APP_BACKEND_URL || "http://localhost:3002";

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await axios.post(`${backendUrl}/signup`, formData);
      navigate("/login", { state: { justSignedUp: true } });
    } catch (err) {
      setError(errorMessage(err, "Signup failed. That username or email may already be taken."));
      setBusy(false);
    }
  };

  return (
    <div className="auth-container">
      <h2>Create your account</h2>
      <form onSubmit={handleSignup}>
        <input type="text" name="username" placeholder="Username" value={formData.username} onChange={handleChange} required disabled={busy} autoComplete="username" />
        <input type="email" name="email" placeholder="Email" value={formData.email} onChange={handleChange} required disabled={busy} autoComplete="email" />
        <input type="password" name="password" placeholder="Password" value={formData.password} onChange={handleChange} required disabled={busy} autoComplete="new-password" />
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>
          {busy ? <><span className="auth-spinner" /> Creating account…</> : "Sign up"}
        </button>
        {slowHint && <p className="auth-hint" role="status">{slowHint}</p>}
      </form>
      <p className="auth-switch">
        Already have an account? <Link to="/login">Log in</Link>
      </p>
    </div>
  );
};

export default Signup;
