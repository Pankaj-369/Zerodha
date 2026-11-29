import { Navigate, Route, Routes } from "react-router-dom";

import Funds from "./Funds";
import Holdings from "./Holdings";
import StockAnalytics from "./StockAnalytics";
import Orders from "./Orders";
import Positions from "./Positions";
import Summary from "./Summary";
import WatchList from "./WatchList";
import { GeneralContextProvider } from "./GeneralContext";
import { useMediaQuery } from "../api";

// Desktop: watchlist on the left, page on the right.
// Tablet/phone: the watchlist is its own page (/watchlist), reached from the tab bar.
const Dashboard = () => {
  const wide = useMediaQuery("(min-width: 1024px)");

  return (
    <GeneralContextProvider>
      <div className="layout">
        <aside className="layout-side" aria-label="Watchlist">
          {wide && <WatchList />}
        </aside>
        <main className="layout-main">
          <Routes>
            <Route path="/" element={<Summary />} />
            <Route path="/watchlist" element={wide ? <Navigate to="/" replace /> : <WatchList standalone />} />
            <Route path="/analytics/:symbol" element={<StockAnalytics />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/holdings" element={<Holdings />} />
            <Route path="/positions" element={<Positions />} />
            <Route path="/funds" element={<Funds />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </GeneralContextProvider>
  );
};

export default Dashboard;
