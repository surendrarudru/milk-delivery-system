import { API_URL, TELUGU_MONTHS } from './utils/dairyShared'
import { useEffect, useMemo, useState } from 'react'
import DeliveryHistory from './DeliveryHistory'

export default function Reports() {
  const now = new Date()
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [customers, setCustomers] = useState([])
  const [monthlyRows, setMonthlyRows] = useState([])
  const [trendsData, setTrendsData] = useState([])
  const [search, setSearch] = useState('')
  const [dueFilter, setDueFilter] = useState('ALL')
  const [selectedCustomer, setSelectedCustomer] = useState(null)
  const [loading, setLoading] = useState(true)

  async function loadReports() {
    setLoading(true)
    try {
      const mCount = Math.max(1, (year - 2026) * 12 + (month - 10) + 1)
      const [sumRes, billRes, ovRes, trRes] = await Promise.all([
        fetch(`${API_URL}/customers-summary`),
        fetch(`${API_URL}/billing/monthly-summary/${year}/${month}`),
        fetch(`${API_URL}/reports/monthly-overview/${year}/${month}`),
        fetch(`${API_URL}/reports/trends?year=${year}&month=${month}&months=${mCount}`)
      ])
      if (sumRes.ok) setCustomers(await sumRes.json())
      const billJson = billRes.ok ? await billRes.json() : {}
      const ovJson = ovRes.ok ? await ovRes.json() : []
      const bRows = Array.isArray(billJson?.Rows) ? billJson.Rows : []
      if (bRows.some(x => x.Bill)) {
        const ovMap = {}
        if (Array.isArray(ovJson)) ovJson.forEach(o => { ovMap[o.CustomerID] = o })
        setMonthlyRows(bRows.map(x => {
          const ov = ovMap[x.CustomerID] || {}
          return {
            CustomerID: x.CustomerID,
            CustomerCode: x.CustomerCode,
            CustomerName: x.CustomerName,
            MilkQuantity: Number(x.Bill?.MilkQuantity ?? ov.TotalMilkQuantity ?? ov.MilkQuantity ?? 0),
            MonthTotal: Number(x.Bill?.MilkTotal || 0) + Number(x.Bill?.VeenaPusaTotal || 0),
            BillObj: x.Bill || null
          }
        }))
      } else {
        setMonthlyRows(Array.isArray(ovJson) ? ovJson.map(o => ({
          ...o,
          MilkQuantity: Number(o.TotalMilkQuantity ?? o.MilkQuantity ?? 0),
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

  const isCurrentUnfinalizedMonth = useMemo(() => {
    const d = new Date()
    const isCur = (year === d.getFullYear() && month === (d.getMonth() + 1))
    if (!isCur) return false
    return !monthlyRows.some(r => String(r.BillStatus || '').toLowerCase() === 'finalized')
  }, [year, month, monthlyRows])

  const mergedRows = useMemo(() => {
    const custMap = {}
    customers.forEach(c => { custMap[c.CustomerID] = c })
    const mMap = {}
    monthlyRows.forEach(r => { mMap[r.CustomerID] = r })
    const allIds = Array.from(new Set([...customers.map(c => c.CustomerID), ...monthlyRows.map(r => r.CustomerID)]))

    return allIds.map(cid => {
      const c = custMap[cid] || {}
      const r = mMap[cid] || {}
      const milkQty = Number(r.MilkQuantity ?? r.TotalLitres ?? 0)
      const monthBill = Number(r.MilkTotal ?? 0) + Number(r.VeenaPusaTotal ?? 0) || Number(r.CurrentMonthBill ?? 0)
      const oldDue = Number(r.PreviousDue ?? 0)
      const paidAmt = Number(r.AmountPaid ?? 0)

      // Business Logic:
      // 1) For current unfinalized month: Net Balance = finalized due from Customer Card (TotalDue - TotalAdvance), excluding current running draft bill.
      // 2) For finalized past months: Net Balance = Old Due + Month Bill - Paid.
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
        MilkQuantity: milkQty,
        MonthBill: Math.round(monthBill * 100) / 100,
        OldDue: Math.round(oldDue * 100) / 100,
        PaidAmt: Math.round(paidAmt * 100) / 100,
        NetDue: netDue,
        FullCust: c.CustomerID ? c : r
      }
    }).sort((a, b) => String(a.CustomerCode).localeCompare(String(b.CustomerCode)))
  }, [customers, monthlyRows, isCurrentUnfinalizedMonth])

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return mergedRows.filter(r => {
      const isInactive = r.FullCust && r.FullCust.IsActive === false
      if (isInactive && Math.abs(r.NetDue) <= 0.01 && r.MonthBill <= 0.01) return false
      if (dueFilter === 'DUE' && r.NetDue <= 0.01) return false
      if (dueFilter === 'PAID' && r.NetDue > 0.01) return false
      if (!q) return true
      return String(r.CustomerName || '').toLowerCase().includes(q) || String(r.CustomerCode || '').toLowerCase().includes(q)
    })
  }, [mergedRows, search, dueFilter])

  const totals = useMemo(() => filteredRows.reduce((acc, r) => {
    acc.litres += Number(r.MilkQuantity || 0)
    acc.monthBill += r.MonthBill
    acc.oldDue += r.OldDue
    acc.paid += r.PaidAmt
    if (r.NetDue > 0.01) acc.netDue += r.NetDue
    return acc
  }, { litres: 0, monthBill: 0, oldDue: 0, paid: 0, netDue: 0 }), [filteredRows])

  function downloadCsv() {
    const lines = ['Code,Customer Name,Milk Litres,Month Bill,Old Due,Paid,Net Balance']
    filteredRows.forEach(r => lines.push([r.CustomerCode, `"${String(r.CustomerName || '').replace(/"/g, '""')}"`, Number(r.MilkQuantity || 0).toFixed(2), r.MonthBill.toFixed(2), r.OldDue.toFixed(2), r.PaidAmt.toFixed(2), r.NetDue.toFixed(2)].join(',')))
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' }))
    a.download = `Milk_Report_${year}_${String(month).padStart(2, '0')}.csv`
    a.click()
  }
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

  return (
    <div style={{ display: 'grid', gap: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', background: '#fff', padding: '16px 20px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '20px' }}>{monthNames[month - 1]} {year} ({TELUGU_MONTHS[month - 1]}) — Business Report</h2>
          <p style={{ margin: '2px 0 0', fontSize: '13px', color: '#64748b' }}>Monthly delivery volume, collections, and net customer balances</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <select value={month} onChange={e => setMonth(Number(e.target.value))} style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 700 }}>
            {monthNames.map((m, idx) => <option key={m} value={idx + 1}>{m}</option>)}
          </select>
          <select value={year} onChange={e => setYear(Number(e.target.value))} style={{ padding: '9px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 700 }}>
            {[2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <button type="button" onClick={downloadCsv} style={{ padding: '9px 14px', borderRadius: '8px', border: '1px solid #0f766e', background: '#f0fdfa', color: '#0f766e', fontWeight: 700, cursor: 'pointer' }}>
            &#x1F4E5; Export Excel (CSV)
          </button>
          <button type="button" onClick={() => window.print()} style={{ padding: '9px 14px', borderRadius: '8px', border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
            &#x1F5A8; Print Report
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px' }}>
        <div style={{ background: '#fff', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '12.5px', color: '#64748b', fontWeight: 700 }}>Total Milk Delivered</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>{totals.litres.toFixed(2)} L</div>
        </div>
        <div style={{ background: '#fff', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '12.5px', color: '#64748b', fontWeight: 700 }}>{monthNames[month - 1]} Bill Total</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#0f766e', marginTop: '4px' }}>&#8377;{totals.monthBill.toFixed(2)}</div>
        </div>
        <div style={{ background: '#fff', padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '12.5px', color: '#64748b', fontWeight: 700 }}>Total Collected</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#15803d', marginTop: '4px' }}>&#8377;{totals.paid.toFixed(2)}</div>
        </div>
        <div style={{ background: '#fef2f2', padding: '16px', borderRadius: '12px', border: '1px solid #fecaca' }}>
          <div style={{ fontSize: '12.5px', color: '#991b1b', fontWeight: 700 }}>Total Pending Due</div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#dc2626', marginTop: '4px' }}>&#8377;{totals.netDue.toFixed(2)}</div>
        </div>
      </div>

      {trendsData.length > 0 && (() => {
        const maxMoney = Math.max(1000, ...trendsData.flatMap(d => [d.TotalRevenue, d.Collected, d.PendingDue]))
        const maxLitres = Math.max(10, ...trendsData.map(d => d.MilkLitres))
        const svgW = 540, svgH = 200, padL = 48, padR = 16, padT = 18, padB = 32
        const plotW = svgW - padL - padR, plotH = svgH - padT - padB
        const stepX = plotW / Math.max(1, trendsData.length - 1)
        const pts = trendsData.map((d, idx) => ({
          x: padL + (trendsData.length === 1 ? plotW / 2 : idx * stepX),
          y: padT + plotH - (d.MilkLitres / maxLitres) * plotH,
          ...d
        }))
        const polyPts = pts.map(p => `${p.x},${p.y}`).join(' ')
        return (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: '16px' }}>
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                <strong style={{ fontSize: '15.5px' }}>&#x1F4CA; Revenue vs Collected vs Due (Since Oct 2026)</strong>
                <div style={{ display: 'flex', gap: '8px', fontSize: '11.5px', fontWeight: 700 }}>
                  <span style={{ color: '#0f766e' }}>&#9632; Bill</span>
                  <span style={{ color: '#16a34a' }}>&#9632; Paid</span>
                  <span style={{ color: '#dc2626' }}>&#9632; Due</span>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${trendsData.length}, 1fr)`, gap: '8px', alignItems: 'end', height: '175px', padding: '10px 6px 4px', background: '#f8fafc', borderRadius: '10px' }}>
                {trendsData.map(d => (
                  <div key={d.Label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '3px', height: '132px' }} title={`${d.Label}: Bill \u20B9${d.TotalRevenue} | Paid \u20B9${d.Collected} | Due \u20B9${d.PendingDue}`}>
                      <div style={{ width: '12px', height: `${Math.max(4, Math.round((d.TotalRevenue / maxMoney) * 126))}px`, background: '#0f766e', borderRadius: '3px 3px 0 0' }} />
                      <div style={{ width: '12px', height: `${Math.max(4, Math.round((d.Collected / maxMoney) * 126))}px`, background: '#16a34a', borderRadius: '3px 3px 0 0' }} />
                      <div style={{ width: '12px', height: `${Math.max(4, Math.round((d.PendingDue / maxMoney) * 126))}px`, background: '#dc2626', borderRadius: '3px 3px 0 0' }} />
                    </div>
                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#334155' }}>{d.Label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '16px' }}>
              <div style={{ marginBottom: '10px' }}>
                <strong style={{ fontSize: '15.5px' }}>&#x1F4C8; Monthly Milk Volume (Litres)</strong>
              </div>
              <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: '175px', background: '#f8fafc', borderRadius: '10px' }}>
                {[0, 0.5, 1].map((t, i) => {
                  const gy = padT + plotH - t * plotH
                  return (
                    <g key={i}>
                      <line x1={padL} y1={gy} x2={svgW - padR} y2={gy} stroke="#cbd5e1" strokeDasharray="3 3" />
                      <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10.5" fill="#64748b" fontWeight="700">{Math.round(t * maxLitres)}L</text>
                    </g>
                  )
                })}
                <polyline fill="none" stroke="#0f766e" strokeWidth="3" points={polyPts} />
                {pts.map(p => (
                  <g key={p.Label}>
                    <circle cx={p.x} cy={p.y} r="5" fill="#0f4c2e" stroke="#fff" strokeWidth="2" />
                    <text x={p.x} y={p.y - 8} textAnchor="middle" fontSize="10.5" fontWeight="800" fill="#0f4c2e">{Math.round(p.MilkLitres)}L</text>
                    <text x={p.x} y={svgH - 8} textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">{p.Label}</text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        )
      })()}
      <div style={{ background: '#fff', padding: '18px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <h3 style={{ margin: 0 }}>{monthNames[month - 1]} {year} — Customer Summary ({filteredRows.length})</h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input type="text" placeholder="Search name or code..." value={search} onChange={e => setSearch(e.target.value)} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', minWidth: '180px' }} />
            {[
              { id: 'ALL', label: 'All' },
              { id: 'DUE', label: 'Pending Due' },
              { id: 'PAID', label: 'Settled / Adv' }
            ].map(f => (
              <button key={f.id} type="button" onClick={() => setDueFilter(f.id)} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 700, cursor: 'pointer', background: dueFilter === f.id ? '#0f766e' : '#f8fafc', color: dueFilter === f.id ? '#fff' : '#334155' }}>
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? <p>Loading report...</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '10px' }}>Code</th>
                  <th style={{ padding: '10px' }}>Customer Name</th>
                  <th style={{ padding: '10px' }}>Milk (L)</th>
                  <th style={{ padding: '10px' }}>Month Bill</th>
                  <th style={{ padding: '10px' }}>Old Due</th>
                  <th style={{ padding: '10px' }}>Paid</th>
                  <th style={{ padding: '10px' }}>Net Balance</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map(r => (
                  <tr key={r.CustomerID} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px', fontWeight: 700, color: '#64748b' }}>{r.CustomerCode}</td>
                    <td style={{ padding: '10px' }}>
                      <button type="button" onClick={() => setSelectedCustomer(r.FullCust)} style={{ background: 'none', border: 'none', color: '#0f766e', fontWeight: 700, cursor: 'pointer', padding: 0, textAlign: 'left' }}>
                        {r.CustomerName}
                      </button>
                    </td>
                    <td style={{ padding: '10px' }}>{Number(r.MilkQuantity || 0).toFixed(2)} L</td>
                    <td style={{ padding: '10px', fontWeight: 600 }}>&#8377;{r.MonthBill.toFixed(2)}</td>
                    <td style={{ padding: '10px', color: r.OldDue > 0 ? '#b45309' : '#64748b' }}>&#8377;{r.OldDue.toFixed(2)}</td>
                    <td style={{ padding: '10px', color: '#15803d', fontWeight: 600 }}>&#8377;{r.PaidAmt.toFixed(2)}</td>
                    <td style={{ padding: '10px', fontWeight: 800, color: r.NetDue > 0.01 ? '#dc2626' : '#15803d' }}>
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
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }}>
          <div style={{ background: '#fff', borderRadius: '16px', maxWidth: '880px', width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>{selectedCustomer.CustomerName} ({selectedCustomer.CustomerCode}) — Delivery History</h3>
              <button type="button" onClick={() => setSelectedCustomer(null)} style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#f8fafc', fontWeight: 700, cursor: 'pointer' }}>Close</button>
            </div>
            <DeliveryHistory customer={selectedCustomer} />
          </div>
        </div>
      )}
    </div>
  )
}
