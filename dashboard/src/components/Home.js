import React, { useState } from "react";
import Dashboard from "./Dashboard";
import TopBar from "./TopBar";
import PrivateRoute from "./PrivateRoute";
import { LivePriceProvider } from "../live";

// The login page sends the token in the URL (?token=...&user=...).
// Save it, then remove it from the address bar so it isn't left in history.
function takeTokenFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token");
  const user = params.get("user");
  if (!token || !user) return false;
  localStorage.setItem("token", token);
  localStorage.setItem("user", user);
  window.history.replaceState(null, "", window.location.pathname);
  return true;
}

const Home = () => {
  useState(takeTokenFromUrl); // runs once, before the first render

  return (
    <PrivateRoute>
      <LivePriceProvider>
        <div className="app">
          <TopBar />
          <Dashboard />
        </div>
      </LivePriceProvider>
    </PrivateRoute>
  );
};

export default Home;
