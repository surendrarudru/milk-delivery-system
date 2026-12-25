import React, { useState, useEffect } from "react";
import { API_URL } from "./utils/dairyShared";

export default function CustomerLedger({ customer }) {
  const cid = customer?.CustomerID || customer?.customer_id || customer?.id;
  const cname = customer?.CustomerName || customer?.customer_name || "";
  const ccode = customer?.CustomerCode || customer?.customer_code || "";

  const [entries, setEntries] = useState([]);
  const [balances, setBalances] = useState({ OpeningBalance: 0, Milk: 0, VeenaPusa: 0 });
  const [finalizedMonths, setFinalizedMonths] = useState(new Set());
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
      const [ledRes, billRes] = await Promise.all([
        fetch(`${API_URL}/customers/${cid}/ledger`),
        fetch(`${API_URL}/billing/monthly-summary/${selYear}/${selMonth}`).catch(() => null),
      ]);

      if (!ledRes.ok) throw new Error(`HTTP ${ledRes.status}`);
      const data = await ledRes.json();
      const list = Array.isArray(data)
        ? data
        : data.transactions || data.entries || data.ledger || data.items || Object.values(data).find(Array.isArray) || [];
      setEntries(list);
      if (data.balances || data.AccountBalances) {
        setBalances(data.balances || data.AccountBalances);
      }

      const finSet = new Set();
      if (billRes && billRes.ok) {
        const bData = await billRes.json();
        const bList = Array.isArray(bData) ? bData : bData.bills || bData.items || [];
        for (const b of bList) {
          const bCid = b.CustomerID || b.customer_id;
          const st = String(b.BillStatus || b.bill_status || "").trim().toLowerCase();
          const yr = b.BillYear || b.bill_year;
          const mo = b.BillMonth || b.bill_month;
          if (Number(bCid) === Number(cid) && st === "finalized" && yr && mo) {
            finSet.add(`${yr}-${String(mo).padStart(2, "0")}`);
          }
        }
      }
      setFinalizedMonths(finSet);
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

  // Current IST year-month (YYYY-MM)
  const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000);
  const currYm = `${nowIst.getUTCFullYear()}-${String(nowIst.getUTCMonth() + 1).padStart(2, "0")}`;

  const sortedRaw = [...entries].sort((a, b) => {
    const da = String(a.EntryDate || a.entry_date || a.TransactionDate || a.transaction_date || "");
    const db = String(b.EntryDate || b.entry_date || b.TransactionDate || b.transaction_date || "");
    if (da !== db) return da.localeCompare(db);
    return Number(a.LedgerID || a.ledger_id || a.EntryID || a.entry_id || 0) - Number(b.LedgerID || b.ledger_id || b.EntryID || b.entry_id || 0);
  });

  let prevAllBal = 0;
  let settledRunning = 0;
  let unfinalizedRunning = 0;

  const enriched = sortedRaw.map((item, idx) => {
    const desc = item.Description || item.description || "";
    const cat = item.Account || item.account || item.Category || item.category || "Milk";
    const dt = item.EntryDate || item.entry_date || item.TransactionDate || item.transaction_date || "";
    const id = item.LedgerID || item.ledger_id || item.EntryID || item.entry_id || idx;

    let debitVal = 0;
    let creditVal = 0;
    let genericAmt = 0;
    for (const [k, v] of Object.entries(item)) {
      const lk = k.toLowerCase();
      const num = Number(v);
      if (!isNaN(num) && num !== 0) {
        if (lk.includes("debit")) debitVal = Math.abs(num);
        else if (lk.includes("credit")) creditVal = Math.abs(num);
        else if (lk === "amount" || lk === "tx_amount" || lk === "transaction_amount") genericAmt = Math.abs(num);
      }
    }

    const backendRunningRaw = item.RunningBalance ?? item.running_balance ?? item.Balance ?? item.balance;
    const hasBackendRunning = backendRunningRaw !== undefined && backendRunningRaw !== null && !isNaN(Number(backendRunningRaw));
    const backendRunning = hasBackendRunning ? Number(backendRunningRaw) : null;

    const rawType = String(item.EntryType || item.entry_type || item.Type || item.type || "").toUpperCase();
    const descLooksCredit = /payment|received|paid|advance/i.test(desc);
    const balDropped = hasBackendRunning && backendRunning < prevAllBal;

    const isCredit =
      rawType === "CREDIT" ||
      (creditVal > 0 && debitVal === 0) ||
      (!rawType && creditVal === 0 && debitVal === 0 && (descLooksCredit || balDropped));

    const etype = isCredit ? "CREDIT" : "DEBIT";
    let amt = isCredit ? (creditVal || genericAmt) : (debitVal || genericAmt);
    if (amt === 0 && hasBackendRunning) {
      amt = Math.abs(backendRunning - prevAllBal);
    }

    const allBal = hasBackendRunning ? backendRunning : (isCredit ? prevAllBal - amt : prevAllBal + amt);
    prevAllBal = allBal;

    // Detect if this DEBIT is an unfinalized current-month bill
    const dtYm = String(dt).slice(0, 7);
    const mMatch = desc.match(/\b(0?[1-9]|1[0-2])\/(20\d{2})\b/);
    const descYm = mMatch ? `${mMatch[2]}-${mMatch[1].padStart(2, "0")}` : "";
    const targetYm = descYm || dtYm;

    const isMonthlyMilkBill = /milk bill for/i.test(desc) || (cat === "Milk" && !/reversal|old|due|veena/i.test(desc));
    const isCurrVpAddon = cat === "VeenaPusa" && /add-on/i.test(desc);
    const isUnfinalizedCurrent =
      !isCredit &&
      (isMonthlyMilkBill || isCurrVpAddon) &&
      targetYm === currYm &&
      !finalizedMonths.has(currYm);

    if (isUnfinalizedCurrent) {
      unfinalizedRunning += amt;
    } else {
      settledRunning += isCredit ? -amt : amt;
    }

    return {
      id,
      etype,
      amt,
      cat,
      desc: desc || (isCredit ? "Payment Received" : `${cat} Bill`),
      dt,
      isUnfinalizedCurrent,
      closingBal: settledRunning,
    };
  });

  const displayList = [...enriched]
    .reverse()
    .filter((row) => (filterType === "ALL" ? true : row.etype === filterType))
    .filter((row) => (accountFilter === "ALL" ? true : row.cat === accountFilter));

  const creditCount = enriched.filter((r) => r.etype === "CREDIT").length;
  const debitCount = enriched.filter((r) => r.etype === "DEBIT").length;

  return (
    <div style={{ fontFamily: "inherit", color: "#0f172a" }}>
      {/* Top UPI-Style Summary Card (Matches Customer Master Due Status) */}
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
            {settledRunning >= 1
              ? `₹${settledRunning.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} Due`
              : settledRunning <= -1
              ? `₹${Math.abs(settledRunning).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} Advance`
              : "₹0 • All Settled"}
          </div>
          {unfinalizedRunning > 0 && (
            <div
              style={{
                display: "inline-block",
                marginTop: "6px",
                background: "rgba(255,255,255,0.18)",
                padding: "3px 10px",
                borderRadius: "999px",
                fontSize: "12px",
                fontWeight: 600,
              }}
            >
              ⏳ Current Month Running (Not Finalized): ₹{unfinalizedRunning.toLocaleString("en-IN")}
            </div>
          )}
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
            { key: "CREDIT", label: `Payments Received (${creditCount})` },
            { key: "DEBIT", label: `Bills Added (${debitCount})` },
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
                  background: tx.isUnfinalizedCurrent ? "#fffbeb" : "#ffffff",
                  border: tx.isUnfinalizedCurrent ? "1px dashed #f59e0b" : "1px solid #e2e8f0",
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
                      background: isPaid ? "#dcfce7" : tx.isUnfinalizedCurrent ? "#fef3c7" : "#fee2e2",
                      color: isPaid ? "#15803d" : tx.isUnfinalizedCurrent ? "#b45309" : "#b91c1c",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "17px",
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {isPaid ? "↙" : tx.isUnfinalizedCurrent ? "⏳" : "↗"}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {tx.desc}
                    </div>
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px", display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                      {tx.dt && <span>{formatDate(tx.dt)}</span>}
                      {tx.dt && <span>•</span>}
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
                      {tx.isUnfinalizedCurrent && (
                        <span
                          style={{
                            background: "#fef3c7",
                            color: "#92400e",
                            padding: "1px 6px",
                            borderRadius: "4px",
                            fontSize: "11px",
                            fontWeight: 700,
                          }}
                        >
                          Draft / Running
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ textAlign: "right", flexShrink: 0, marginLeft: "10px" }}>
                  <div
                    style={{
                      fontWeight: 800,
                      fontSize: "15px",
                      color: isPaid ? "#15803d" : tx.isUnfinalizedCurrent ? "#b45309" : "#0f172a",
                    }}
                  >
                    {isPaid ? `+ ₹${tx.amt.toLocaleString("en-IN")}` : `- ₹${tx.amt.toLocaleString("en-IN")}`}
                  </div>
                  <div
                    style={{
                      fontSize: "11.5px",
                      fontWeight: 600,
                      marginTop: "2px",
                      color: tx.isUnfinalizedCurrent
                        ? "#b45309"
                        : tx.closingBal >= 1
                        ? "#dc2626"
                        : tx.closingBal <= -1
                        ? "#0369a1"
                        : "#15803d",
                    }}
                  >
                    {tx.isUnfinalizedCurrent
                      ? "Not Finalized Yet"
                      : tx.closingBal >= 1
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
