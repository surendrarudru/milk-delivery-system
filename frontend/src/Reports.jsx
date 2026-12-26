import { API_URL, TELUGU_MONTHS } from './utils/dairyShared'
import { useEffect, useMemo, useRef, useState } from 'react'
import DeliveryHistory from './DeliveryHistory'

export default function Reports({ onNavigate }) {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [routeFilter, setRouteFilter] = useState('ALL')
  const [customers, setCustomers] = useState([])
  const [morningIds, setMorningIds] = useState(new Set())
  const [eveningIds, setEveningIds] = useState(new Set())
  const [monthlyRows, setMonthlyRows] = useState([])
  const [trendsData, setTrendsData] = useState([])
  const [search, setSearch] = useState('')
  const [dueFilter, setDueFilter] = useState('ALL')
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [loading, setLoading] = useState(true)
  const matrixRef = useRef(null)

  async function loadReports() {
    setLoading(true)
    try {
      const mCount = Math.max(1, (year - 2026) * 12 + (month - 10) + 1)
      const [sumRes, mRes, eRes, billRes, ovRes, trRes] = await Promise.all([
        fetch(`${API_URL}/customers-summary`),
        fetch(`${API_URL}/routes/morning`),
        fetch(`${API_URL}/routes/evening`),
        fetch(`${API_URL}/billing/monthly-summary/${year}/${month}`),
        fetch(`${API_URL}/reports/monthly-overview/${year}/${month}`),
        fetch(`${API_URL}/reports/trends?year=${year}&month=${month}&months=${mCount}`)
      ])
      if (sumRes.ok) setCustomers(await sumRes.json())
      if (mRes.ok) {
        const mList = await mRes.json()
        setMorningIds(new Set((Array.isArray(mList) ? mList : []).map(x => Number(x.CustomerID))))
      }
      if (eRes.ok) {
        const eList = await eRes.json()
        setEveningIds(new Set((Array.isArray(eList) ? eList : []).map(x => Number(x.CustomerID))))
      }

      const billJson = billRes.ok ? await billRes.json() : {}
      const ovJson = ovRes.ok ? await ovRes.json() : []
      const bRows = Array.isArray(billJson?.Rows) ? billJson.Rows : []
      const ovMap = {}
      if (Array.isArray(ovJson)) ovJson.forEach(o => { ovMap[o.CustomerID] = o })

      if (bRows.some(x => x.Bill)) {
        setMonthlyRows(bRows.map(x => {
          const ov = ovMap[x.CustomerID] || {}
          const billQty = Number(x.Bill?.MilkQuantity || 0)
          const ovQty = Number(ov.TotalMilkQuantity ?? ov.MilkQuantity ?? ov.MilkLitres ?? 0)
          const billPaid = Number(x.Bill?.AmountPaid || 0)
          const ovPaid = Number(ov.AmountPaid || 0)
          return {
            CustomerID: x.CustomerID,
            CustomerCode: x.CustomerCode,
            CustomerName: x.CustomerName,
            MilkQuantity: billQty > 0 ? billQty : ovQty,
            MilkTotal: Number(x.Bill?.MilkTotal || 0),
            VeenaPusaTotal: Number(x.Bill?.VeenaPusaTotal || 0),
            PreviousDue: Number(x.Bill?.PreviousDue ?? ov.PreviousDue ?? 0),
            AmountPaid: billPaid > 0 ? billPaid : ovPaid,
            BillStatus: x.Bill?.BillStatus || ov.BillStatus || '',
            BillObj: x.Bill || null
          }
        }))
      } else {
        setMonthlyRows(Array.isArray(ovJson) ? ovJson.map(o => ({
          ...o,
          MilkQuantity: Number(o.TotalMilkQuantity ?? o.MilkQuantity ?? o.MilkLitres ?? 0),
          BillObj: null
        })) : [])
      }
      if (trRes.ok) {
        const td = await trRes.json()
        setTrendsData(Array.isArray(td) ? td : [])
      }
    } catch {} finally { setLoading(false) }
  }

  useEffect(() => { loadReports() }, [year, month])

  function resolveShift(cid) {
    const idNum = Number(cid)
    const inM = morningIds.has(idNum)
    const inE = eveningIds.has(idNum)
    if (inM && inE) return 'BOTH'
    if (inE) return 'EVENING'
    return 'MORNING'
  }

  const isCurrentUnfinalizedMonth = useMemo(() => {
    const d = new Date()
    const isCur = (year === d.getFullYear() && month === (d.getMonth() + 1))
    if (!isCur) return false
    return !monthlyRows.some(r => String(r.BillStatus || '').toLowerCase() === 'finalized')
  }, [year, month, monthlyRows])

  const routeCounts = useMemo(() => {
    const active = customers.filter(c => c.IsActive !== false)
    let morning = 0
    let evening = 0
    active.forEach(c => {
      const sh = resolveShift(c.CustomerID)
      if (sh === 'MORNING' || sh === 'BOTH') morning += 1
      if (sh === 'EVENING' || sh === 'BOTH') evening += 1
    })
    return { active: active.length, morning, evening }
  }, [customers, morningIds, eveningIds])

  const mergedRows = useMemo(() => {
    const custMap = {}
    customers.forEach(c => { custMap[c.CustomerID] = c })
    const mMap = {}
    monthlyRows.forEach(r => { mMap[r.CustomerID] = r })
    const allIds = Array.from(new Set([...customers.map(c => c.CustomerID), ...monthlyRows.map(r => r.CustomerID)]))

    return allIds.map(cid => {
      const c = custMap[cid] || {}
      const r = mMap[cid] || {}
      const shift = resolveShift(cid)
      const milkQty = Number(r.MilkQuantity ?? r.TotalLitres ?? 0)
      const monthBill = (Number(r.MilkTotal ?? 0) + Number(r.VeenaPusaTotal ?? 0)) || Number(r.CurrentMonthBill ?? 0)
      const oldDue = Number(r.PreviousDue ?? 0)
      const paidAmt = Number(r.AmountPaid ?? 0)

      let netDue = 0
      if (isCurrentUnfinalizedMonth && c.CustomerID) {
        netDue = Number(c.TotalDue || 0) - Number(c.TotalAdvance || 0)
      } else {
        netDue = oldDue + monthBill - paidAmt
      }
      netDue = Math.round(netDue * 100) / 100
      if (Math.abs(netDue) < 0.01) netDue = 0

      return {
        ...r,
        CustomerID: cid,
        CustomerCode: r.CustomerCode || c.CustomerCode || '',
        CustomerName: r.CustomerName || c.CustomerName || '',
        Shift: shift,
        MilkQuantity: milkQty,
        MonthBill: Math.round(monthBill * 100) / 100,
        OldDue: Math.round(oldDue * 100) / 100,
        PaidAmt: Math.round(paidAmt * 100) / 100,
        NetDue: netDue,
        FullCust: c.CustomerID ? c : r
      }
    }).sort((a, b) => String(a.CustomerCode).localeCompare(String(b.CustomerCode)))
  }, [customers, monthlyRows, isCurrentUnfinalizedMonth, morningIds, eveningIds])

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return mergedRows.filter(r => {
      const isInactive = r.FullCust && r.FullCust.IsActive === false
      if (isInactive && Math.abs(r.NetDue) <= 0.01 && r.MonthBill <= 0.01) return false
      if (routeFilter === 'MORNING' && r.Shift !== 'MORNING' && r.Shift !== 'BOTH') return false
      if (routeFilter === 'EVENING' && r.Shift !== 'EVENING' && r.Shift !== 'BOTH') return false
      if (dueFilter === 'DUE' && r.NetDue <= 0.01) return false
      if (dueFilter === 'PAID' && r.NetDue > 0.01) return false
      if (!q) return true
      return String(r.CustomerName || '').toLowerCase().includes(q) || String(r.CustomerCode || '').toLowerCase().includes(q)
    })
  }, [mergedRows, search, dueFilter, routeFilter])

  const totals = useMemo(() => {
    const base = filteredRows.reduce((acc, r) => {
      acc.litres += Number(r.MilkQuantity || 0)
      acc.monthBill += r.MonthBill
      acc.oldDue += r.OldDue
      acc.paid += r.PaidAmt
      if (r.NetDue > 0.01) {
        acc.netDue += r.NetDue
        acc.dueCustomers += 1
      }
      return acc
    }, { litres: 0, monthBill: 0, oldDue: 0, paid: 0, netDue: 0, dueCustomers: 0 })

    // Use trendsData current month point as fallback when unfinalized month rows show 0
    if (routeFilter === 'ALL' && trendsData.length > 0) {
      const latest = trendsData[trendsData.length - 1]
      if (base.litres <= 0 && Number(latest?.MilkLitres || 0) > 0) base.litres = Number(latest.MilkLitres)
      if (base.paid <= 0 && Number(latest?.Collected || 0) > 0) base.paid = Number(latest.Collected)
    }
    return base
  }, [filteredRows, trendsData, routeFilter])

  const topDebtors = useMemo(() => {
    return [...filteredRows]
      .filter(r => r.NetDue > 0.01)
      .sort((a, b) => b.NetDue - a.NetDue)
      .slice(0, 5)
  }, [filteredRows])

  const collectionRate = useMemo(() => {
    const collectible = totals.paid + totals.netDue
    if (collectible <= 0) return 100
    return Math.min(100, Math.max(0, Math.round((totals.paid / collectible) * 100)))
  }, [totals])

  function focusMatrixWithFilter(filterType) {
    setDueFilter(filterType)
    if (matrixRef.current) {
      matrixRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  function downloadCsv() {
    const lines = ['Code,Customer Name,Route,Milk Litres,Month Bill,Old Due,Paid,Net Balance']
    filteredRows.forEach(r => lines.push([r.CustomerCode, `"${String(r.CustomerName || '').replace(/"/g, '""')}"`, r.Shift, Number(r.MilkQuantity || 0).toFixed(2), r.MonthBill.toFixed(2), r.OldDue.toFixed(2), r.PaidAmt.toFixed(2), r.NetDue.toFixed(2)].join(',')))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }))
    a.download = `Milk_Report_${year}_${String(month).padStart(2, '0')}.csv`
    a.click()
  }

  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <div style={{
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 65%, #0b4a8c 100%)',
        color: '#fff',
        padding: '16px 20px',
        borderRadius: '14px',
        borderBottom: '3px solid #f2c811',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px',
        boxShadow: '0 8px 24px rgba(15, 23, 42, 0.16)'
      }}>
        <div>
          <div style={{ color: '#93c5fd', fontSize: '12px', fontWeight: 800, letterSpacing: '0.3px' }}>
            {monthNames[month - 1]} {year} ({TELUGU_MONTHS[month - 1]})
          </div>
          <h2 style={{ margin: '3px 0 0', fontSize: '20px', fontWeight: 800, color: '#ffffff' }}>
            Milk Delivery Executive Dashboard
          </h2>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', background: 'rgba(255,255,255,0.1)', borderRadius: '8px', padding: '3px' }}>
            {['ALL', 'MORNING', 'EVENING'].map(rt => (
              <button
                key={rt}
                type="button"
                onClick={() => setRouteFilter(rt)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '6px',
                  border: 'none',
                  fontSize: '11.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: routeFilter === rt ? '#f2c811' : 'transparent',
                  color: routeFilter === rt ? '#0f172a' : '#e2e8f0'
                }}
              >
                {rt === 'ALL' ? 'All Routes' : rt === 'MORNING' ? 'Morning' : 'Evening'}
              </button>
            ))}
          </div>
          <select value={month} onChange={e => setMonth(Number(e.target.value))} style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #334155', background: '#1e293b', color: '#fff', fontWeight: 700, fontSize: '12.5px' }}>
            {monthNames.map((m, idx) => <option key={m} value={idx + 1}>{m}</option>)}
          </select>
          <select value={year} onChange={e => setYear(Number(e.target.value))} style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #334155', background: '#1e293b', color: '#fff', fontWeight: 700, fontSize: '12.5px' }}>
            {[2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          {onNavigate && (
            <button type="button" onClick={() => onNavigate('dailyDelivery')} style={{ padding: '7px 13px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 800, fontSize: '12.5px', cursor: 'pointer' }}>
              + Daily Entry
            </button>
          )}
          <button type="button" onClick={downloadCsv} style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #475569', background: '#0f172a', color: '#f8fafc', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>
            Export CSV
          </button>
        </div>
      </div>

      {/* 5 Purpose-Driven Actionable KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px' }}>
        <div
          onClick={() => onNavigate && onNavigate('customers')}
          title="Manage Customer Master & Rates"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', borderLeft: '4px solid #1565c0', boxShadow: '0 2px 8px rgba(15,23,42,0.04)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>Active Customers</span>
            <span style={{ color: '#1565c0' }}>Manage &rarr;</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f172a', marginTop: '4px' }}>{routeCounts.active}</div>
          <div style={{ fontSize: '11.5px', color: '#1565c0', fontWeight: 700, marginTop: '2px' }}>AM: {routeCounts.morning} &bull; PM: {routeCounts.evening}</div>
        </div>

        <div
          onClick={() => onNavigate && onNavigate('dailyDelivery')}
          title="Enter Today's Morning & Evening Milk"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', borderLeft: '4px solid #0284c7', boxShadow: '0 2px 8px rgba(15,23,42,0.04)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>Milk Volume</span>
            <span style={{ color: '#0284c7' }}>Enter &rarr;</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: '#0369a1', marginTop: '4px' }}>{totals.litres.toFixed(1)} L</div>
          <div style={{ fontSize: '11.5px', color: '#64748b', fontWeight: 600, marginTop: '2px' }}>{filteredRows.length} {routeFilter === 'ALL' ? 'total' : routeFilter.toLowerCase()} accounts</div>
        </div>

        <div
          onClick={() => onNavigate && onNavigate('monthlyBills')}
          title="Generate & Print Monthly Bills"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', borderLeft: '4px solid #0d9488', boxShadow: '0 2px 8px rgba(15,23,42,0.04)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>{monthNames[month - 1]} Billed</span>
            <span style={{ color: '#0d9488' }}>Bills &rarr;</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f766e', marginTop: '4px' }}>&#8377;{totals.monthBill.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
          <div style={{ fontSize: '11.5px', color: '#0d9488', fontWeight: 700, marginTop: '2px' }}>View &amp; finalize bills</div>
        </div>

        <div
          onClick={() => onNavigate && onNavigate('payments')}
          title="Record or Inspect Customer Payments"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', borderLeft: '4px solid #16a34a', boxShadow: '0 2px 8px rgba(15,23,42,0.04)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>Total Collected</span>
            <span style={{ color: '#16a34a' }}>Payments &rarr;</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: '#15803d', marginTop: '4px' }}>&#8377;{totals.paid.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
          <div style={{ fontSize: '11.5px', color: '#16a34a', fontWeight: 700, marginTop: '2px' }}>Collection rate: {collectionRate}%</div>
        </div>

        <div
          onClick={() => focusMatrixWithFilter('DUE')}
          title="Filter Pending Due Accounts in Ledger Below"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #fecaca', borderLeft: '4px solid #dc2626', boxShadow: '0 2px 8px rgba(220,38,38,0.05)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#991b1b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>Outstanding Due</span>
            <span style={{ color: '#dc2626' }}>Filter &darr;</span>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 900, color: '#dc2626', marginTop: '4px' }}>&#8377;{totals.netDue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
          <div style={{ fontSize: '11.5px', color: '#b91c1c', fontWeight: 700, marginTop: '2px' }}>{totals.dueCustomers} pending accounts</div>
        </div>
      </div>

      {/* 2x2 Visual Analytics Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '16px' }}>
        {trendsData.length > 0 && (() => {
          const maxMoney = Math.max(1000, ...trendsData.flatMap(d => [d.TotalRevenue, d.Collected, d.PendingDue]))
          return (
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px', boxShadow: '0 2px 10px rgba(15,23,42,0.04)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>Revenue vs Collected vs Due</div>
                  <div style={{ fontSize: '11.5px', color: '#64748b' }}>Monthly financial performance</div>
                </div>
                <div style={{ display: 'flex', gap: '8px', fontSize: '11px', fontWeight: 800 }}>
                  <span style={{ color: '#1565c0' }}>&#9679; Bill</span>
                  <span style={{ color: '#16a34a' }}>&#9679; Paid</span>
                  <span style={{ color: '#dc2626' }}>&#9679; Due</span>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${trendsData.length}, 1fr)`, gap: '10px', alignItems: 'end', height: '185px', padding: '12px 8px 6px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #f1f5f9' }}>
                {trendsData.map(d => (
                  <div key={d.Label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '4px', height: '140px' }} title={`${d.Label}: Bill \u20B9${d.TotalRevenue} | Paid \u20B9${d.Collected} | Due \u20B9${d.PendingDue}`}>
                      <div style={{ width: '14px', height: `${Math.max(5, Math.round((d.TotalRevenue / maxMoney) * 134))}px`, background: '#1565c0', borderRadius: '4px 4px 0 0' }} />
                      <div style={{ width: '14px', height: `${Math.max(5, Math.round((d.Collected / maxMoney) * 134))}px`, background: '#16a34a', borderRadius: '4px 4px 0 0' }} />
                      <div style={{ width: '14px', height: `${Math.max(5, Math.round((d.PendingDue / maxMoney) * 134))}px`, background: '#dc2626', borderRadius: '4px 4px 0 0' }} />
                    </div>
                    <span style={{ fontSize: '11px', fontWeight: 800, color: '#334155' }}>{d.Label}</span>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {trendsData.length > 0 && (() => {
          const maxLitres = Math.max(10, ...trendsData.map(d => d.MilkLitres))
          const svgW = 540, svgH = 200, padL = 46, padR = 18, padT = 22, padB = 30
          const plotW = svgW - padL - padR, plotH = svgH - padT - padB
          const stepX = plotW / Math.max(1, trendsData.length - 1)
          const pts = trendsData.map((d, idx) => ({
            x: padL + (trendsData.length === 1 ? plotW / 2 : idx * stepX),
            y: padT + plotH - (d.MilkLitres / maxLitres) * plotH,
            ...d
          }))
          const polyPts = pts.map(p => `${p.x},${p.y}`).join(' ')
          const areaPts = `${pts[0].x},${padT + plotH} ${polyPts} ${pts[pts.length - 1].x},${padT + plotH}`
          return (
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px', boxShadow: '0 2px 10px rgba(15,23,42,0.04)' }}>
              <div style={{ marginBottom: '12px' }}>
                <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>Monthly Milk Delivery Trend (Litres)</div>
                <div style={{ fontSize: '11.5px', color: '#64748b' }}>Volume trajectory across cycles</div>
              </div>
              <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: '185px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #f1f5f9' }}>
                <defs>
                  <linearGradient id="pbiArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1565c0" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#1565c0" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {[0, 0.5, 1].map((t, i) => {
                  const gy = padT + plotH - t * plotH
                  return (
                    <g key={i}>
                      <line x1={padL} y1={gy} x2={svgW - padR} y2={gy} stroke="#e2e8f0" strokeDasharray="3 3" />
                      <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10.5" fill="#64748b" fontWeight="700">{Math.round(t * maxLitres)}L</text>
                    </g>
                  )
                })}
                <polygon fill="url(#pbiArea)" points={areaPts} />
                <polyline fill="none" stroke="#1565c0" strokeWidth="3.2" points={polyPts} />
                {pts.map(p => (
                  <g key={p.Label}>
                    <circle cx={p.x} cy={p.y} r="5.5" fill="#f2c811" stroke="#0f172a" strokeWidth="2" />
                    <text x={p.x} y={p.y - 9} textAnchor="middle" fontSize="11" fontWeight="800" fill="#0f172a">{Math.round(p.MilkLitres)}L</text>
                    <text x={p.x} y={svgH - 8} textAnchor="middle" fontSize="11" fontWeight="800" fill="#334155">{p.Label}</text>
                  </g>
                ))}
              </svg>
            </div>
          )
        })()}

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px', boxShadow: '0 2px 10px rgba(15,23,42,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>Top 5 Pending Balances</div>
              <div style={{ fontSize: '11.5px', color: '#64748b' }}>Click any customer bar to inspect ledger</div>
            </div>
            <span style={{ fontSize: '11px', fontWeight: 800, color: '#dc2626', background: '#fef2f2', padding: '3px 8px', borderRadius: '6px' }}>Action Required</span>
          </div>
          {topDebtors.length === 0 ? (
            <div style={{ padding: '36px 12px', textAlign: 'center', color: '#15803d', fontWeight: 800, background: '#f0fdf4', borderRadius: '10px' }}>
              All accounts settled for this selection!
            </div>
          ) : (() => {
            const maxD = Math.max(100, topDebtors[0].NetDue)
            return (
              <div style={{ display: 'grid', gap: '10px' }}>
                {topDebtors.map(d => (
                  <div key={d.CustomerID} onClick={() => setSelectedCustomer(d.FullCust)} style={{ cursor: 'pointer', padding: '6px 8px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #f1f5f9' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', fontWeight: 800, marginBottom: '4px' }}>
                      <span style={{ color: '#0f172a' }}>{d.CustomerName} <span style={{ color: '#64748b', fontWeight: 600 }}>({d.CustomerCode})</span></span>
                      <span style={{ color: '#dc2626' }}>&#8377;{d.NetDue.toFixed(0)}</span>
                    </div>
                    <div style={{ width: '100%', height: '8px', background: '#e2e8f0', borderRadius: '99px', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.max(8, Math.round((d.NetDue / maxD) * 100))}%`, height: '100%', background: 'linear-gradient(90deg, #f59e0b 0%, #dc2626 100%)', borderRadius: '99px' }} />
                    </div>
                  </div>
                ))}
              </div>
            )
          })()}
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px', boxShadow: '0 2px 10px rgba(15,23,42,0.04)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>Collection &amp; Route Breakdown</div>
            <div style={{ fontSize: '11.5px', color: '#64748b' }}>Recovery ratio &amp; customer route split</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', gap: '16px', padding: '14px 0' }}>
            <svg width="116" height="116" viewBox="0 0 36 36">
              <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#fee2e2" strokeWidth="3.6" />
              <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#16a34a" strokeWidth="3.6" strokeDasharray={`${collectionRate}, 100`} />
              <text x="18" y="19.5" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#0f172a">{collectionRate}%</text>
              <text x="18" y="24.5" textAnchor="middle" fontSize="3.2" fontWeight="700" fill="#64748b">COLLECTED</text>
            </svg>
            <div style={{ display: 'grid', gap: '8px', fontSize: '12.5px', fontWeight: 700 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#16a34a' }} />
                <span>Collected: &#8377;{totals.paid.toFixed(0)}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#dc2626' }} />
                <span>Pending: &#8377;{totals.netDue.toFixed(0)}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#1565c0' }} />
                <span>Morning Route: {routeCounts.morning}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#f59e0b' }} />
                <span>Evening Route: {routeCounts.evening}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Customer Ledger Matrix */}
      <div ref={matrixRef} style={{ background: '#fff', padding: '18px', borderRadius: '14px', border: '1px solid #e2e8f0', boxShadow: '0 2px 10px rgba(15,23,42,0.04)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>Customer Ledger Matrix ({filteredRows.length})</h3>
            <span style={{ fontSize: '12px', color: '#64748b' }}>Click any customer name to drill down into daily calendar</span>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input type="text" placeholder="Filter name or code..." value={search} onChange={e => setSearch(e.target.value)} style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', minWidth: '180px', fontSize: '13px' }} />
            {[
              { id: 'ALL', label: 'All' },
              { id: 'DUE', label: 'Pending Due' },
              { id: 'PAID', label: 'Settled / Adv' }
            ].map(f => (
              <button key={f.id} type="button" onClick={() => setDueFilter(f.id)} style={{ padding: '7px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 800, fontSize: '12.5px', cursor: 'pointer', background: dueFilter === f.id ? '#0f172a' : '#f8fafc', color: dueFilter === f.id ? '#f2c811' : '#334155' }}>
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? <p>Loading Dashboard...</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
              <thead>
                <tr style={{ background: '#0f172a', color: '#f8fafc', textAlign: 'left' }}>
                  <th style={{ padding: '10px 12px', borderRadius: '8px 0 0 0' }}>Code</th>
                  <th style={{ padding: '10px 12px' }}>Customer Name</th>
                  <th style={{ padding: '10px 12px' }}>Route</th>
                  <th style={{ padding: '10px 12px' }}>Milk (L)</th>
                  <th style={{ padding: '10px 12px' }}>Month Bill</th>
                  <th style={{ padding: '10px 12px' }}>Old Due</th>
                  <th style={{ padding: '10px 12px' }}>Paid</th>
                  <th style={{ padding: '10px 12px', borderRadius: '0 8px 0 0' }}>Net Balance</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((r, idx) => (
                  <tr key={r.CustomerID} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                    <td style={{ padding: '10px 12px', fontWeight: 800, color: '#64748b' }}>{r.CustomerCode}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <button type="button" onClick={() => setSelectedCustomer(r.FullCust)} style={{ background: 'none', border: 'none', color: '#1565c0', fontWeight: 800, cursor: 'pointer', padding: 0, textAlign: 'left' }}>
                        {r.CustomerName}
                      </button>
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <span style={{ fontSize: '11px', fontWeight: 800, padding: '2px 8px', borderRadius: '99px', background: r.Shift === 'EVENING' ? '#eef2ff' : r.Shift === 'BOTH' ? '#dcfce7' : '#fef3c7', color: r.Shift === 'EVENING' ? '#3730a3' : r.Shift === 'BOTH' ? '#15803d' : '#b45309' }}>
                        {r.Shift === 'EVENING' ? 'PM' : r.Shift === 'BOTH' ? 'AM+PM' : 'AM'}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', fontWeight: 700 }}>{Number(r.MilkQuantity || 0).toFixed(2)} L</td>
                    <td style={{ padding: '10px 12px', fontWeight: 700 }}>&#8377;{r.MonthBill.toFixed(2)}</td>
                    <td style={{ padding: '10px 12px', color: r.OldDue > 0 ? '#b45309' : '#64748b' }}>&#8377;{r.OldDue.toFixed(2)}</td>
                    <td style={{ padding: '10px 12px', color: '#15803d', fontWeight: 700 }}>&#8377;{r.PaidAmt.toFixed(2)}</td>
                    <td style={{ padding: '10px 12px', fontWeight: 800, color: r.NetDue > 0.01 ? '#dc2626' : '#15803d' }}>
                      {r.NetDue > 0.01 ? `\u20B9${r.NetDue.toFixed(2)} DUE` : r.NetDue < -0.01 ? `\u20B9${Math.abs(r.NetDue).toFixed(2)} ADV` : 'NO DUE'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedCustomer && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.58)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
          <div style={{ background: '#fff', borderRadius: '16px', maxWidth: '880px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>{selectedCustomer.CustomerName} ({selectedCustomer.CustomerCode}) - Delivery History</h3>
              <button type="button" onClick={() => setSelectedCustomer(null)} style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', fontWeight: 700, cursor: 'pointer' }}>Close</button>
            </div>
            <DeliveryHistory customer={selectedCustomer} />
          </div>
        </div>
      )}
    </div>
  )
}