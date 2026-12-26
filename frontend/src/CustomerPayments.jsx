import { API_URL } from './utils/dairyShared'
import { useEffect, useState } from 'react'

export function parseLedgerBalances(d) {
  if (d?.AccountBalances) {
    const ab = d.AccountBalances
    const opening = Number(ab.OpeningBalance ?? 0)
    const milk = Number(ab.Milk ?? 0)
    const butter = Number(ab.VeenaPusa ?? 0)
    return { opening, milk, butter, total: opening + milk + butter }
  }
  return { opening: 0, milk: 0, butter: 0, total: 0 }
}

export default function CustomerPayments({ customer = null, onPaymentSaved = null }) {
  const todayStr = new Date().toLocaleDateString('en-CA')
  const [customers, setCustomers] = useState([])
  const [custId, setCustId] = useState(customer?.CustomerID ? String(customer.CustomerID) : '')
  const [bal, setBal] = useState({ opening: 0, milk: 0, butter: 0, total: 0 })
  const [fullPaid, setFullPaid] = useState(0)
  const [recentEntries, setRecentEntries] = useState([])
  const [showVp, setShowVp] = useState(true)
  const [form, setForm] = useState({ date: todayStr, amountPaid: '', vpKg: '', addVpBill: '', notes: '' })
  const [msg, setMsg] = useState('')
  const [errMsg, setErrMsg] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch(`${API_URL}/customers-summary`)
      .then(r => (r.ok ? r.json() : []))
      .then(d => setCustomers(d.filter(c => c.IsActive)))
      .catch(() => {})
  }, [])

  async function pickCust(id) {
    setCustId(String(id))
    setMsg('')
    setErrMsg('')
    if (!id) {
      setBal({ opening: 0, milk: 0, butter: 0, total: 0 })
      setFullPaid(0)
      setRecentEntries([])
      return
    }
    try {
      const r = await fetch(`${API_URL}/customers/${id}/ledger`)
      if (r.ok) {
        const data = await r.json()
        setBal(parseLedgerBalances(data))
        const rawTxs = Array.isArray(data?.Transactions) ? data.Transactions : []
        const normalized = rawTxs.map(t => ({
          EntryDate: t.TransactionDate,
          AccountType: t.AccountType,
          Description: t.Description,
          EntryType: t.TransactionType === 'Payment' || Number(t.CreditAmount || 0) > 0 ? 'CREDIT' : 'DEBIT',
          Amount: Number(t.CreditAmount || 0) > 0 ? Number(t.CreditAmount) : Number(t.DebitAmount || 0)
        }))
        const cred = normalized
          .filter(e => e.EntryType === 'CREDIT')
          .reduce((s, e) => s + e.Amount, 0)
        const rev = normalized
          .filter(e => String(e.Description || '').includes('Payment Reversal'))
          .reduce((s, e) => s + e.Amount, 0)
        setFullPaid(Math.max(0, cred - rev))
        setRecentEntries([...normalized].reverse().slice(0, 8))
      }
    } catch {}
  }

  useEffect(() => {
    if (customer?.CustomerID) pickCust(customer.CustomerID)
  }, [customer?.CustomerID])

  const selectedCust = customer || customers.find(c => String(c.CustomerID) === String(custId))
  const vpRate = Number(selectedCust?.VennaPusaRate || 1000)
  const paid = Number(form.amountPaid || 0)
  const vpAdd = Number(form.addVpBill || 0)
  const vpKgNum = Number(form.vpKg || 0)
  const projectedBalance = Math.round((bal.total + vpAdd - paid) * 100) / 100

  function handleVpKgChange(val) {
    const kg = Number(val || 0)
    const calcAmt = kg > 0 ? Math.round(kg * vpRate) : ''
    setForm(f => ({ ...f, vpKg: val, addVpBill: calcAmt === '' ? '' : String(calcAmt) }))
  }

  function handleVpAmtChange(val) {
    const amt = Number(val || 0)
    const calcKg = amt > 0 && vpRate > 0 ? Math.round((amt / vpRate) * 100) / 100 : ''
    setForm(f => ({ ...f, addVpBill: val, vpKg: calcKg === '' ? '' : String(calcKg) }))
  }

  async function handleSave(e) {
    e.preventDefault()
    setMsg('')
    setErrMsg('')
    if (!custId) return setErrMsg('Please select a customer first.')
    if (paid === 0 && vpAdd <= 0)
      return setErrMsg('Enter Amount Paid (or negative to reverse) or Veena Pusa amount.')

    setSaving(true)
    const logs = []
    try {
      if (paid > 0) {
        const opPay = Math.min(paid, Math.max(0, bal.opening))
        const remAfterOp = Math.round((paid - opPay) * 100) / 100
        const vpPay = Math.min(remAfterOp, Math.max(0, bal.butter))
        const milkPay = Math.round((remAfterOp - vpPay) * 100) / 100
        const res = await fetch(`${API_URL}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            CustomerID: Number(custId),
            PaymentDate: form.date,
            PaymentMode: 'Cash',
            OpeningBalanceAmount: opPay,
            MilkAmount: milkPay,
            VeenaPusaAmount: vpPay,
            TotalAmount: paid,
            Notes: form.notes
          })
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          throw new Error(err.detail || 'Payment save failed')
        }
        logs.push(`Paid \u20B9${paid.toFixed(2)}`)
      } else if (paid < 0) {
        const revAmt = Math.abs(paid)
        const noteTxt = form.notes ? `Payment Reversal - ${form.notes}` : 'Payment Reversal'
        const res = await fetch(`${API_URL}/addons/old-due`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            CustomerID: Number(custId),
            EntryDate: form.date,
            AccountType: 'Milk',
            Amount: revAmt,
            Notes: noteTxt
          })
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          throw new Error(err.detail || 'Reversal failed')
        }
        logs.push(`Reversed Payment -\u20B9${revAmt.toFixed(2)}`)
      }

      if (vpAdd > 0) {
        const finalKg =
          vpKgNum > 0 ? vpKgNum : vpRate > 0 ? Math.round((vpAdd / vpRate) * 100) / 100 : 0
        const res = await fetch(`${API_URL}/addons/veenapusa`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            CustomerID: Number(custId),
            EntryDate: form.date,
            QuantityKg: finalKg,
            Amount: vpAdd,
            Notes: form.notes
          })
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          throw new Error(err.detail || 'Veena Pusa save failed')
        }
        logs.push(`Added Vennapusa ${finalKg > 0 ? `(${finalKg} Kg) ` : ''}\u20B9${vpAdd.toFixed(2)}`)
      }

      setMsg(`Saved for ${selectedCust?.CustomerName || 'Customer'}: ${logs.join(' | ')}`)
      setForm(f => ({ ...f, amountPaid: '', vpKg: '', addVpBill: '', notes: '' }))
      await pickCust(custId)
      if (onPaymentSaved) onPaymentSaved()
    } catch (err) {
      setErrMsg(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={customer ? 'space-y-4 text-slate-800' : 'min-h-screen bg-slate-100 text-slate-800 pb-24 font-sans'}>
      <div className={customer ? 'space-y-4' : 'max-w-5xl mx-auto px-2 sm:px-4 pt-2 space-y-4'}>
        {/* Executive Navy + Gold Header */}
        {!customer && (
          <div
            className="rounded-xl shadow-md px-5 py-4 text-white border-b-4 relative"
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)',
              borderBottomColor: '#f2c811'
            }}
          >
            <div className="text-xs font-medium text-sky-200">Collections &amp; Monthly Vennapusa Add-ons</div>
            <h1 style={{ color: '#ffffff', margin: '2px 0 0' }} className="text-lg sm:text-xl font-bold tracking-tight">
              Customer Payments &amp; Vennapusa Entry
            </h1>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
          <div className="bg-slate-900 text-white px-5 py-3 flex items-center justify-between border-b-2 border-[#f2c811]">
            <span className="text-xs sm:text-sm font-extrabold">
              Record Payment or Monthly Vennapusa (Shows Clay Pot on Calendar)
            </span>
            {selectedCust && (
              <span className="px-2.5 py-0.5 rounded-md bg-[#f2c811] text-slate-950 font-mono text-xs font-extrabold">
                {selectedCust.CustomerCode}
              </span>
            )}
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {msg && (
              <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold">
                {msg}
              </div>
            )}
            {errMsg && (
              <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-extrabold">
                {errMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {customer ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Customer</label>
                    <div className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-extrabold text-sm text-slate-900">
                      {customer.CustomerName} ({customer.CustomerCode})
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Select Customer *</label>
                    <select
                      value={custId}
                      onChange={e => pickCust(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b4a8c]"
                    >
                      <option value="">-- Choose Customer --</option>
                      {customers.map(c => (
                        <option key={c.CustomerID} value={c.CustomerID}>
                          {c.CustomerName} {c.ReferenceName ? `(${c.ReferenceName})` : ''} - {c.CustomerCode}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Entry / Delivery Date (Calendar Date)
                  </label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={e => setForm({ ...form, date: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b4a8c]"
                  />
                </div>
              </div>

              {/* Customer Live Balance Strip */}
              {custId && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Previous Due</div>
                    <div className="text-sm font-extrabold text-amber-700 mt-0.5">
                      {'\u20B9'}{Math.max(0, bal.opening).toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Vennapusa Bal</div>
                    <div className="text-sm font-extrabold text-orange-700 mt-0.5">
                      {'\u20B9'}{Math.max(0, bal.butter).toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Total Paid</div>
                    <div className="text-sm font-extrabold text-emerald-700 mt-0.5">
                      {'\u20B9'}{fullPaid.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-500">Net Account</div>
                    <div
                      className={`text-sm font-extrabold mt-0.5 ${
                        bal.total > 0 ? 'text-rose-600' : bal.total < 0 ? 'text-sky-700' : 'text-emerald-600'
                      }`}
                    >
                      {bal.total > 0
                        ? `\u20B9${bal.total.toFixed(2)} DUE`
                        : bal.total < 0
                        ? `\u20B9${Math.abs(bal.total).toFixed(2)} ADV`
                        : '\u20B90.00 CLEARED'}
                    </div>
                  </div>
                </div>
              )}

              {/* Amount Paid Input */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-extrabold text-emerald-800">
                    Amount Paid ({'\u20B9'}){' '}
                    <span className="font-medium text-slate-500">
                      (Use -ve e.g. -500 to reverse wrong payment)
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowVp(!showVp)}
                    className="text-xs font-extrabold text-amber-700 hover:text-amber-800 underline cursor-pointer"
                  >
                    {showVp ? 'Hide Vennapusa Box' : '+ Add Vennapusa Entry'}
                  </button>
                </div>
                <input
                  type="number"
                  step="1"
                  onWheel={e => e.currentTarget.blur()}
                  placeholder="Enter amount received (or negative -500 to undo wrong entry)"
                  value={form.amountPaid}
                  onChange={e => setForm({ ...form, amountPaid: e.target.value })}
                  className={`w-full px-3.5 py-2.5 rounded-xl border-2 text-base font-extrabold focus:outline-none ${
                    paid < 0
                      ? 'border-rose-300 text-rose-700 bg-rose-50/30'
                      : 'border-emerald-300 text-slate-900 bg-white focus:border-[#0b4a8c]'
                  }`}
                />
                {custId && (paid !== 0 || vpAdd > 0) && (
                  <div
                    className={`mt-1.5 text-xs font-extrabold ${
                      projectedBalance > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {projectedBalance > 0
                      ? `Remaining Due after entry: \u20B9${projectedBalance.toFixed(2)}`
                      : projectedBalance < 0
                      ? `Advance Credit after entry: \u20B9${Math.abs(projectedBalance).toFixed(2)}`
                      : 'Account will be 100% Settled (\u20B90.00)'}
                  </div>
                )}
              </div>

              {/* Monthly Vennapusa Entry Box */}
              {showVp && (
                <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-300 space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-1">
                    <span className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                        <ellipse cx="12" cy="5" rx="5" ry="1.8" fill="#9a3412" />
                        <path d="M8.5 5.5C6.5 8 5 11 5 14.5C5 18.5 8 21 12 21C16 21 19 18.5 19 14.5C19 11 17.5 8 15.5 5.5H8.5Z" fill="#c2410c" />
                        <path d="M6.5 12.5C9.5 13.8 14.5 13.8 17.5 12.5" stroke="#fed7aa" strokeWidth="1.4" strokeLinecap="round" />
                      </svg>
                      Add Vennapusa Entry (Marks Clay Soil Pot on Selected Date)
                    </span>
                    <span className="text-[11px] font-bold text-amber-800">Rate: {'\u20B9'}{vpRate}/Kg</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 mb-1">
                        Vennapusa Quantity (Kg)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.05"
                        onWheel={e => e.currentTarget.blur()}
                        placeholder="e.g. 0.5 or 1"
                        value={form.vpKg}
                        onChange={e => handleVpKgChange(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 mb-1">
                        Vennapusa Amount ({'\u20B9'})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        onWheel={e => e.currentTarget.blur()}
                        placeholder="Enter Vennapusa amount"
                        value={form.addVpBill}
                        onChange={e => handleVpAmtChange(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  placeholder="Optional notes (e.g. Cash / PhonePe / 0.5 Kg Vennapusa)..."
                  value={form.notes}
                  onChange={e => setForm({ ...form, notes: e.target.value })}
                  className="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0b4a8c]"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className={`px-6 py-2.5 rounded-xl text-white font-extrabold text-sm cursor-pointer transition shadow-sm ${
                    paid < 0 ? 'bg-rose-600 hover:bg-rose-500' : 'bg-[#0b4a8c] hover:bg-[#0f172a]'
                  }`}
                >
                  {saving ? 'Saving...' : paid < 0 ? 'Reverse Payment' : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Recent Ledger Entries for Selected Customer */}
        {custId && recentEntries.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="bg-slate-800 text-white px-4 py-2.5 text-xs font-extrabold flex items-center justify-between">
              <span>Recent Transactions &amp; Vennapusa Dates ({selectedCust?.CustomerName})</span>
              <span className="text-sky-300">Latest 8 entries</span>
            </div>
            <div className="divide-y divide-slate-100">
              {recentEntries.map((ent, idx) => {
                const isVp = String(ent.AccountType || '').toLowerCase().includes('veena') || String(ent.Description || '').toLowerCase().includes('veena')
                const isCredit = String(ent.EntryType || '').toUpperCase() === 'CREDIT'
                return (
                  <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-500">{String(ent.EntryDate || '').slice(0, 10)}</span>
                      {isVp && (
                        <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 font-extrabold text-[10.5px]">
                          Vennapusa
                        </span>
                      )}
                      <span className="font-semibold text-slate-800">{ent.Description || ent.AccountType}</span>
                    </div>
                    <strong className={isCredit ? 'text-emerald-600' : isVp ? 'text-orange-700' : 'text-slate-900'}>
                      {isCredit ? '-' : '+'}{'\u20B9'}{Number(ent.Amount || 0).toFixed(2)}
                    </strong>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}