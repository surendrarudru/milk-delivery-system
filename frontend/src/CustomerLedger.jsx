import React, { useState, useEffect } from "react";

const API_BASE =
  import.meta.env.VITE_API_URL ||
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://127.0.0.1:8000"
    : "https://onrender.com");

export default function CustomerLedger({ customer }) {
  const cid = customer?.CustomerID || customer?.customer_id || customer?.id;
  const cname = customer?.CustomerName || customer?.customer_name || "";
  const ccode = customer?.CustomerCode || customer?.customer_code || "";

  const [entries, setEntries] = useState([]);
  const [balances, setBalances] = useState({ OpeningBalance: 0, Milk: 0, VeenaPusa: 0 });
  const [filterType, setFilterType] = useState("ALL");
  const [accountFilter, setAccountFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState("");

  const fetchLedger = async () => {
    if (!cid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrMsg("");
    try {
      const res = await fetch(`${API_BASE}/customers/${cid}/ledger`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const list = Array.isArray(data)
        ? data
        : data.transactions || data.entries || data.ledger || data.items || Object.values(data).find(Array.isArray) || [];
      setEntries(list);
      if (data.balances) setBalances(data.balances);
    } catch (e) {
      console.error("Ledger load error:", e);
      setErrMsg("Could not load ledger entries. Please tap Refresh.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLedger();
  }, [cid]);

  const formatDate = (raw) => {
    if (!raw) return "";
    const d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  // Sort chronologically by entry_date & ledger_id, compute running balance, then reverse for UPI-style newest-first feed
  const chrono = [...entries].sort((a, b) => {
    const da = String(a.entry_date || a.EntryDate || "");
    const db = String(b.entry_date || b.EntryDate || "");
    if (da !== db) return da.localeCompare(db);
    return (a.ledger_id || a.EntryID || 0) - (b.ledger_id || b.EntryID || 0);
  });

  let running = 0;
  const enriched = chrono.map((item) => {
    const etype = String(item.entry_type || item.EntryType || "").toUpperCase();
    const amt = Number(item.amount ?? item.Amount ?? item.debit ?? item.credit ?? 0);
    const cat = item.category || item.Category || "Milk";
    const desc = item.description || item.Description || (etype === "CREDIT" ? "Payment Received" : `${cat} Bill`);
    const dt = item.entry_date || item.EntryDate;

    if (etype === "DEBIT") running += amt;
    else running -= amt;

    return {
      id: item.ledger_id || item.EntryID,
      etype,
      amt,
      cat,
      desc,
      dt,
      closingBal: item.running_balance !== undefined ? Number(item.running_balance) : running,
    };
  });

  const displayList = [...enriched]
    .reverse()
    .filter((row) => (filterType === "ALL" ? true : row.etype === filterType))
    .filter((row) => (accountFilter === "ALL" ? true : row.cat === accountFilter));

  const netBalance = enriched.length > 0
    ? enriched[enriched.length - 1].closingBal
    : (Number(balances.OpeningBalance || 0) + Number(balances.Milk || 0) + Number(balances.VeenaPusa || 0));

  return (
    <div style={{ fontFamily: "inherit", color: "#0f172a" }}>
      {/* Top UPI-Style Summary Card */}
      <div
        style={{
          background: "linear-gradient(135deg, #065f46 0%, #047857 100%)",
          color: "#fff",
          borderRadius: "14px",
          padding: "16px 18px",
          marginBottom: "14px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <div style={{ fontSize: "12px", opacity: 0.85, textTransform: "uppercase", letterSpacing: "0.5px" }}>
            Statement • {cname} ({ccode})
          </div>
          <div style={{ fontSize: "24px", fontWeight: 800, marginTop: "4px" }}>
            {netBalance >= 1
              ? `₹${netBalance.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} Due`
              : netBalance <= -1
              ? `₹${Math.abs(netBalance).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} Advance`
              : "₹0 • All Settled"}
          </div>
        </div>

        <button
          onClick={fetchLedger}
          style={{
            background: "rgba(255,255,255,0.18)",
            border: "1px solid rgba(255,255,255,0.35)",
            color: "#fff",
            padding: "7px 14px",
            borderRadius: "8px",
            fontWeight: 600,
            cursor: "pointer",
            fontSize: "13px",
          }}
        >
          ↻ Refresh
        </button>
      </div>

      {/* Filter Tabs */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {[
            { key: "ALL", label: `All (${enriched.length})` },
            { key: "CREDIT", label: "Payments Received" },
            { key: "DEBIT", label: "Bills Added" },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setFilterType(tab.key)}
              style={{
                padding: "6px 12px",
                borderRadius: "999px",
                border: filterType === tab.key ? "1.5px solid #047857" : "1px solid #cbd5e1",
                background: filterType === tab.key ? "#ecfdf5" : "#fff",
                color: filterType === tab.key ? "#065f46" : "#475569",
                fontWeight: 600,
                fontSize: "12.5px",
                cursor: "pointer",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={accountFilter}
          onChange={(e) => setAccountFilter(e.target.value)}
          style={{
            padding: "6px 10px",
            borderRadius: "8px",
            border: "1px solid #cbd5e1",
            fontSize: "12.5px",
            background: "#fff",
          }}
        >
          <option value="ALL">All Accounts</option>
          <option value="Milk">Milk Account</option>
          <option value="VeenaPusa">Veena Pusa</option>
          <option value="OpeningBalance">Opening Balance</option>
        </select>
      </div>

      {/* UPI Transaction Feed */}
      {loading ? (
        <div style={{ padding: "24px", textAlign: "center", color: "#64748b" }}>Loading transaction history...</div>
      ) : errMsg ? (
        <div style={{ padding: "16px", textAlign: "center", color: "#b91c1c", background: "#fef2f2", borderRadius: "10px" }}>{errMsg}</div>
      ) : displayList.length === 0 ? (
        <div style={{ padding: "24px", textAlign: "center", color: "#64748b", background: "#f8fafc", borderRadius: "12px" }}>
          No transactions found for this filter.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "380px", overflowY: "auto", paddingRight: "2px" }}>
          {displayList.map((tx, idx) => {
            const isPaid = tx.etype === "CREDIT";
            return (
              <div
                key={tx.id || idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "12px 14px",
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                  boxShadow: "0 1px 2px rgba(15,23,42,0.03)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                  <div
                    style={{
                      width: "38px",
                      height: "38px",
                      borderRadius: "50%",
                      background: isPaid ? "#dcfce7" : "#fef3c7",
                      color: isPaid ? "#15803d" : "#b45309",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "17px",
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {isPaid ? "↙" : "↗"}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {tx.desc}
                    </div>
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px", display: "flex", gap: "6px", alignItems: "center" }}>
                      <span>{formatDate(tx.dt)}</span>
                      <span>•</span>
                      <span
                        style={{
                          background: "#f1f5f9",
                          padding: "1px 6px",
                          borderRadius: "4px",
                          fontSize: "11px",
                          fontWeight: 600,
                          color: "#334155",
                        }}
                      >
                        {tx.cat === "VeenaPusa" ? "Veena Pusa" : tx.cat === "OpeningBalance" ? "Opening" : "Milk"}
                      </span>
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: "right", flexShrink: 0, marginLeft: "10px" }}>
                  <div
                    style={{
                      fontWeight: 800,
                      fontSize: "15px",
                      color: isPaid ? "#15803d" : "#0f172a",
                    }}
                  >
                    {isPaid ? `+ ₹${tx.amt.toLocaleString("en-IN")}` : `- ₹${tx.amt.toLocaleString("en-IN")}`}
                  </div>
                  <div
                    style={{
                      fontSize: "11.5px",
                      fontWeight: 600,
                      marginTop: "2px",
                      color: tx.closingBal >= 1 ? "#dc2626" : tx.closingBal <= -1 ? "#0369a1" : "#15803d",
                    }}
                  >
                    {tx.closingBal >= 1
                      ? `Bal: ₹${tx.closingBal.toLocaleString("en-IN")} Due`
                      : tx.closingBal <= -1
                      ? `Bal: ₹${Math.abs(tx.closingBal).toLocaleString("en-IN")} Adv`
                      : "Settled ₹0"}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
