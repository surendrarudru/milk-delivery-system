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
  const [dailySeries, setDailySeries] = useState([])
  const [search, setSearch] = useState('')
  const [dueFilter, setDueFilter] = useState('ALL')
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [hoveredDay, setHoveredDay] = useState(null)
  const [loading, setLoading] = useState(true)
  const matrixRef = useRef(null)

  async function loadReports() {
    setLoading(true)
    try {
      const mCount = Math.max(1, (year - 2026) * 12 + (month - 10) + 1)
      const daysInMonth = new Date(year, month, 0).getDate()
      const monthPrefix = `${year}-${String(month).padStart(2, '0')}`

      // Build parallel requests for every day's Morning & Evening delivery sessions
      const dayReqs = []
      for (let d = 1; d <= daysInMonth; d++) {
        const ds = `${monthPrefix}-${String(d).padStart(2, '0')}`
        dayReqs.push(
          fetch(`${API_URL}/delivery/session/${ds}/Morning`).then(r => r.ok ? r.json() : null).catch(() => null),
          fetch(`${API_URL}/delivery/session/${ds}/Evening`).then(r => r.ok ? r.json() : null).catch(() => null)
        )
      }

      const [sumRes, mRes, eRes, billRes, ovRes, trRes, ...sessionResults] = await Promise.all([
        fetch(`${API_URL}/customers-summary`),
        fetch(`${API_URL}/routes/morning`),
        fetch(`${API_URL}/routes/evening`),
        fetch(`${API_URL}/billing/monthly-summary/${year}/${month}`),
        fetch(`${API_URL}/reports/monthly-overview/${year}/${month}`),
        fetch(`${API_URL}/reports/trends?year=${year}&month=${month}&months=${mCount}`),
        ...dayReqs
      ])

      const custList = sumRes.ok ? await sumRes.json() : []
      setCustomers(Array.isArray(custList) ? custList : [])
      const rateMap = {}
      if (Array.isArray(custList)) {
        custList.forEach(c => { rateMap[Number(c.CustomerID)] = Number(c.VennaPusaRate || 1000) })
      }

      if (mRes.ok) {
        const mList = await mRes.json()
        setMorningIds(new Set((Array.isArray(mList) ? mList : []).map(x => Number(x.CustomerID))))
      }
      if (eRes.ok) {
        const eList = await eRes.json()
        setEveningIds(new Set((Array.isArray(eList) ? eList : []).map(x => Number(x.CustomerID))))
      }

      // Build Daily Milk Delivery Pulse (Day 1..daysInMonth) from /delivery/session/{date}/Morning|Evening
      const pulse = []
      const perCustMilkFromSessions = {}
      const perCustVpQtyFromSessions = {}
      for (let d = 1; d <= daysInMonth; d++) {
        const mData = sessionResults[(d - 1) * 2]
        const eData = sessionResults[(d - 1) * 2 + 1]
        let mSum = 0
        let eSum = 0
        if (Array.isArray(mData?.Deliveries)) {
          mData.Deliveries.forEach(item => {
            if (item.DeliveryStatus === 'Delivered') {
              const q = Number(item.MilkQuantity || 0)
              mSum += q
              const cid = Number(item.CustomerID)
              if (cid) {
                perCustMilkFromSessions[cid] = (perCustMilkFromSessions[cid] || 0) + q
                if (item.VeenaPusaDelivered) {
                  perCustVpQtyFromSessions[cid] = (perCustVpQtyFromSessions[cid] || 0) + Number(item.VeenaPusaQuantity || 0)
                }
              }
            }
          })
        }
        if (Array.isArray(eData?.Deliveries)) {
          eData.Deliveries.forEach(item => {
            if (item.DeliveryStatus === 'Delivered') {
              const q = Number(item.MilkQuantity || 0)
              eSum += q
              const cid = Number(item.CustomerID)
              if (cid) {
                perCustMilkFromSessions[cid] = (perCustMilkFromSessions[cid] || 0) + q
                if (item.VeenaPusaDelivered) {
                  perCustVpQtyFromSessions[cid] = (perCustVpQtyFromSessions[cid] || 0) + Number(item.VeenaPusaQuantity || 0)
                }
              }
            }
          })
        }
        if (mSum > 0 || eSum > 0) {
          pulse.push({
            day: d,
            morning: Math.round(mSum * 100) / 100,
            evening: Math.round(eSum * 100) / 100,
            total: Math.round((mSum + eSum) * 100) / 100
          })
        }
      }
      setDailySeries(pulse)

      const billJson = billRes.ok ? await billRes.json() : {}
      const ovJson = ovRes.ok ? await ovRes.json() : []
      const bRows = Array.isArray(billJson?.Rows) ? billJson.Rows : []
      const ovMap = {}
      if (Array.isArray(ovJson)) ovJson.forEach(o => { ovMap[o.CustomerID] = o })

      const computeVpQty = (cid, rawQty, vpTotal) => {
        const q = Number(rawQty || 0) || Number(perCustVpQtyFromSessions[cid] || 0)
        if (q > 0) return q
        const rate = rateMap[cid] || 1000
        return vpTotal > 0 && rate > 0 ? Math.round((vpTotal / rate) * 100) / 100 : 0
      }

      if (bRows.some(x => x.Bill)) {
        setMonthlyRows(bRows.map(x => {
          const cid = Number(x.CustomerID)
          const ov = ovMap[x.CustomerID] || {}
          const billQty = Number(x.Bill?.MilkQuantity || 0)
          const ovQty = Number(ov.TotalMilkQuantity ?? ov.MilkQuantity ?? ov.MilkLitres ?? perCustMilkFromSessions[cid] ?? 0)
          const billPaid = Number(x.Bill?.AmountPaid || 0)
          const ovPaid = Number(ov.AmountPaid || 0)
          const vpTotal = Number(x.Bill?.VeenaPusaTotal ?? ov.VeenaPusaTotal ?? 0)
          const vpQty = computeVpQty(cid, x.Bill?.VeenaPusaQuantity ?? ov.VeenaPusaQuantity, vpTotal)
          return {
            CustomerID: x.CustomerID,
            CustomerCode: x.CustomerCode,
            CustomerName: x.CustomerName,
            MilkQuantity: billQty > 0 ? billQty : ovQty,
            MilkTotal: Number(x.Bill?.MilkTotal || 0),
            VeenaPusaQty: vpQty,
            VeenaPusaTotal: vpTotal,
            PreviousDue: Number(x.Bill?.PreviousDue ?? ov.PreviousDue ?? 0),
            AmountPaid: billPaid > 0 ? billPaid : ovPaid,
            BillStatus: x.Bill?.BillStatus || ov.BillStatus || '',
            BillObj: x.Bill || null
          }
        }))
      } else {
        const baseList = Array.isArray(ovJson) ? ovJson : []
        setMonthlyRows(baseList.map(o => {
          const cid = Number(o.CustomerID)
          const ovQty = Number(o.TotalMilkQuantity ?? o.MilkQuantity ?? o.MilkLitres ?? perCustMilkFromSessions[cid] ?? 0)
          const vpTotal = Number(o.VeenaPusaTotal ?? 0)
          const vpQty = computeVpQty(cid, o.VeenaPusaQuantity, vpTotal)
          return {
            ...o,
            MilkQuantity: ovQty,
            VeenaPusaQty: vpQty,
            VeenaPusaTotal: vpTotal,
            BillObj: null
          }
        }))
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
      const vpTotal = Number(r.VeenaPusaTotal ?? 0)
      const rate = Number(c.VennaPusaRate || 1000)
      const rawVpQty = Number(r.VeenaPusaQty ?? r.VeenaPusaQuantity ?? 0)
      const vpQty = rawVpQty > 0 ? rawVpQty : (vpTotal > 0 && rate > 0 ? Math.round((vpTotal / rate) * 100) / 100 : 0)
      const monthBill = (Number(r.MilkTotal ?? 0) + vpTotal) || Number(r.CurrentMonthBill ?? 0)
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
        VeenaPusaQty: Math.round(vpQty * 100) / 100,
        VeenaPusaTotal: Math.round(vpTotal * 100) / 100,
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
      if (isInactive && Math.abs(r.NetDue) <= 0.01 && r.MonthBill <= 0.01 && r.VeenaPusaTotal <= 0.01) return false
      if (routeFilter === 'MORNING' && r.Shift !== 'MORNING' && r.Shift !== 'BOTH') return false
      if (routeFilter === 'EVENING' && r.Shift !== 'EVENING' && r.Shift !== 'BOTH') return false
      if (dueFilter === 'DUE' && r.NetDue <= 0.01) return false
      if (dueFilter === 'PAID' && r.NetDue > 0.01) return false
      if (dueFilter === 'VENNAPUSA' && r.VeenaPusaQty <= 0 && r.VeenaPusaTotal <= 0) return false
      if (!q) return true
      return String(r.CustomerName || '').toLowerCase().includes(q) || String(r.CustomerCode || '').toLowerCase().includes(q)
    })
  }, [mergedRows, search, dueFilter, routeFilter])

  const totals = useMemo(() => {
    const base = filteredRows.reduce((acc, r) => {
      acc.litres += Number(r.MilkQuantity || 0)
      acc.vpQty += Number(r.VeenaPusaQty || 0)
      acc.vpTotal += Number(r.VeenaPusaTotal || 0)
      if (r.VeenaPusaQty > 0 || r.VeenaPusaTotal > 0) acc.vpCustomers += 1
      acc.monthBill += r.MonthBill
      acc.oldDue += r.OldDue
      acc.paid += r.PaidAmt
      if (r.NetDue > 0.01) {
        acc.netDue += r.NetDue
        acc.dueCustomers += 1
      }
      return acc
    }, { litres: 0, vpQty: 0, vpTotal: 0, vpCustomers: 0, monthBill: 0, oldDue: 0, paid: 0, netDue: 0, dueCustomers: 0 })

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

  const topVennapusa = useMemo(() => {
    return [...filteredRows]
      .filter(r => r.VeenaPusaQty > 0 || r.VeenaPusaTotal > 0)
      .sort((a, b) => (b.VeenaPusaTotal || b.VeenaPusaQty) - (a.VeenaPusaTotal || a.VeenaPusaQty))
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
    const lines = ['Code,Customer Name,Route,Milk Litres,Vennapusa Kg,Vennapusa Amount,Month Bill,Old Due,Paid,Net Balance']
    filteredRows.forEach(r => lines.push([
      r.CustomerCode,
      `"${String(r.CustomerName || '').replace(/"/g, '""')}"`,
      r.Shift,
      Number(r.MilkQuantity || 0).toFixed(2),
      r.VeenaPusaQty.toFixed(2),
      r.VeenaPusaTotal.toFixed(2),
      r.MonthBill.toFixed(2),
      r.OldDue.toFixed(2),
      r.PaidAmt.toFixed(2),
      r.NetDue.toFixed(2)
    ].join(',')))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }))
    a.download = `Milk_Vennapusa_Report_${year}_${String(month).padStart(2, '0')}.csv`
    a.click()
  }

  const fmtShort = v => v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : `${Math.round(v)}`
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      {/* Executive Header + Slicers */}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ color: '#93c5fd', fontSize: '12px', fontWeight: 800, letterSpacing: '0.3px' }}>
              {monthNames[month - 1]} {year} ({TELUGU_MONTHS[month - 1]})
            </span>
            <span style={{
              fontSize: '10.5px',
              fontWeight: 900,
              padding: '2px 8px',
              borderRadius: '999px',
              letterSpacing: '0.4px',
              background: isCurrentUnfinalizedMonth ? 'rgba(245, 158, 11, 0.22)' : 'rgba(22, 163, 74, 0.25)',
              color: isCurrentUnfinalizedMonth ? '#fcd34d' : '#86efac',
              border: `1px solid ${isCurrentUnfinalizedMonth ? 'rgba(251, 191, 36, 0.5)' : 'rgba(74, 222, 128, 0.5)'}`
            }}>
              {isCurrentUnfinalizedMonth ? 'DRAFT BILL' : 'FINALIZED'}
            </span>
          </div>
          <h2 style={{ margin: '3px 0 0', fontSize: '20px', fontWeight: 800, color: '#ffffff' }}>
            Milk &amp; Vennapusa Executive Dashboard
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

      {/* 6 Actionable KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '12px' }}>
        <div
          onClick={() => onNavigate && onNavigate('customers')}
          title="Manage Customer Master & Rates"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', borderLeft: '4px solid #1565c0', boxShadow: '0 2px 8px rgba(15,23,42,0.04)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>Active Customers</span>
            <span style={{ color: '#1565c0' }}>Manage &rarr;</span>
          </div>
          <div style={{ fontSize: '23px', fontWeight: 900, color: '#0f172a', marginTop: '4px' }}>{routeCounts.active}</div>
          <div style={{ fontSize: '11.5px', color: '#1565c0', fontWeight: 700, marginTop: '2px' }}>AM: {routeCounts.morning} &bull; PM: {routeCounts.evening}</div>
        </div>

        <div
          onClick={() => onNavigate && onNavigate('dailyDelivery')}
          title="Enter Today's Morning & Evening Milk"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', borderLeft: '4px solid #0284c7', boxShadow: '0 2px 8px rgba(15,23,42,0.04)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>Milk Volume</span>
            <span style={{ color: '#0284c7' }}>Enter &rarr;</span>
          </div>
          <div style={{ fontSize: '23px', fontWeight: 900, color: '#0369a1', marginTop: '4px' }}>{totals.litres.toFixed(1)} L</div>
          <div style={{ fontSize: '11.5px', color: '#64748b', fontWeight: 600, marginTop: '2px' }}>{filteredRows.length} {routeFilter === 'ALL' ? 'total' : routeFilter.toLowerCase()} accounts</div>
        </div>

        <div
          onClick={() => onNavigate && onNavigate('payments')}
          title="Open Vennapusa Sales & Entries"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #fde68a', borderLeft: '4px solid #d97706', boxShadow: '0 2px 8px rgba(217,119,6,0.06)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#92400e', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>Vennapusa</span>
            <span style={{ color: '#d97706' }}>Entry &rarr;</span>
          </div>
          <div style={{ fontSize: '23px', fontWeight: 900, color: '#b45309', marginTop: '4px' }}>{totals.vpQty.toFixed(2)} Kg</div>
          <div style={{ fontSize: '11.5px', color: '#d97706', fontWeight: 700, marginTop: '2px' }}>&#8377;{totals.vpTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })} ({totals.vpCustomers} buyers)</div>
        </div>

        <div
          onClick={() => onNavigate && onNavigate('monthlyBills')}
          title="Generate & Print Monthly Bills"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', borderLeft: '4px solid #0d9488', boxShadow: '0 2px 8px rgba(15,23,42,0.04)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>{monthNames[month - 1]} Billed</span>
            <span style={{ color: '#0d9488' }}>Bills &rarr;</span>
          </div>
          <div style={{ fontSize: '23px', fontWeight: 900, color: '#0f766e', marginTop: '4px' }}>&#8377;{totals.monthBill.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px', flexWrap: 'wrap' }}>
            <span style={{
              fontSize: '10px',
              fontWeight: 900,
              padding: '1px 6px',
              borderRadius: '5px',
              background: isCurrentUnfinalizedMonth ? '#fef3c7' : '#dcfce7',
              color: isCurrentUnfinalizedMonth ? '#b45309' : '#15803d',
              border: `1px solid ${isCurrentUnfinalizedMonth ? '#fde68a' : '#bbf7d0'}`
            }}>
              {isCurrentUnfinalizedMonth ? 'DRAFT' : 'FINALIZED'}
            </span>
            <span style={{ fontSize: '11px', color: '#0d9488', fontWeight: 700 }}>Milk + Vennapusa</span>
          </div>
        </div>

        <div
          onClick={() => onNavigate && onNavigate('payments')}
          title="Record or Inspect Customer Payments"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #e2e8f0', borderLeft: '4px solid #16a34a', boxShadow: '0 2px 8px rgba(15,23,42,0.04)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>Total Collected</span>
            <span style={{ color: '#16a34a' }}>Payments &rarr;</span>
          </div>
          <div style={{ fontSize: '23px', fontWeight: 900, color: '#15803d', marginTop: '4px' }}>&#8377;{totals.paid.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
          <div style={{ fontSize: '11.5px', color: '#16a34a', fontWeight: 700, marginTop: '2px' }}>Collection rate: {collectionRate}%</div>
        </div>

        <div
          onClick={() => focusMatrixWithFilter('DUE')}
          title="Filter Pending Due Accounts in Ledger Below"
          style={{ cursor: 'pointer', background: '#fff', padding: '14px 16px', borderRadius: '12px', border: '1px solid #fecaca', borderLeft: '4px solid #dc2626', boxShadow: '0 2px 8px rgba(220,38,38,0.05)' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#991b1b', fontWeight: 800, textTransform: 'uppercase' }}>
            <span>Outstanding Due</span>
            <span style={{ color: '#dc2626' }}>Filter &darr;</span>
          </div>
          <div style={{ fontSize: '23px', fontWeight: 900, color: '#dc2626', marginTop: '4px' }}>&#8377;{totals.netDue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
          <div style={{ fontSize: '11.5px', color: '#b91c1c', fontWeight: 700, marginTop: '2px' }}>{totals.dueCustomers} pending accounts</div>
        </div>
      </div>

      {/* 2x2 Visual Analytics Grid: (4) Revenue vs Collected vs Due, (1) Daily Milk Delivery Pulse, Top 5 Pending Balances, Vennapusa Report */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' }}>
        {/* 4. Current Month Revenue vs Collected vs Due - Pie Chart */}
        {(() => {
          const revVal = Math.max(0, Number(totals.monthBill || 0))
          const paidVal = Math.max(0, Number(totals.paid || 0))
          const dueVal = Math.max(0, Number(totals.netDue || 0))
          const sumAll = Math.max(1, revVal + paidVal + dueVal)
          const pRev = (revVal / sumAll) * 100
          const pPaid = (paidVal / sumAll) * 100
          const pDue = (dueVal / sumAll) * 100
          const deg1 = (pRev / 100) * 360
          const deg2 = deg1 + (pPaid / 100) * 360
          const pieBg = (revVal + paidVal + dueVal) > 0
            ? `conic-gradient(#1565c0 0deg ${deg1.toFixed(1)}deg, #16a34a ${deg1.toFixed(1)}deg ${deg2.toFixed(1)}deg, #dc2626 ${deg2.toFixed(1)}deg 360deg)`
            : '#e2e8f0'
          const items = [
            { label: 'Revenue (Billed)', val: revVal, pct: Math.round(pRev), color: '#1565c0', bg: '#eff6ff' },
            { label: 'Collected (Paid)', val: paidVal, pct: Math.round(pPaid), color: '#16a34a', bg: '#f0fdf4' },
            { label: 'Pending Due', val: dueVal, pct: Math.round(pDue), color: '#dc2626', bg: '#fef2f2' }
          ]
          return (
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px', boxShadow: '0 2px 10px rgba(15,23,42,0.04)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>Revenue vs Collected vs Due ({monthNames[month - 1]})</div>
                  <div style={{ fontSize: '11.5px', color: '#64748b' }}>Current month breakdown with exact values</div>
                </div>
                <span style={{ fontSize: '11px', fontWeight: 800, color: '#1565c0', background: '#eff6ff', padding: '3px 8px', borderRadius: '6px' }}>{monthNames[month - 1]} {year}</span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', gap: '16px', flexWrap: 'wrap', padding: '8px 4px' }}>
                <div style={{ position: 'relative', width: '154px', height: '154px', borderRadius: '50%', background: pieBg, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 14px rgba(15,23,42,0.08)', flexShrink: 0 }}>
                  <div style={{ width: '92px', height: '92px', borderRadius: '50%', background: '#ffffff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '4px' }}>
                    <span style={{ fontSize: '9.5px', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>{monthNames[month - 1]}</span>
                    <span style={{ fontSize: '14px', fontWeight: 900, color: '#0f172a', marginTop: '1px' }}>&#8377;{revVal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
                    <span style={{ fontSize: '9.5px', fontWeight: 700, color: '#16a34a' }}>{collectionRate}% Paid</span>
                  </div>
                </div>

                <div style={{ flex: 1, minWidth: '165px', display: 'grid', gap: '8px' }}>
                  {items.map(it => (
                    <div key={it.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 10px', borderRadius: '8px', background: it.bg, borderLeft: `4px solid ${it.color}` }}>
                      <div>
                        <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#1e293b' }}>{it.label}</div>
                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#64748b' }}>{it.pct}% share</div>
                      </div>
                      <div style={{ fontSize: '13.5px', fontWeight: 900, color: it.color }}>
                        &#8377;{it.val.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )
        })()}

        {/* Top 5 Pending Balances */}
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px', boxShadow: '0 2px 10px rgba(15,23,42,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>Top 5 Pending Balances</div>
              <div style={{ fontSize: '11.5px', color: '#64748b' }}>Click any customer bar to inspect ledger</div>
            </div>
            <span style={{ fontSize: '11px', fontWeight: 800, color: '#dc2626', background: '#fef2f2', padding: '3px 8px', borderRadius: '6px' }}>Action Required</span>
          </div>
          {topDebtors.length === 0 ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', color: '#15803d', fontWeight: 800, background: '#f0fdf4', borderRadius: '10px' }}>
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

        {/* Vennapusa Report */}
        <div style={{ background: '#fff', border: '1px solid #fde68a', borderRadius: '14px', padding: '16px', boxShadow: '0 2px 10px rgba(217,119,6,0.05)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 800, color: '#0f172a' }}>Vennapusa Report ({monthNames[month - 1]})</div>
              <div style={{ fontSize: '11.5px', color: '#64748b' }}>Top butter buyers &amp; monthly totals</div>
            </div>
            <button type="button" onClick={() => focusMatrixWithFilter('VENNAPUSA')} style={{ fontSize: '11px', fontWeight: 800, color: '#b45309', background: '#fef3c7', border: 'none', padding: '4px 9px', borderRadius: '6px', cursor: 'pointer' }}>
              Filter Table &darr;
            </button>
          </div>
          {topVennapusa.length === 0 ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', color: '#92400e', fontWeight: 700, background: '#fffbeb', borderRadius: '10px', fontSize: '13px' }}>
              No Vennapusa entries recorded in {monthNames[month - 1]} {year}.
            </div>
          ) : (() => {
            const maxVp = Math.max(1, topVennapusa[0].VeenaPusaTotal || topVennapusa[0].VeenaPusaQty)
            return (
              <div style={{ display: 'grid', gap: '10px' }}>
                {topVennapusa.map(v => {
                  const val = v.VeenaPusaTotal || v.VeenaPusaQty
                  return (
                    <div key={v.CustomerID} onClick={() => setSelectedCustomer(v.FullCust)} style={{ cursor: 'pointer', padding: '6px 8px', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fef3c7' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', fontWeight: 800, marginBottom: '4px' }}>
                        <span style={{ color: '#0f172a' }}>{v.CustomerName} <span style={{ color: '#64748b', fontWeight: 600 }}>({v.CustomerCode})</span></span>
                        <span style={{ color: '#b45309' }}>{v.VeenaPusaQty.toFixed(2)} Kg &bull; &#8377;{v.VeenaPusaTotal.toFixed(0)}</span>
                      </div>
                      <div style={{ width: '100%', height: '8px', background: '#fde68a', borderRadius: '99px', overflow: 'hidden' }}>
                        <div style={{ width: `${Math.max(10, Math.round((val / maxVp) * 100))}%`, height: '100%', background: 'linear-gradient(90deg, #f59e0b 0%, #b45309 100%)', borderRadius: '99px' }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          })()}
        </div>
      </div>

        {/* 1. Daily Milk Delivery Pulse - Full-Width Crisp 3-Line Chart (Morning, Evening, Total Litres) */}
        <div style={{ gridColumn: '1 / -1', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '18px 20px', boxShadow: '0 2px 10px rgba(15,23,42,0.04)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '15.5px', fontWeight: 900, color: '#0f172a' }}>Daily Milk Delivery Pulse ({monthNames[month - 1]} {year})</div>
              <div style={{ fontSize: '12px', color: '#64748b' }}>Hover or tap any date to inspect exact Morning, Evening &amp; Total Litres</div>
            </div>

            {(() => {
              const activePt = hoveredDay || (dailySeries.length > 0 ? dailySeries[dailySeries.length - 1] : null)
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  {activePt && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#f1f5f9', padding: '6px 12px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '12.5px', fontWeight: 800 }}>
                      <span style={{ color: '#0f172a' }}>Day {activePt.day}:</span>
                      <span style={{ color: '#0f766e' }}>Total {activePt.total.toFixed(1)} L</span>
                      <span style={{ color: '#cbd5e1' }}>|</span>
                      <span style={{ color: '#0284c7' }}>Morning {activePt.morning.toFixed(1)} L</span>
                      <span style={{ color: '#cbd5e1' }}>|</span>
                      <span style={{ color: '#d97706' }}>Evening {activePt.evening.toFixed(1)} L</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '12px', fontSize: '12px', fontWeight: 800 }}>
                    <span style={{ color: '#0f766e' }}>&#9679; Total</span>
                    <span style={{ color: '#0284c7' }}>&#9679; Morning</span>
                    <span style={{ color: '#d97706' }}>&#9679; Evening</span>
                  </div>
                </div>
              )
            })()}
          </div>

          {loading ? (
            <div style={{ padding: '48px 12px', textAlign: 'center', color: '#64748b', fontWeight: 700, background: '#f8fafc', borderRadius: '10px', fontSize: '13px' }}>
              Loading daily delivery pulse...
            </div>
          ) : dailySeries.length === 0 ? (
            <div style={{ padding: '48px 12px', textAlign: 'center', color: '#64748b', fontWeight: 700, background: '#f8fafc', borderRadius: '10px', fontSize: '13px' }}>
              No day-wise delivery records found for {monthNames[month - 1]} {year}.
            </div>
          ) : (() => {
            const maxDay = Math.ceil(Math.max(10, ...dailySeries.map(d => d.total)) / 5) * 5
            const svgW = 1040
            const svgH = 265
            const padL = 44, padR = 24, padT = 26, padB = 34
            const plotW = svgW - padL - padR
            const plotH = svgH - padT - padB
            const stepX = plotW / Math.max(1, dailySeries.length - 1)
            const pts = dailySeries.map((d, idx) => {
              const x = padL + (dailySeries.length === 1 ? plotW / 2 : idx * stepX)
              return {
                ...d,
                x,
                yTot: padT + plotH - (d.total / maxDay) * plotH,
                yAm: padT + plotH - (d.morning / maxDay) * plotH,
                yPm: padT + plotH - (d.evening / maxDay) * plotH
              }
            })
            const totLine = pts.map(p => `${p.x},${p.yTot}`).join(' ')
            const amLine = pts.map(p => `${p.x},${p.yAm}`).join(' ')
            const pmLine = pts.map(p => `${p.x},${p.yPm}`).join(' ')
            const totArea = `${pts[0].x},${padT + plotH} ${totLine} ${pts[pts.length - 1].x},${padT + plotH}`
            const showEvery = dailySeries.length > 20 ? 2 : 1
            return (
              <div style={{ background: '#f8fafc', borderRadius: '12px', border: '1px solid #e2e8f0', padding: '6px' }}>
                <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: '250px', display: 'block' }}>
                  <defs>
                    <linearGradient id="totPulseFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0f766e" stopOpacity="0.16" />
                      <stop offset="100%" stopColor="#0f766e" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
                    const gy = padT + plotH - t * plotH
                    return (
                      <g key={i}>
                        <line x1={padL} y1={gy} x2={svgW - padR} y2={gy} stroke="#e2e8f0" strokeDasharray={t === 0 ? undefined : '4 4'} />
                        <text x={padL - 8} y={gy + 4} textAnchor="end" fontSize="11" fill="#64748b" fontWeight="700">{Math.round(t * maxDay)}L</text>
                      </g>
                    )
                  })}
                  <polygon fill="url(#totPulseFill)" points={totArea} />
                  <polyline fill="none" stroke="#0f766e" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" points={totLine} />
                  <polyline fill="none" stroke="#0284c7" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" points={amLine} />
                  <polyline fill="none" stroke="#f59e0b" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" points={pmLine} />
                  {pts.map((p, idx) => {
                    const isActive = hoveredDay?.day === p.day
                    const showLabel = isActive || idx % showEvery === 0 || idx === pts.length - 1
                    return (
                      <g
                        key={p.day}
                        style={{ cursor: 'pointer' }}
                        onMouseEnter={() => setHoveredDay(p)}
                        onClick={() => setHoveredDay(p)}
                      >
                        {isActive && (
                          <line x1={p.x} y1={padT} x2={p.x} y2={padT + plotH} stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="3 3" />
                        )}
                        <circle cx={p.x} cy={p.yTot} r={isActive ? '6' : '4.2'} fill="#0f766e" stroke="#fff" strokeWidth="1.5" />
                        <circle cx={p.x} cy={p.yPm} r={isActive ? '5.5' : '3.8'} fill="#f59e0b" stroke="#fff" strokeWidth="1.4" />
                        <circle cx={p.x} cy={p.yAm} r={isActive ? '5.5' : '3.8'} fill="#0284c7" stroke="#fff" strokeWidth="1.4" />
                        {showLabel && (
                          <>
                            <text x={p.x} y={p.yTot - 8} textAnchor="middle" fontSize="11" fontWeight="900" fill="#0f766e">{p.total.toFixed(0)}</text>
                            <text x={p.x} y={p.yPm - 7} textAnchor="middle" fontSize="10" fontWeight="800" fill="#b45309">{p.evening.toFixed(0)}</text>
                            <text x={p.x} y={p.yAm + 14} textAnchor="middle" fontSize="10" fontWeight="800" fill="#0369a1">{p.morning.toFixed(0)}</text>
                          </>
                        )}
                        <text x={p.x} y={svgH - 9} textAnchor="middle" fontSize="11.5" fontWeight={isActive ? '900' : '700'} fill={isActive ? '#0f172a' : '#475569'}>
                          {p.day}
                        </text>
                        <rect x={p.x - stepX / 2} y={padT} width={Math.max(16, stepX)} height={plotH + 24} fill="transparent" />
                      </g>
                    )
                  })}
                </svg>
              </div>
            )
          })()}
        </div>

      {/* Customer & Vennapusa Ledger Matrix - Executive Edition */}
      {(() => {
        const maxRowMilk = Math.max(1, ...filteredRows.map(x => Number(x.MilkQuantity || 0)))
        const routeScopedRows = mergedRows.filter(r => {
          const isInactive = r.FullCust && r.FullCust.IsActive === false
          if (isInactive && Math.abs(r.NetDue) <= 0.01 && r.MonthBill <= 0.01 && r.VeenaPusaTotal <= 0.01) return false
          if (routeFilter === 'MORNING' && r.Shift !== 'MORNING' && r.Shift !== 'BOTH') return false
          if (routeFilter === 'EVENING' && r.Shift !== 'EVENING' && r.Shift !== 'BOTH') return false
          return true
        })
        const filterCounts = {
          ALL: routeScopedRows.length,
          VENNAPUSA: routeScopedRows.filter(r => r.VeenaPusaQty > 0 || r.VeenaPusaTotal > 0).length,
          DUE: routeScopedRows.filter(r => r.NetDue > 0.01).length,
          PAID: routeScopedRows.filter(r => r.NetDue <= 0.01).length
        }

        return (
          <div ref={matrixRef} style={{ background: '#fff', borderRadius: '16px', border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(15,23,42,0.05)', overflow: 'hidden' }}>
            {/* Top Matrix Banner */}
            <div style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              padding: '16px 20px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              borderBottom: '2px solid #f2c811'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h3 style={{ margin: 0, fontSize: '16.5px', fontWeight: 900, color: '#ffffff' }}>
                    Customer &amp; Vennapusa Ledger Matrix
                  </h3>
                  <span style={{ background: '#f2c811', color: '#0f172a', fontSize: '11.5px', fontWeight: 900, padding: '2px 9px', borderRadius: '999px' }}>
                    {filteredRows.length} Accounts
                  </span>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 900,
                    padding: '2px 9px',
                    borderRadius: '999px',
                    background: isCurrentUnfinalizedMonth ? '#fef3c7' : '#dcfce7',
                    color: isCurrentUnfinalizedMonth ? '#92400e' : '#15803d'
                  }}>
                    {isCurrentUnfinalizedMonth ? 'DRAFT BILL (Running)' : 'FINALIZED BILL'}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '3px' }}>
                  Click any customer row to open full daily delivery calendar &amp; payment history
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    placeholder="Search name or code..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    style={{
                      padding: '8px 30px 8px 12px',
                      borderRadius: '9px',
                      border: '1px solid #334155',
                      background: '#0f172a',
                      color: '#f8fafc',
                      minWidth: '195px',
                      fontSize: '13px',
                      fontWeight: 600,
                      outline: 'none'
                    }}
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontWeight: 900, fontSize: '13px' }}
                    >
                      &#10005;
                    </button>
                  )}
                </div>

                {[
                  { id: 'ALL', label: 'All', activeBg: '#f2c811', activeFg: '#0f172a' },
                  { id: 'VENNAPUSA', label: 'Vennapusa', activeBg: '#f59e0b', activeFg: '#0f172a' },
                  { id: 'DUE', label: 'Pending Due', activeBg: '#ef4444', activeFg: '#ffffff' },
                  { id: 'PAID', label: 'Settled / Adv', activeBg: '#16a34a', activeFg: '#ffffff' }
                ].map(f => {
                  const isOn = dueFilter === f.id
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setDueFilter(f.id)}
                      style={{
                        padding: '7px 12px',
                        borderRadius: '9px',
                        border: isOn ? 'none' : '1px solid #334155',
                        fontWeight: 800,
                        fontSize: '12px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        background: isOn ? f.activeBg : 'rgba(255,255,255,0.06)',
                        color: isOn ? f.activeFg : '#e2e8f0'
                      }}
                    >
                      <span>{f.label}</span>
                      <span style={{
                        fontSize: '10.5px',
                        padding: '1px 6px',
                        borderRadius: '999px',
                        background: isOn ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.12)',
                        color: 'inherit'
                      }}>
                        {filterCounts[f.id]}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {loading ? (
              <div style={{ padding: '36px', textAlign: 'center', color: '#64748b', fontWeight: 700 }}>Loading Ledger Matrix...</div>
            ) : filteredRows.length === 0 ? (
              <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                <div style={{ fontSize: '15px', fontWeight: 800, color: '#0f172a' }}>No customers match this filter</div>
                <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '4px' }}>Try clearing the search box or switching back to All accounts.</div>
                <button
                  type="button"
                  onClick={() => { setSearch(''); setDueFilter('ALL'); setRouteFilter('ALL') }}
                  style={{ marginTop: '12px', padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#0f172a', color: '#f2c811', fontWeight: 800, fontSize: '12.5px', cursor: 'pointer' }}
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#475569', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                      <th style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 800 }}>Customer</th>
                      <th style={{ padding: '12px 10px', textAlign: 'center', fontWeight: 800 }}>Route</th>
                      <th style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800 }}>Milk Volume</th>
                      <th style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800 }}>Vennapusa</th>
                      <th style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800 }}>Month Bill</th>
                      <th style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800 }}>Old Due</th>
                      <th style={{ padding: '12px 14px', textAlign: 'right', fontWeight: 800 }}>Paid</th>
                      <th style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 800 }}>Net Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((r, idx) => {
                      const mQty = Number(r.MilkQuantity || 0)
                      const barPct = Math.min(100, Math.round((mQty / maxRowMilk) * 100))
                      const hasVp = r.VeenaPusaQty > 0 || r.VeenaPusaTotal > 0
                      const isDue = r.NetDue > 0.01
                      const isAdv = r.NetDue < -0.01
                      return (
                        <tr
                          key={r.CustomerID}
                          onClick={() => setSelectedCustomer(r.FullCust)}
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            background: idx % 2 === 0 ? '#ffffff' : '#fafbfc',
                            cursor: 'pointer',
                            transition: 'background 0.15s'
                          }}
                          onMouseEnter={e => { e.currentTarget.style.background = '#eff6ff' }}
                          onMouseLeave={e => { e.currentTarget.style.background = idx % 2 === 0 ? '#ffffff' : '#fafbfc' }}
                        >
                          <td style={{ padding: '11px 14px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <span style={{
                                fontSize: '11px',
                                fontWeight: 800,
                                color: '#475569',
                                background: '#f1f5f9',
                                border: '1px solid #e2e8f0',
                                padding: '3px 7px',
                                borderRadius: '6px',
                                fontFamily: 'monospace'
                              }}>
                                {r.CustomerCode}
                              </span>
                              <div>
                                <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '13.5px' }}>{r.CustomerName}</div>
                                {r.FullCust?.ReferenceName && (
                                  <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>{r.FullCust.ReferenceName}</div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td style={{ padding: '11px 10px', textAlign: 'center' }}>
                            <span style={{
                              fontSize: '11px',
                              fontWeight: 800,
                              padding: '3px 9px',
                              borderRadius: '999px',
                              background: r.Shift === 'EVENING' ? '#eef2ff' : r.Shift === 'BOTH' ? '#dcfce7' : '#fef3c7',
                              color: r.Shift === 'EVENING' ? '#3730a3' : r.Shift === 'BOTH' ? '#15803d' : '#b45309'
                            }}>
                              {r.Shift === 'EVENING' ? 'PM' : r.Shift === 'BOTH' ? 'AM+PM' : 'AM'}
                            </span>
                          </td>

                          <td style={{ padding: '11px 14px', textAlign: 'right' }}>
                            <div style={{ fontWeight: 800, color: '#0369a1' }}>{mQty.toFixed(2)} L</div>
                            <div style={{ width: '68px', height: '4px', background: '#e2e8f0', borderRadius: '99px', marginLeft: 'auto', marginTop: '4px', overflow: 'hidden' }}>
                              <div style={{ width: `${barPct}%`, height: '100%', background: '#0284c7', borderRadius: '99px' }} />
                            </div>
                          </td>

                          <td style={{ padding: '11px 14px', textAlign: 'right' }}>
                            {hasVp ? (
                              <span style={{ display: 'inline-block', background: '#fffbeb', border: '1px solid #fde68a', color: '#b45309', fontWeight: 800, fontSize: '12px', padding: '3px 8px', borderRadius: '7px' }}>
                                {r.VeenaPusaQty.toFixed(2)} Kg &bull; &#8377;{r.VeenaPusaTotal.toFixed(0)}
                              </span>
                            ) : (
                              <span style={{ color: '#cbd5e1', fontWeight: 700 }}>&mdash;</span>
                            )}
                          </td>

                          <td style={{ padding: '11px 14px', textAlign: 'right', fontWeight: 800, color: '#0f172a' }}>
                            &#8377;{r.MonthBill.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                          </td>

                          <td style={{ padding: '11px 14px', textAlign: 'right', fontWeight: 700, color: r.OldDue > 0 ? '#b45309' : '#94a3b8' }}>
                            &#8377;{r.OldDue.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                          </td>

                          <td style={{ padding: '11px 14px', textAlign: 'right', fontWeight: 800, color: r.PaidAmt > 0 ? '#15803d' : '#94a3b8' }}>
                            &#8377;{r.PaidAmt.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                          </td>

                          <td style={{ padding: '11px 16px', textAlign: 'right' }}>
                            <span style={{
                              display: 'inline-block',
                              padding: '4px 10px',
                              borderRadius: '999px',
                              fontSize: '12px',
                              fontWeight: 900,
                              background: isDue ? '#fef2f2' : isAdv ? '#eff6ff' : '#f0fdf4',
                              color: isDue ? '#dc2626' : isAdv ? '#1d4ed8' : '#15803d',
                              border: `1px solid ${isDue ? '#fecaca' : isAdv ? '#bfdbfe' : '#bbf7d0'}`
                            }}>
                              {isDue
                                ? `\u20B9${r.NetDue.toLocaleString('en-IN', { maximumFractionDigits: 0 })} DUE`
                                : isAdv
                                  ? `\u20B9${Math.abs(r.NetDue).toLocaleString('en-IN', { maximumFractionDigits: 0 })} ADV`
                                  : 'SETTLED'}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: '#0f172a', color: '#ffffff', fontWeight: 900, fontSize: '13.5px' }}>
                      <td colSpan={2} style={{ padding: '13px 14px' }}>
                        TOTAL ({filteredRows.length} Accounts)
                      </td>
                      <td style={{ padding: '13px 14px', textAlign: 'right', color: '#38bdf8' }}>
                        {totals.litres.toFixed(2)} L
                      </td>
                      <td style={{ padding: '13px 14px', textAlign: 'right', color: '#fbbf24' }}>
                        {totals.vpQty.toFixed(2)} Kg (&bull; &#8377;{totals.vpTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })})
                      </td>
                      <td style={{ padding: '13px 14px', textAlign: 'right' }}>
                        &#8377;{totals.monthBill.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </td>
                      <td style={{ padding: '13px 14px', textAlign: 'right', color: '#fcd34d' }}>
                        &#8377;{totals.oldDue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </td>
                      <td style={{ padding: '13px 14px', textAlign: 'right', color: '#4ade80' }}>
                        &#8377;{totals.paid.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </td>
                      <td style={{ padding: '13px 16px', textAlign: 'right', color: '#f87171' }}>
                        &#8377;{totals.netDue.toLocaleString('en-IN', { maximumFractionDigits: 0 })} DUE
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        )
      })()}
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