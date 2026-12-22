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
  const [gridSession, setGridSession] = useState(customer?.EveningDelivery && !customer?.MorningDelivery ? 'Evening' : 'Morning')
  const [gridValues, setGridValues] = useState({})
  const [savingGrid, setSavingGrid] = useState(false)

  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  const monthName = monthNames[month - 1]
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
    } catch {} finally { setLoading(false) }
  }

  useEffect(() => { setGridEditMode(false); loadAllHistory() }, [customer?.CustomerID, year, month])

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
    setGridEditMode(true); setStatusMsg('')
  }

  function stepGridDay(ds, delta) {
    setGridValues(p => ({ ...p, [ds]: Math.max(0, Math.round((Number(p[ds] || 0) + delta) * 100) / 100) }))
  }

  function fillAllGrid(qty) {
    const vals = {}
    for (let d = 1; d <= daysInMonth; d++) vals[`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`] = Number(qty || 0)
    setGridValues(vals)
  }

  async function saveQuickMonthGrid() {
    if (!customer?.CustomerID) return
    setSavingGrid(true); setStatusMsg('')
    try {
      const Days = Object.entries(gridValues).map(([DeliveryDate, MilkQuantity]) => ({ DeliveryDate, MilkQuantity: Number(MilkQuantity || 0) }))
      const res = await fetch(`${API_URL}/customers/${customer.CustomerID}/delivery-month-bulk`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ Session: gridSession, Days })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'Month grid save failed')
      setGridEditMode(false); setStatusMsg(`Saved ${monthName} ${year} (${gridSession}) full month grid!`)
      await loadAllHistory()
    } catch (err) { setStatusMsg(err.message) } finally { setSavingGrid(false) }
  }
  function prevMonth() { if (month === 1) { setMonth(12); setYear(y => y - 1) } else setMonth(m => m - 1) }
  function nextMonth() { if (month === 12) { setMonth(1); setYear(y => y + 1) } else setMonth(m => m + 1) }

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
  const monthPaid = txs.filter(t => Number(t.CreditAmount || 0) > 0 && String(t.TransactionDate || '').startsWith(monthPrefix)).reduce((s, t) => s + Number(t.CreditAmount || 0), 0)
  const totalPaidAll = txs.filter(t => Number(t.CreditAmount || 0) > 0).reduce((s, t) => s + Number(t.CreditAmount || 0), 0)
  const ab = ledgerData?.AccountBalances || {}
  const rawOverallNet = Number(ab.OpeningBalance || 0) + Number(ab.Milk || 0) + Number(ab.VeenaPusa || 0)
  const isDraftBill = !bill || String(bill.BillStatus || '').toLowerCase() !== 'finalized'
  const currentMonthUnfinalized = (isDraftBill && year === now.getFullYear() && month === (now.getMonth() + 1)) ? (milkAmt + vpAmt) : 0
  const overallNet = Math.round((rawOverallNet - currentMonthUnfinalized) * 100) / 100
  const inferredPrev = Math.max(0, Math.round((rawOverallNet - (milkAmt + vpAmt) + monthPaid) * 100) / 100)
  const prevDue = bill ? Math.max(Number(bill.PreviousOpeningBalance || 0) + Number(bill.PreviousMilkBalance || 0) + Number(bill.PreviousVeenaPusaBalance || 0), inferredPrev) : inferredPrev
  const monthNetDue = Math.max(0, Math.round((milkAmt + vpAmt + prevDue - monthPaid) * 100) / 100)

  const cellStyles = {
    green: { background: '#dcfce7', border: '1.5px solid #4ade80', color: '#14532d', badgeBg: '#16a34a', badgeColor: '#fff' },
    yellow: { background: '#fef9c3', border: '1.5px solid #facc15', color: '#713f12', badgeBg: '#ca8a04', badgeColor: '#fff' },
    red: { background: '#fee2e2', border: '1.5px solid #f87171', color: '#7f1d1d', badgeBg: '#dc2626', badgeColor: '#fff' },
    grey: { background: '#f8fafc', border: '1px solid #e2e8f0', color: '#94a3b8', badgeBg: 'transparent', badgeColor: '#94a3b8' }
  }

  const cells = []
  for (let i = 0; i < firstDayOfWeek; i++) cells.push({ empty: true, key: `e-${i}` })
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    const dayObj = calendarData?.Days?.find(x => x.Date === ds)
    let qty = 0
    if (dayObj?.Morning?.DeliveryStatus === 'Delivered') qty += Number(dayObj.Morning.MilkQuantity || 0)
    if (dayObj?.Evening?.DeliveryStatus === 'Delivered') qty += Number(dayObj.Evening.MilkQuantity || 0)
    const isFuture = ds > todayStr
    const defQty = Number(customer?.DefaultMilkQuantity || 0)
    let color = 'grey'
    if (!isFuture) color = qty === 0 ? 'red' : (defQty > 0 && Math.abs(qty - defQty) > 0.01 ? 'yellow' : 'green')
    cells.push({ day: d, ds, qty, color, isFuture, key: ds })
  }
  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h3 style={{ margin: 0 }}>Delivery History</h3>
          <div style={{ fontSize: '13px', color: '#64748b', marginTop: '2px' }}><strong>{customer?.CustomerName}</strong> &bull; Code: {customer?.CustomerCode}</div>
        </div>
        <button type="button" onClick={() => (gridEditMode ? setGridEditMode(false) : openQuickGridEditor())} style={{ padding: '9px 15px', borderRadius: '9px', border: 'none', fontWeight: 700, cursor: 'pointer', background: gridEditMode ? '#64748b' : '#0f766e', color: '#fff' }}>
          {gridEditMode ? '\u2715 Close Grid Editor' : '\u26A1 Quick Month Grid Editor'}
        </button>
      </div>

      {statusMsg && <div style={{ padding: '10px 14px', background: '#dcfce7', color: '#15803d', borderRadius: '8px', fontWeight: 700 }}>{statusMsg}</div>}

      {gridEditMode && (
        <div style={{ background: '#f8fafc', border: '2px solid #0f766e', borderRadius: '14px', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
            <div>
              <strong style={{ fontSize: '16px', color: '#0f4c2e' }}>&#x26A1; {monthName} {year} &mdash; Full Month Quick Grid</strong>
              <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '2px' }}>
                Total: <strong>{Object.values(gridValues).reduce((s, v) => s + Number(v || 0), 0).toFixed(2)} L</strong> &bull; Est. Bill: <strong>&#8377;{(Object.values(gridValues).reduce((s, v) => s + Number(v || 0), 0) * rate).toFixed(2)}</strong>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => loadGridForSession('Morning')} style={{ padding: '7px 12px', borderRadius: '7px', border: '1px solid #cbd5e1', fontWeight: 700, cursor: 'pointer', background: gridSession === 'Morning' ? '#fef3c7' : '#fff', color: '#92400e' }}>Morning</button>
              <button type="button" onClick={() => loadGridForSession('Evening')} style={{ padding: '7px 12px', borderRadius: '7px', border: '1px solid #cbd5e1', fontWeight: 700, cursor: 'pointer', background: gridSession === 'Evening' ? '#e0e7ff' : '#fff', color: '#3730a3' }}>Evening</button>
              <button type="button" onClick={() => fillAllGrid(customer?.DefaultMilkQuantity || 0.5)} style={{ padding: '7px 12px', borderRadius: '7px', border: 'none', fontWeight: 700, cursor: 'pointer', background: '#16a34a', color: '#fff' }}>Fill All ({customer?.DefaultMilkQuantity || 0.5}L)</button>
              <button type="button" onClick={() => fillAllGrid(0)} style={{ padding: '7px 12px', borderRadius: '7px', border: 'none', fontWeight: 700, cursor: 'pointer', background: '#dc2626', color: '#fff' }}>All Absent (0L)</button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: '8px', marginBottom: '14px' }}>
            {Array.from({ length: daysInMonth }, (_, idx) => {
              const day = idx + 1
              const ds = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
              const val = Number(gridValues[ds] || 0)
              const wk = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(year, month - 1, day).getDay()]
              return (
                <div key={ds} style={{ background: val > 0 ? '#dcfce7' : '#fee2e2', border: val > 0 ? '1.5px solid #4ade80' : '1.5px solid #f87171', borderRadius: '10px', padding: '8px', textAlign: 'center' }}>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: wk === 'Sun' ? '#b91c1c' : '#1e293b', marginBottom: '5px' }}>{String(day).padStart(2, '0')} ({wk})</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                    <button type="button" onClick={() => stepGridDay(ds, -0.25)} style={{ width: '26px', height: '26px', borderRadius: '6px', border: '1px solid #94a3b8', background: '#fff', fontWeight: 900, cursor: 'pointer' }}>&minus;</button>
                    <span onClick={() => setGridValues(p => ({ ...p, [ds]: val > 0 ? 0 : Number(customer?.DefaultMilkQuantity || 0.5) }))} style={{ minWidth: '40px', fontWeight: 900, fontSize: '13px', color: val > 0 ? '#14532d' : '#991b1b', cursor: 'pointer' }}>{val > 0 ? `${val}L` : '0L'}</span>
                    <button type="button" onClick={() => stepGridDay(ds, 0.25)} style={{ width: '26px', height: '26px', borderRadius: '6px', border: '1px solid #94a3b8', background: '#fff', fontWeight: 900, cursor: 'pointer' }}>+</button>
                  </div>
                </div>
              )
            })}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button type="button" onClick={() => setGridEditMode(false)} disabled={savingGrid} style={{ padding: '10px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
            <button type="button" onClick={saveQuickMonthGrid} disabled={savingGrid} style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: '#0f766e', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>{savingGrid ? 'Saving Full Month...' : `Save ${monthName} ${year} Grid`}</button>
          </div>
        </div>
      )}

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <button type="button" onClick={prevMonth} style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', fontWeight: 800, cursor: 'pointer' }}>&lt;</button>
          <span style={{ fontSize: '17px', fontWeight: 800, color: '#0f172a' }}>{monthName} {year}</span>
          <button type="button" onClick={nextMonth} style={{ padding: '6px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', fontWeight: 800, cursor: 'pointer' }}>&gt;</button>
        </div>
        {loading ? <p style={{ textAlign: 'center', padding: '18px' }}>Loading calendar...</p> : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px' }}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w, i) => (
              <div key={w} style={{ textAlign: 'center', fontSize: '12px', fontWeight: 800, color: i === 0 ? '#dc2626' : '#475569', paddingBottom: '4px' }}>{w}</div>
            ))}
            {cells.map(c => {
              if (c.empty) return <div key={c.key} style={{ minHeight: '56px' }} />
              const st = cellStyles[c.color]
              return (
                <div key={c.key} style={{ background: st.background, border: st.border, borderRadius: '10px', padding: '6px 4px', minHeight: '58px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '12px', fontWeight: 800, color: st.color }}>{c.day}</span>
                  {!c.isFuture ? (
                    <span style={{ fontSize: '11.5px', fontWeight: 800, padding: '2px 7px', borderRadius: '999px', background: st.badgeBg, color: st.badgeColor }}>
                      {c.qty > 0 ? `${c.qty}L` : '\u2715'}
                    </span>
                  ) : (
                    <span style={{ fontSize: '11px', color: '#94a3b8' }}>&mdash;</span>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '14px', fontSize: '12px', fontWeight: 700, color: '#475569' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><i style={{ width: '11px', height: '11px', borderRadius: '3px', background: '#4ade80', display: 'inline-block' }} /> Default Qty</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><i style={{ width: '11px', height: '11px', borderRadius: '3px', background: '#f87171', display: 'inline-block' }} /> Absent (0L)</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><i style={{ width: '11px', height: '11px', borderRadius: '3px', background: '#facc15', display: 'inline-block' }} /> Qty Changed</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}><i style={{ width: '11px', height: '11px', borderRadius: '3px', background: '#cbd5e1', display: 'inline-block' }} /> Future Date</span>
        </div>
      </div>
      <div style={{ borderRadius: '16px', overflow: 'hidden', border: '2px solid #0f4c2e', background: '#fffbeb', boxShadow: '0 4px 14px rgba(15,76,46,0.08)' }}>
        <div style={{ background: 'linear-gradient(135deg, #0f4c2e 0%, #15803d 100%)', color: '#fff', padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <div style={{ fontSize: '16px', fontWeight: 800 }}>&#x1F9FE; {monthName} {year} &mdash; Monthly Bill &amp; Payment Summary</div>
            <div style={{ fontSize: '12.5px', opacity: 0.9 }}>{customer?.CustomerName} ({customer?.CustomerCode}) &bull; Milk Rate: &#8377;{rate.toFixed(2)}/L</div>
          </div>
          <span style={{ padding: '4px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 800, background: bill?.BillStatus === 'Finalized' ? '#fef08a' : '#dcfce7', color: '#14532d' }}>
            {bill ? (bill.BillStatus === 'Finalized' ? 'Finalized Bill' : 'Draft Bill') : 'Live Running Month'}
          </span>
        </div>

        <div style={{ padding: '16px 18px', display: 'grid', gap: '14px' }}>
          {/* Row 1: Step-by-Step Justification of Customer Card Balance */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '10px' }}>
            <div style={{ background: '#fff', padding: '12px', borderRadius: '10px', border: '1px solid #fde68a' }}>
              <div style={{ fontSize: '11.5px', color: '#78350f', fontWeight: 700, textTransform: 'uppercase' }}>1. Previous Month Due</div>
              <div style={{ fontSize: '19px', fontWeight: 800, color: prevDue > 0 ? '#b45309' : '#64748b', marginTop: '4px' }}>₹{prevDue.toFixed(2)}</div>
              {vpAmt > 0 && <div style={{ fontSize: '11.5px', color: '#92400e', fontWeight: 700 }}>Veena Pusa: ₹{vpAmt.toFixed(2)}</div>}
            </div>

            <div style={{ background: '#fff', padding: '12px', borderRadius: '10px', border: '1px solid #bbf7d0' }}>
              <div style={{ fontSize: '11.5px', color: '#166534', fontWeight: 700, textTransform: 'uppercase' }}>2. {monthName} Payments</div>
              <div style={{ fontSize: '19px', fontWeight: 800, color: '#15803d', marginTop: '4px' }}>₹{monthPaid.toFixed(2)}</div>
              <div style={{ fontSize: '11.5px', color: '#475569' }}>Total Paid (All): ₹{totalPaidAll.toFixed(2)}</div>
            </div>

            <div style={{
              background: overallNet > 0.01 ? '#fef2f2' : overallNet < -0.01 ? '#eff6ff' : '#ecfdf5',
              padding: '12px',
              borderRadius: '10px',
              border: overallNet > 0.01 ? '1.5px solid #fca5a5' : overallNet < -0.01 ? '1.5px solid #93c5fd' : '1.5px solid #6ee7b7'
            }}>
              <div style={{ fontSize: '11.5px', color: '#334155', fontWeight: 700, textTransform: 'uppercase' }}>3. Card Balance Status</div>
              <div style={{
                fontSize: '19px',
                fontWeight: 900,
                marginTop: '4px',
                color: overallNet > 0.01 ? '#dc2626' : overallNet < -0.01 ? '#1d4ed8' : '#047857'
              }}>
                {overallNet > 0.01
                  ? `₹${overallNet.toFixed(2)} DUE`
                  : overallNet < -0.01
                  ? `₹${Math.abs(overallNet).toFixed(2)} ADVANCE`
                  : 'NO DUE (₹0.00)'}
              </div>
              <div style={{ fontSize: '11px', color: '#475569', fontWeight: 600 }}>
                {overallNet > 0.01
                  ? 'Pending finalized balance'
                  : overallNet < -0.01
                  ? 'Extra credit carried forward'
                  : 'All previous bills cleared'}
              </div>
            </div>
          </div>

          {/* Row 2: Running Month Unfinalized Bill (Explains why it is separate from Card Due) */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: '#fffbeb',
            border: '1.5px dashed #f59e0b'
          }}>
            <div>
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#92400e', textTransform: 'uppercase' }}>
                4. Running Month Bill ({monthName} {year}) {isDraftBill ? '• Not Finalized Yet' : '• Finalized'}
              </div>
              <div style={{ fontSize: '13px', color: '#78350f', marginTop: '2px' }}>
                Delivered Milk: <strong>{Number(milkQty).toFixed(2)} L</strong> × ₹{rate}/L {isDraftBill ? '(Added to card only after month-end finalize)' : ''}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#92400e' }}>Running Bill Amount</div>
              <div style={{ fontSize: '20px', fontWeight: 900, color: '#b45309' }}>₹{(milkAmt + vpAmt).toFixed(2)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
