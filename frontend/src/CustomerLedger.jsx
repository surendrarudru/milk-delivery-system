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

  const nowIst = new Date(Date.now() + 5.5 * 3600 * 1000);
  const currYr = nowIst.getUTCFullYear();
  const currMo = nowIst.getUTCMonth() + 1;
  const currYm = `${currYr}-${String(currMo).padStart(2, "0")}`;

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
        fetch(`${API_URL}/billing/monthly-summary/${currYr}/${currMo}`).catch(() => null),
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
        const bList = Array.isArray(bData) ? bData : bData.Rows || bData.bills || bData.items || [];
        for (const row of bList) {
          const b = row.Bill || row;
          const bCid = row.CustomerID || b.CustomerID || b.customer_id;
          const st = String(b.BillStatus || b.bill_status || "").trim().toLowerCase();
          const yr = b.BillYear || b.bill_year || currYr;
          const mo = b.BillMonth || b.bill_month || currMo;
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

  const sortedRaw = [...entries].sort((a, b) => {
    const da = String(a.EntryDate || a.entry_date || a.TransactionDate || a.transaction_date || "");
    const db = String(b.EntryDate || b.entry_date || b.TransactionDate || b.transaction_date || "");
    if (da !== db) return da.localeCompare(db);
    return (
      Number(a.LedgerID || a.ledger_id || a.EntryID || a.entry_id || 0) -
      Number(b.LedgerID || b.ledger_id || b.EntryID || b.entry_id || 0)
    );
  });

  let prevAllBal = 0;
  let settledRunning = 0;
  let unfinalizedRunning = 0;

  const enriched = sortedRaw.map((item, idx) => {
    const desc = item.Description || item.description || "";
    const cat = item.Account || item.account || item.AccountType || item.Category || item.category || "Milk";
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
    const hasBackendRunning =
      backendRunningRaw !== undefined && backendRunningRaw !== null && !isNaN(Number(backendRunningRaw));
    const backendRunning = hasBackendRunning ? Number(backendRunningRaw) : null;

    const rawType = String(item.EntryType || item.entry_type || item.Type || item.type || "").toUpperCase();
    const descLooksCredit = /payment|received|paid|advance/i.test(desc);
    const balDropped = hasBackendRunning && backendRunning < prevAllBal;

    const isCredit =
      rawType === "CREDIT" ||
      (creditVal > 0 && debitVal === 0) ||
      (!rawType && creditVal === 0 && debitVal === 0 && (descLooksCredit || balDropped));

    const etype = isCredit ? "CREDIT" : "DEBIT";
    let amt = isCredit ? creditVal || genericAmt : debitVal || genericAmt;
    if (amt === 0 && hasBackendRunning) {
      amt = Math.abs(backendRunning - prevAllBal);
    }

    const allBal = hasBackendRunning ? backendRunning : isCredit ? prevAllBal - amt : prevAllBal + amt;
    prevAllBal = allBal;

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
    <div className="space-y-3 text-slate-900">
      {/* Executive Navy + Gold Statement Banner */}
      <div
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)",
          borderBottom: "3px solid #f2c811",
        }}
        className="text-white rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3 shadow-sm"
      >
        <div>
          <div className="text-[11px] font-bold text-sky-200 uppercase tracking-wider">
            Statement &bull; {cname} ({ccode})
          </div>
          <div className="text-2xl font-extrabold mt-0.5 text-white">
            {settledRunning >= 1
              ? `\u20B9${settledRunning.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} Due`
              : settledRunning <= -1
              ? `\u20B9${Math.abs(settledRunning).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })} Advance`
              : "\u20B90 \u2022 All Settled"}
          </div>
          {unfinalizedRunning > 0 && (
            <div className="inline-block mt-1.5 bg-amber-400/20 border border-amber-300/40 text-amber-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">
              Running Month (Unfinalized): {'\u20B9'}{unfinalizedRunning.toLocaleString("en-IN")}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={fetchLedger}
          className="bg-slate-900/75 hover:bg-slate-800 border border-white/20 text-[#f2c811] px-3.5 py-2 rounded-xl font-extrabold text-xs cursor-pointer transition"
        >
          {'\u21BB'} Refresh
        </button>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex gap-1.5 flex-wrap">
          {[
            { key: "ALL", label: `All (${enriched.length})` },
            { key: "CREDIT", label: `Payments Received (${creditCount})` },
            { key: "DEBIT", label: `Bills Added (${debitCount})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterType(tab.key)}
              className={`px-3 py-1 rounded-full text-xs font-extrabold cursor-pointer transition ${
                filterType === tab.key
                  ? "bg-[#0f172a] text-[#f2c811] border border-slate-900"
                  : "bg-white text-slate-600 border border-slate-300 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={accountFilter}
          onChange={(e) => setAccountFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white text-slate-800"
        >
          <option value="ALL">All Accounts</option>
          <option value="Milk">Milk Account</option>
          <option value="VeenaPusa">Veena Pusa</option>
          <option value="OpeningBalance">Opening Balance</option>
        </select>
      </div>

      {/* Transaction Feed */}
      {loading ? (
        <div className="p-6 text-center text-xs font-semibold text-slate-500">Loading transaction history...</div>
      ) : errMsg ? (
        <div className="p-4 text-center text-xs font-bold text-rose-700 bg-rose-50 rounded-xl">{errMsg}</div>
      ) : displayList.length === 0 ? (
        <div className="p-6 text-center text-xs font-semibold text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
          No transactions found for this filter.
        </div>
      ) : (
        <div className="flex flex-col gap-2 max-h-[380px] overflow-y-auto pr-1">
          {displayList.map((tx, idx) => {
            const isPaid = tx.etype === "CREDIT";
            return (
              <div
                key={tx.id || idx}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                  tx.isUnfinalizedCurrent
                    ? "bg-amber-50/70 border-dashed border-amber-400"
                    : "bg-white border-slate-200"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-black shrink-0 ${
                      isPaid
                        ? "bg-emerald-100 text-emerald-700"
                        : tx.isUnfinalizedCurrent
                        ? "bg-amber-100 text-amber-700"
                        : "bg-rose-100 text-rose-700"
                    }`}
                  >
                    {isPaid ? "\u2199" : tx.isUnfinalizedCurrent ? "\u23F3" : "\u2197"}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs sm:text-sm text-slate-900 truncate">{tx.desc}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                      {tx.dt && <span>{formatDate(tx.dt)}</span>}
                      {tx.dt && <span>&bull;</span>}
                      <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[10.5px] font-bold text-slate-700">
                        {tx.cat === "VeenaPusa" ? "Veena Pusa" : tx.cat === "OpeningBalance" ? "Opening" : "Milk"}
                      </span>
                      {tx.isUnfinalizedCurrent && (
                        <span className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded text-[10px] font-extrabold">
                          Draft / Running
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 ml-2">
                  <div
                    className={`font-extrabold text-sm ${
                      isPaid ? "text-emerald-600" : tx.isUnfinalizedCurrent ? "text-amber-700" : "text-slate-900"
                    }`}
                  >
                    {isPaid ? `+ \u20B9${tx.amt.toLocaleString("en-IN")}` : `- \u20B9${tx.amt.toLocaleString("en-IN")}`}
                  </div>
                  <div
                    className={`text-[11px] font-bold mt-0.5 ${
                      tx.isUnfinalizedCurrent
                        ? "text-amber-700"
                        : tx.closingBal >= 1
                        ? "text-rose-600"
                        : tx.closingBal <= -1
                        ? "text-sky-700"
                        : "text-emerald-600"
                    }`}
                  >
                    {tx.isUnfinalizedCurrent
                      ? "Not Finalized Yet"
                      : tx.closingBal >= 1
                      ? `Bal: \u20B9${tx.closingBal.toLocaleString("en-IN")} Due`
                      : tx.closingBal <= -1
                      ? `Bal: \u20B9${Math.abs(tx.closingBal).toLocaleString("en-IN")} Adv`
                      : "Settled \u20B90"}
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