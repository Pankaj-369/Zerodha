import React, { useContext, useState } from "react";
import GeneralContext from "./GeneralContext";
import { api, useApi, refreshAll, errorText } from "../api";
import { formatUSD } from "../utils/formatters";
import { ErrorNote, Skeleton } from "./ui";

const Funds = () => {
  const { data, loading, error, reload } = useApi("/funds");
  const { notify } = useContext(GeneralContext);
  const [action, setAction] = useState("add");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  const value = Number(amount);
  const valid = Number.isFinite(value) && value > 0;

  const submit = async (e) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      const res = await api.post(`/funds/${action === "add" ? "add" : "withdraw"}`, { amount: value });
      if (res.data.success === false) throw new Error(res.data.message);
      notify(action === "add" ? `Added ${formatUSD(value)}` : `Withdrew ${formatUSD(value)}`, "success");
      setAmount("");
      refreshAll();
    } catch (err) {
      notify(err.message && !err.response ? err.message : errorText(err, "Transaction failed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const row = (label, v, strong) => (
    <div className="kv">
      <span>{label}</span>
      <span style={strong ? { fontSize: "1.05rem" } : undefined}>{loading ? <Skeleton width={90} /> : formatUSD(v)}</span>
    </div>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Funds</h1>
          <p className="page-sub">Your trading balance. This is a demo account, so no real money moves.</p>
        </div>
      </div>

      {error && <ErrorNote message={error} onRetry={reload} />}

      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <section className="card card-pad">
          <h2 className="section-title">Equity</h2>
          {row("Available to trade", data?.availableMargin, true)}
          {row("Invested + held by open orders", data?.usedMargin)}
          {data?.reservedForOrders > 0 && row("  of which held by open buy orders", data.reservedForOrders)}
          {row("Opening balance", data?.openingBalance)}
        </section>

        <section className="card card-pad">
          <div className="segmented" role="tablist">
            <button className={action === "add" ? "active" : ""} onClick={() => setAction("add")} role="tab" aria-selected={action === "add"}>Add funds</button>
            <button className={action === "withdraw" ? "active" : ""} onClick={() => setAction("withdraw")} role="tab" aria-selected={action === "withdraw"}>Withdraw</button>
          </div>
          <form onSubmit={submit}>
            <div className="field">
              <label htmlFor="amount">Amount (USD)</label>
              <input id="amount" className="input" type="number" min="1" step="0.01" inputMode="decimal" placeholder="e.g. 5000" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            {action === "withdraw" && data && valid && value > data.availableMargin && (
              <div className="notice notice-warn">You can withdraw at most {formatUSD(data.availableMargin)}.</div>
            )}
            <button className="btn btn-primary btn-block" disabled={!valid || busy}>
              {busy ? <span className="spinner" /> : action === "add" ? "Add funds" : "Withdraw"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};

export default Funds;
