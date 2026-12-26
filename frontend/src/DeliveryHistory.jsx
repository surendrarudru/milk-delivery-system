import { API_URL } from './utils/dairyShared'
import { useEffect, useState } from 'react'

export default function DeliveryHistory({ customer }) {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [calendarData, setCalendarData] = useState(null)
  const [billRow, setBillRow] = useState(null)
  const [ledgerData, setLedgerData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [statusMsg, setStatusMsg] = useState('')

  const [gridEditMode, setGridEditMode] = useState(false)
  const [gridSession, setGridSession] = useState(
    customer?.EveningDelivery && !customer?.MorningDelivery ? 'Evening' : 'Morning'
  )
  const [gridValues, setGridValues] = useState({})
  const [savingGrid, setSavingGrid] = useState(false)

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ]
  const monthName = monthNames[month - 1]
  const prevMonthIndex = month === 1 ? 11 : month - 2
  const prevYear = month === 1 ? year - 1 : year
  const prevMonthLabel = `${monthNames[prevMonthIndex]} ${prevYear}`
  const daysInMonth = new Date(year, month, 0).getDate()
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay()
  const todayStr = new Date().toLocaleDateString('en-CA')

  async function loadAllHistory() {
    if (!customer?.CustomerID) return
    setLoading(true)
    try {
      const [cRes, bRes, lRes] = await Promise.all([
        fetch(`${API_URL}/customers/${customer.CustomerID}/delivery-calendar/${year}/${month}`),
        fetch(`${API_URL}/billing/monthly-summary/${year}/${month}`),
        fetch(`${API_URL}/customers/${customer.CustomerID}/ledger`)
      ])
      if (cRes.ok) setCalendarData(await cRes.json())
      if (bRes.ok) {
        const bJson = await bRes.json()
        setBillRow((bJson?.Rows || []).find(r => Number(r.CustomerID) === Number(customer.CustomerID)) || null)
      }
      if (lRes.ok) setLedgerData(await lRes.json())
    } catch {} finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setGridEditMode(false)
    loadAllHistory()
  }, [customer?.CustomerID, year, month])

  function loadGridForSession(sess) {
    setGridSession(sess)
    const vals = {}
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const rec = calendarData?.Days?.find(x => x.Date === ds)?.[sess]
      vals[ds] = rec?.DeliveryStatus === 'Delivered' ? Number(rec.MilkQuantity || 0) : 0
    }
    setGridValues(vals)
  }

  function openQuickGridEditor() {
    loadGridForSession(customer?.EveningDelivery && !customer?.MorningDelivery ? 'Evening' : 'Morning')
    setGridEditMode(true)
    setStatusMsg('')
  }

  function stepGridDay(ds, delta) {
    setGridValues(p => ({ ...p, [ds]: Math.max(0, Math.round((Number(p[ds] || 0) + delta) * 100) / 100) }))
  }

  function fillAllGrid(qty) {
    const vals = {}
    for (let d = 1; d <= daysInMonth; d++) {
      vals[`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`] = Number(qty || 0)
    }
    setGridValues(vals)
  }

  async function saveQuickMonthGrid() {
    if (!customer?.CustomerID) return
    setSavingGrid(true)
    setStatusMsg('')
    try {
      const token =
        (typeof safeStorage !== 'undefined' && safeStorage.getItem('milk_admin_token')) ||
        localStorage.getItem('milk_admin_token') ||
        sessionStorage.getItem('milk_admin_token') ||
        ''
      const Days = Object.entries(gridValues).map(([DeliveryDate, MilkQuantity]) => ({
        DeliveryDate,
        MilkQuantity: Number(MilkQuantity || 0)
      }))
      const res = await fetch(`${API_URL}/customers/${customer.CustomerID}/delivery-month-bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Admin-Token': token },
        body: JSON.stringify({ Session: gridSession, Days })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'Month grid save failed')
      setGridEditMode(false)
      setStatusMsg(`Saved ${monthName} ${year} (${gridSession}) full month grid!`)
      await loadAllHistory()
    } catch (err) {
      setStatusMsg(err.message)
    } finally {
      setSavingGrid(false)
    }
  }

  function prevMonth() {
    if (month === 1) {
      setMonth(12)
      setYear(y => y - 1)
    } else {
      setMonth(m => m - 1)
    }
  }

  function nextMonth() {
    if (month === 12) {
      setMonth(1)
      setYear(y => y + 1)
    } else {
      setMonth(m => m + 1)
    }
  }

  let calLitres = 0
  ;(calendarData?.Days || []).forEach(d => {
    if (d.Morning?.DeliveryStatus === 'Delivered') calLitres += Number(d.Morning.MilkQuantity || 0)
    if (d.Evening?.DeliveryStatus === 'Delivered') calLitres += Number(d.Evening.MilkQuantity || 0)
  })

  const txs = Array.isArray(ledgerData?.Transactions) ? ledgerData.Transactions : []
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`

  const rate = Number(customer?.MilkRate || 100)
  const bill = billRow?.Bill || null
  const milkQty = bill ? Number(bill.MilkQuantity ?? calLitres) : calLitres
  const milkAmt = bill ? Number(bill.MilkTotal || 0) : Math.round(calLitres * rate * 100) / 100
  const vpAmt = bill ? Number(bill.VeenaPusaTotal || 0) : 0
  const monthPaid = txs
    .filter(t => Number(t.CreditAmount || 0) > 0 && String(t.TransactionDate || '').startsWith(monthPrefix))
    .reduce((s, t) => s + Number(t.CreditAmount || 0), 0)
  const ab = ledgerData?.AccountBalances || {}
  const rawOverallNet = Number(ab.OpeningBalance || 0) + Number(ab.Milk || 0) + Number(ab.VeenaPusa || 0)
  const isDraftBill = !bill || String(bill.BillStatus || '').toLowerCase() !== 'finalized'
  const currentMonthUnfinalized =
    isDraftBill && year === now.getFullYear() && month === now.getMonth() + 1 ? milkAmt + vpAmt : 0
  const overallNet = Math.round((rawOverallNet - currentMonthUnfinalized) * 100) / 100
  const inferredPrev = Math.max(0, Math.round((rawOverallNet - (milkAmt + vpAmt) + monthPaid) * 100) / 100)
  const prevDue = bill
    ? Math.max(
        Number(bill.PreviousOpeningBalance || 0) +
          Number(bill.PreviousMilkBalance || 0) +
          Number(bill.PreviousVeenaPusaBalance || 0),
        inferredPrev
      )
    : inferredPrev

  const cellStyles = {
    green: { background: '#ecfdf5', border: '1.5px solid #34d399', color: '#065f46', badgeBg: '#10b981', badgeColor: '#fff' },
    yellow: { background: '#fffbeb', border: '1.5px solid #fbbf24', color: '#92400e', badgeBg: '#f59e0b', badgeColor: '#fff' },
    red: { background: '#fef2f2', border: '1.5px solid #f87171', color: '#991b1b', badgeBg: '#ef4444', badgeColor: '#fff' },
    grey: { background: '#f8fafc', border: '1px solid #e2e8f0', color: '#94a3b8', badgeBg: 'transparent', badgeColor: '#94a3b8' }
  }

  const vpByDate = {}
  txs.forEach(ent => {
    const dt = String(ent.TransactionDate || ent.EntryDate || '').slice(0, 10)
    const descLow = String(ent.Description || '').toLowerCase()
    const isVp = (String(ent.AccountType || '').toLowerCase().includes('veena') || descLow.includes('veena')) && !descLow.includes('bill for')
    const isDebit = ent.TransactionType === 'Bill' || String(ent.EntryType || '').toUpperCase() === 'DEBIT'
    const amt = Number(ent.DebitAmount || ent.Amount || 0)
    if (dt.startsWith(monthPrefix) && isVp && isDebit && amt > 0) {
      vpByDate[dt] = (vpByDate[dt] || 0) + amt
    }
  })

  const cells = []
  for (let i = 0; i < firstDayOfWeek; i++) cells.push({ empty: true, key: `e-${i}` })
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const dayObj = calendarData?.Days?.find(x => x.Date === ds)
    let qty = 0
    if (dayObj?.Morning?.DeliveryStatus === 'Delivered') qty += Number(dayObj.Morning.MilkQuantity || 0)
    if (dayObj?.Evening?.DeliveryStatus === 'Delivered') qty += Number(dayObj.Evening.MilkQuantity || 0)
    const vpDayAmt = vpByDate[ds] || 0
    const isFuture = ds > todayStr
    const defQty = Number(customer?.DefaultMilkQuantity || 0)
    let color = 'grey'
    if (!isFuture) color = qty === 0 ? 'red' : defQty > 0 && Math.abs(qty - defQty) > 0.01 ? 'yellow' : 'green'
    cells.push({ day: d, ds, qty, vpDayAmt, color, isFuture, key: ds })
  }

  const gridTotalQty = Object.values(gridValues).reduce((s, v) => s + Number(v || 0), 0)

  return (
    <div className="space-y-4 text-slate-800">
      {/* 1. Executive KPI Strip (4 Mini Cards matching Dashboard) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-xl p-3 border border-slate-200/90 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Delivered Milk</div>
          <div className="text-lg font-extrabold text-sky-700 mt-0.5">{Number(milkQty).toFixed(2)} L</div>
          <div className="text-[10.5px] text-slate-500">
            Default: {Number(customer?.DefaultMilkQuantity || 0).toFixed(1)} L/day
          </div>
        </div>

        <div className="bg-white rounded-xl p-3 border border-slate-200/90 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Milk Rate</div>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5">&#8377;{rate.toFixed(0)}/L</div>
          <div className="text-[10.5px] text-slate-500">
            {customer?.EveningDelivery && !customer?.MorningDelivery
              ? 'Evening Route'
              : customer?.MorningDelivery && customer?.EveningDelivery
              ? 'AM + PM Route'
              : 'Morning Route'}
          </div>
        </div>

        <div className="bg-white rounded-xl p-3 border border-slate-200/90 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{monthName} Bill</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${
                isDraftBill ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {isDraftBill ? 'DRAFT' : 'FINAL'}
            </span>
          </div>
          <div className="text-lg font-extrabold text-slate-900 mt-0.5">
            &#8377;{(milkAmt + vpAmt).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="text-[10.5px] text-slate-500">
            {vpAmt > 0 ? `Incl. ₹${vpAmt.toFixed(0)} Vennapusa` : 'Running milk total'}
          </div>
        </div>

        <div className="bg-white rounded-xl p-3 border border-slate-200/90 shadow-xs">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Account Balance</div>
          <div
            className={`text-lg font-extrabold mt-0.5 ${
              overallNet > 0.01 ? 'text-rose-600' : overallNet < -0.01 ? 'text-sky-700' : 'text-emerald-600'
            }`}
          >
            {overallNet > 0.01
              ? `₹${overallNet.toLocaleString('en-IN', { maximumFractionDigits: 0 })} DUE`
              : overallNet < -0.01
              ? `₹${Math.abs(overallNet).toLocaleString('en-IN', { maximumFractionDigits: 0 })} ADV`
              : 'CLEARED'}
          </div>
          <div className="text-[10.5px] text-slate-500">Matches Customer Card</div>
        </div>
      </div>

      {/* 2. Month Switcher & Quick Grid Editor Action Bar */}
      <div className="bg-white rounded-xl px-4 py-2.5 border border-slate-200/90 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={prevMonth}
            className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-extrabold text-slate-700 cursor-pointer transition"
          >
            &lt;
          </button>
          <span className="text-sm sm:text-base font-extrabold text-slate-900 min-w-[135px] text-center">
            {monthName} {year}
          </span>
          <button
            type="button"
            onClick={nextMonth}
            className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-extrabold text-slate-700 cursor-pointer transition"
          >
            &gt;
          </button>
        </div>

        <button
          type="button"
          onClick={() => (gridEditMode ? setGridEditMode(false) : openQuickGridEditor())}
          className={`px-3.5 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition shadow-xs ${
            gridEditMode
              ? 'bg-slate-700 hover:bg-slate-800 text-white'
              : 'bg-[#0f172a] hover:bg-[#1e293b] text-[#f2c811] border border-slate-800'
          }`}
        >
          {gridEditMode ? '\u2715 Close Grid Editor' : '\u26A1 Quick Month Grid Editor'}
        </button>
      </div>

      {statusMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
          {statusMsg}
        </div>
      )}

      {/* 3. Quick Month Grid Editor (Executive Dark Navy Header) */}
      {gridEditMode && (
        <div className="bg-white border-2 border-[#0b4a8c] rounded-2xl overflow-hidden shadow-md">
          <div
            className="px-4 py-3 text-white flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#f2c811]"
            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)' }}
          >
            <div>
              <div className="text-sm font-extrabold">
                &#x26A1; {monthName} {year} &mdash; Full Month Quick Grid
              </div>
              <div className="text-xs text-sky-200 mt-0.5">
                Total: <strong className="text-white">{gridTotalQty.toFixed(2)} L</strong> &bull; Est. Bill:{' '}
                <strong className="text-[#f2c811]">&#8377;{(gridTotalQty * rate).toFixed(2)}</strong>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => loadGridForSession('Morning')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                  gridSession === 'Morning'
                    ? 'bg-[#f2c811] text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                Morning
              </button>
              <button
                type="button"
                onClick={() => loadGridForSession('Evening')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                  gridSession === 'Evening'
                    ? 'bg-[#f2c811] text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                Evening
              </button>
              <button
                type="button"
                onClick={() => fillAllGrid(customer?.DefaultMilkQuantity || 0.5)}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition"
              >
                Fill All ({customer?.DefaultMilkQuantity || 0.5}L)
              </button>
              <button
                type="button"
                onClick={() => fillAllGrid(0)}
                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer transition"
              >
                All Absent (0L)
              </button>
            </div>
          </div>

          <div className="p-4">
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2 mb-4">
              {Array.from({ length: daysInMonth }, (_, idx) => {
                const day = idx + 1
                const ds = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                const val = Number(gridValues[ds] || 0)
                const wk = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(year, month - 1, day).getDay()]
                return (
                  <div
                    key={ds}
                    style={{
                      background: val > 0 ? '#ecfdf5' : '#fef2f2',
                      border: val > 0 ? '1.5px solid #34d399' : '1.5px solid #f87171'
                    }}
                    className="rounded-xl p-2 text-center"
                  >
                    <div
                      className={`text-[11px] font-extrabold mb-1.5 ${
                        wk === 'Sun' ? 'text-rose-600' : 'text-slate-700'
                      }`}
                    >
                      {String(day).padStart(2, '0')} ({wk})
                    </div>
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => stepGridDay(ds, -0.25)}
                        className="w-6 h-6 rounded-md border border-slate-300 bg-white font-black text-slate-700 cursor-pointer"
                      >
                        &minus;
                      </button>
                      <span
                        onClick={() =>
                          setGridValues(p => ({ ...p, [ds]: val > 0 ? 0 : Number(customer?.DefaultMilkQuantity || 0.5) }))
                        }
                        className={`min-w-[36px] font-extrabold text-xs cursor-pointer ${
                          val > 0 ? 'text-emerald-800' : 'text-rose-800'
                        }`}
                      >
                        {val > 0 ? `${val}L` : '0L'}
                      </span>
                      <button
                        type="button"
                        onClick={() => stepGridDay(ds, 0.25)}
                        className="w-6 h-6 rounded-md border border-slate-300 bg-white font-black text-slate-700 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGridEditMode(false)}
                disabled={savingGrid}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveQuickMonthGrid}
                disabled={savingGrid}
                className="px-5 py-2 rounded-lg bg-[#0b4a8c] hover:bg-[#0f172a] text-white font-extrabold text-xs cursor-pointer transition"
              >
                {savingGrid ? 'Saving Full Month...' : `Save ${monthName} ${year} Grid`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Interactive Delivery Calendar */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs">
        {loading ? (
          <p className="text-center py-8 text-xs font-semibold text-slate-500">Loading calendar...</p>
        ) : (
          <div className="grid grid-cols-7 gap-1.5">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w, i) => (
              <div
                key={w}
                className={`text-center text-[11px] font-extrabold uppercase tracking-wider pb-1.5 ${
                  i === 0 ? 'text-rose-600' : 'text-slate-500'
                }`}
              >
                {w}
              </div>
            ))}
            {cells.map(c => {
              if (c.empty) return <div key={c.key} className="min-h-[54px]" />
              const st = cellStyles[c.color]
              return (
                <div
                  key={c.key}
                  style={{ background: st.background, border: c.vpDayAmt > 0 ? '2px solid #c2410c' : st.border }}
                  title={c.vpDayAmt > 0 ? `Vennapusa taken on ${c.ds}: ₹${c.vpDayAmt}` : undefined}
                  className="rounded-xl py-1.5 px-1 min-h-[60px] flex flex-col items-center justify-between transition relative"
                >
                  <div className="w-full flex items-center justify-between px-1">
                    <span style={{ color: st.color }} className="text-xs font-extrabold">
                      {c.day}
                    </span>
                    {c.vpDayAmt > 0 && (
                      <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded bg-orange-100 border border-orange-300 text-[9px] font-extrabold text-orange-900">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none">
                          <ellipse cx="12" cy="5" rx="5" ry="1.8" fill="#9a3412" />
                          <path d="M8.5 5.5C6.5 8 5 11 5 14.5C5 18.5 8 21 12 21C16 21 19 18.5 19 14.5C19 11 17.5 8 15.5 5.5H8.5Z" fill="#c2410c" />
                          <path d="M6.5 12.5C9.5 13.8 14.5 13.8 17.5 12.5" stroke="#fed7aa" strokeWidth="1.6" strokeLinecap="round" />
                        </svg>
                        {'\u20B9'}{c.vpDayAmt}
                      </span>
                    )}
                  </div>
                  {!c.isFuture ? (
                    <span
                      style={{ background: st.badgeBg, color: st.badgeColor }}
                      className="text-[11px] font-extrabold px-2 py-0.5 rounded-full"
                    >
                      {c.qty > 0 ? `${c.qty}L` : '\u2715'}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400">&mdash;</span>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-4 mt-3.5 pt-3 border-t border-slate-100 text-[11.5px] font-bold text-slate-600">
          <span className="flex items-center gap-1.5">
            <i className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" /> Default Qty
          </span>
          <span className="flex items-center gap-1.5">
            <i className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" /> Absent (0L)
          </span>
          <span className="flex items-center gap-1.5">
            <i className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" /> Qty Changed
          </span>
          <span className="flex items-center gap-1.5 text-orange-800">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
              <ellipse cx="12" cy="5" rx="5" ry="1.8" fill="#9a3412" />
              <path d="M8.5 5.5C6.5 8 5 11 5 14.5C5 18.5 8 21 12 21C16 21 19 18.5 19 14.5C19 11 17.5 8 15.5 5.5H8.5Z" fill="#c2410c" />
              <path d="M6.5 12.5C9.5 13.8 14.5 13.8 17.5 12.5" stroke="#fed7aa" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            Vennapusa (Soil Pot)
          </span>
          <span className="flex items-center gap-1.5">
            <i className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" /> Future Date
          </span>
        </div>
      </div>

      {/* 5. Executive Monthly Bill & Payment Summary Card */}
      <div className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
        <div
          className="px-4 py-3 text-white flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#f2c811]"
          style={{ background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)' }}
        >
          <div>
            <div className="text-sm font-extrabold">
              &#x1F9FE; {monthName} {year} &mdash; Monthly Bill &amp; Payment Summary
            </div>
            <div className="text-xs text-sky-200 mt-0.5">
              {customer?.CustomerName} ({customer?.CustomerCode}) &bull; Milk Rate: &#8377;{rate.toFixed(2)}/L
            </div>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-extrabold ${
              bill?.BillStatus === 'Finalized'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                : 'bg-[#f2c811] text-slate-950'
            }`}
          >
            {bill ? (bill.BillStatus === 'Finalized' ? 'Finalized Bill' : 'Draft Bill') : 'Live Running Month'}
          </span>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Card 1: Previous Month Bill & Payment Status */}
          <div
            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
              overallNet > 0.01
                ? 'bg-rose-50/80 border-rose-200'
                : overallNet < -0.01
                ? 'bg-sky-50/80 border-sky-200'
                : 'bg-emerald-50/80 border-emerald-200'
            }`}
          >
            <div>
              <div className="text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">
                {prevMonthLabel} Bill &amp; Payment Status
              </div>
              <div className="text-xs text-slate-800 mt-1">
                Opening Due: <strong>&#8377;{prevDue.toFixed(2)}</strong>
                {monthPaid > 0 && (
                  <>
                    {' '}
                    &bull; Paid: <strong className="text-emerald-700">&#8377;{monthPaid.toFixed(2)}</strong>
                  </>
                )}
                {vpAmt > 0 && (
                  <>
                    {' '}
                    &bull; Vennapusa: <strong className="text-amber-700">&#8377;{vpAmt.toFixed(2)}</strong>
                  </>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              <div
                className={`inline-block px-2.5 py-1 rounded-full text-xs font-extrabold ${
                  overallNet > 0.01
                    ? 'bg-rose-100 text-rose-700'
                    : overallNet < -0.01
                    ? 'bg-sky-100 text-sky-700'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {overallNet > 0.01
                  ? `\u20B9${overallNet.toFixed(2)} DUE`
                  : overallNet < -0.01
                  ? `\u20B9${Math.abs(overallNet).toFixed(2)} ADV`
                  : 'NO DUE (CLEARED)'}
              </div>
              <div className="text-[10px] text-slate-500 mt-1 font-semibold">Matches Customer Card</div>
            </div>
          </div>

          {/* Card 2: Current Running Month (In-Progress Deliveries) */}
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-3">
            <div>
              <div className="text-[10.5px] font-extrabold text-amber-800 uppercase tracking-wider">
                {monthName} {year} &mdash; {isDraftBill ? 'Running Draft' : 'Finalized Month'}
              </div>
              <div className="text-xs text-amber-950 mt-1">
                Delivered Milk: <strong>{Number(milkQty).toFixed(2)} L</strong> &times; &#8377;{rate}/L
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] font-bold text-amber-800 uppercase">Running Total</div>
              <div className="text-lg font-extrabold text-amber-700">
                &#8377;{(milkAmt + vpAmt).toFixed(2)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}