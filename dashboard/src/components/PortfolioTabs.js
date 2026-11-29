import React from "react";
import { NavLink } from "react-router-dom";

// Holdings | Positions switcher shown on both pages.
export default function PortfolioTabs() {
  return (
    <div className="tabs" role="tablist">
      <NavLink to="/holdings" role="tab">Holdings</NavLink>
      <NavLink to="/positions" role="tab">Positions</NavLink>
    </div>
  );
}
