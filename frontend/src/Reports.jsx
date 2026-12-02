import { API_URL, safeStorage, openWhatsAppMessage } from './utils/dairyShared'
import { useEffect, useState } from 'react'
import DeliveryHistory from './DeliveryHistory'
import './CustomerMaster.css'


export default function Reports() {
  const today = new Date()
  const [selectedMonth, setSelectedMonth] = useState(today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0'))
  const [customers, setCustomers] = useState([])
  const [balances, setBalances] = useState({})
  const [monthlySummaries, setMonthlySummaries] = useState([])
  const [trendsData, setTrendsData] = useState([])
  const [balanceFilter, setBalanceFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [calendarCustomer, setCalendarCustomer] = useState(null)

  const [year, month] = selectedMonth.split('-').map(Number)

  async function loadReportsData() {
    setLoading(true); setError('')
    try {
      const [sumRes, ovRes, trRes] = await Promise.all([
        fetch(API_URL + '/customers-summary'),
        fetch(API_URL + '/reports/monthly-overview/' + year + '/' + month),
        fetch(API_URL + '/reports/trends?year=' + year + '&month=' + month + '&months=' + Math.max(3, (year - 2026) * 12 + (month - 10) + 1))
      ])
      if (!sumRes.ok) throw new Error('Customers summary load failed')
      const sumData = await sumRes.json()
      const customerList = Array.isArray(sumData) ? sumData : []
      setCustomers(customerList)
      setBalances(Object.fromEntries(customerList.map(c => [c.CustomerID, c])))

      if (ovRes.ok) {
        const ovData = await ovRes.json()
        setMonthlySummaries(Array.isArray(ovData) ? ovData : [])
      } else {
        setMonthlySummaries([])
      }
      if (trRes && trRes.ok) {
        const trData = await trRes.json()
        setTrendsData(Array.isArray(trData) ? trData : [])
      }
    } catch (err) { setError(err.message || 'Reports load failed') } finally { setLoading(false) }
  }

  useEffect(() => { loadReportsData() }, [selectedMonth])

  const fmtINR = amt => Number(amt || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fmtAcc = amt => { const v = Number(amt || 0); return v > 0 ? fmtINR(v) + ' Due' : v < 0 ? fmtINR(Math.abs(v)) + ' Adv' : '₹0.00' }

  const totalOutstanding = Object.values(balances).reduce((s, x) => s + Number(x?.TotalDue || 0), 0)
  const totalAdvance = Object.values(balances).reduce((s, x) => s + Number(x?.TotalAdvance || 0), 0)
  const totalMilkLitres = monthlySummaries.reduce((s, x) => s + x.MilkTotalQuantity, 0)
  const totalMilkRevenue = monthlySummaries.reduce((s, x) => s + x.MilkTotal, 0)
  const totalVeenaKg = monthlySummaries.reduce((s, x) => s + x.VeenaPusaTotalQuantity, 0)
  const totalVeenaRevenue = monthlySummaries.reduce((s, x) => s + x.VeenaPusaTotal, 0)

  const q = search.toLowerCase().trim()
  const matchSearch = c => !q || [c.CustomerName, c.CustomerCode, c.ReferenceName, c.MobileNumber].some(v => (v || '').toLowerCase().includes(q))

  const filteredBalanceCustomers = customers.filter(c => {
    if (!matchSearch(c)) return false
    const st = String(balances[c.CustomerID]?.PaymentStatus || '').toUpperCase()
    if (balanceFilter === 'DUE') return st === 'DUE'
    if (balanceFilter === 'ADVANCE') return st === 'ADVANCE'
    if (balanceFilter === 'NO DUE') return st === 'NO DUE'
    return true
  })

  const filteredSummaries = monthlySummaries.filter(matchSearch)
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  function sendDueReminder(customer, dueAmt) {
    const clean = String(customer.MobileNumber || '').replace(/\D/g, '')
    if (clean.length < 10) return alert('ఈ కస్టమర్‌కు మొబైల్ నంబర్ లేదు.')
    const text = `*పాల ఖాతా బకాయి రిమైండర్*\nనమస్తే *${customer.CustomerName || ''}* గారు, మీ ఖాతాలో ప్రస్తుత బకాయి ${fmtINR(dueAmt)} ఉంది. దయచేసి త్వరగా చెల్లించగలరు. ధన్యవాదాలు! \u{1F64F}`
    window.open(['https:/', 'wa.me', '91' + clean.slice(-10)].join('/') + '?text=' + encodeURIComponent(text), '_blank', 'noopener,noreferrer')
  }

  function downloadBalancesCSV() {
    const rows = [['Code', 'Customer Name', 'Reference', 'Mobile', 'Opening Bal', 'Milk Bal', 'Veena Pusa Bal', 'Status', 'Net Amount']]
    filteredBalanceCustomers.forEach(c => {
      const b = balances[c.CustomerID] || {}; const a = b.AccountBalances || {}
      rows.push([c.CustomerCode, c.CustomerName, c.ReferenceName || '', c.MobileNumber || '', a.OpeningBalance || 0, a.Milk || 0, a.VeenaPusa || 0, b.PaymentStatus || '', b.StatusAmount || 0])
    })
    const csv = rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n')
    const link = document.createElement('a'); link.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv)
    link.download = 'Customer_Balances_' + selectedMonth + '.csv'; link.click()
  }

  function printDueOnlyReport() {
    const dueList = customers
      .map(c => ({ ...c, bal: balances[c.CustomerID] }))
      .filter(c => String(c.bal?.PaymentStatus || '').toUpperCase() === 'DUE' && Number(c.bal?.StatusAmount || 0) > 0)

    const grandDue = dueList.reduce((s, c) => s + Number(c.bal?.StatusAmount || 0), 0)
    const rowsHtml = dueList.map((c, idx) => {
      const a = c.bal?.AccountBalances || {}
      return '<tr><td>' + (idx + 1) + '</td><td>' + c.CustomerCode + '</td><td><strong>' + (c.CustomerName || '') + '</strong></td><td>' + (c.ReferenceName || '-') + '</td><td>' + (c.MobileNumber || '-') + '</td><td style="text-align:right">₹' + Number(a.OpeningBalance || 0).toFixed(2) + '</td><td style="text-align:right">₹' + Number(a.Milk || 0).toFixed(2) + '</td><td style="text-align:right">₹' + Number(a.VeenaPusa || 0).toFixed(2) + '</td><td style="text-align:right;font-weight:700;color:#b91c1c">₹' + Number(c.bal?.StatusAmount || 0).toFixed(2) + '</td></tr>'
    }).join('')

    const w = window.open('', '_blank')
    if (!w) return alert('Please allow pop-ups to print the report.')
    w.document.write('<html><head><title>Pending Dues Report - ' + monthLabel + '</title><style>body{font-family:Segoe UI,Arial,sans-serif;padding:18px;color:#0f172a}.hdr{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f4c2e;padding-bottom:10px;margin-bottom:14px}.hdr h2{margin:0;color:#0f4c2e;font-size:20px}.hdr p{margin:3px 0 0;font-size:12px;color:#475569}.badge{background:#fef3c7;border:1px solid #f59e0b;padding:8px 14px;border-radius:8px;text-align:right}.badge strong{font-size:18px;color:#b45309;display:block}table{width:100%;border-collapse:collapse;font-size:11.5px}th{background:#0f4c2e;color:#fff;padding:7px 8px;text-align:left;white-space:nowrap}td{padding:6px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap}tr:nth-child(even){background:#f8fafc}.tot td{background:#fef3c7;font-weight:800;font-size:13px;border-top:2px solid #0f4c2e;padding:9px 8px}@media print{@page{size:A4 portrait;margin:10mm}}</style></head><body><div class="hdr"><div><h2>🥛 Milk Manager — Pending Customer Dues Report</h2><p>Month: ' + monthLabel + ' | Printed: ' + new Date().toLocaleDateString('en-IN') + ' | Pending Customers: ' + dueList.length + '</p></div><div class="badge"><span style="font-size:11px">Total Pending Due</span><strong>' + fmtINR(grandDue) + '</strong></div></div><table><thead><tr><th>#</th><th>Code</th><th>Customer Name</th><th>Reference</th><th>Mobile</th><th style="text-align:right">Opening</th><th style="text-align:right">Milk</th><th style="text-align:right">Veena Pusa</th><th style="text-align:right">Total Due</th></tr></thead><tbody>' + rowsHtml + '<tr class="tot"><td colspan="8">Grand Total (' + dueList.length + ' Pending Customers)</td><td style="text-align:right;color:#b91c1c">' + fmtINR(grandDue) + '</td></tr></tbody></table></body></html>')
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300)
  }
  const cardBox = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '20px', marginBottom: '24px', textAlign: 'left' }

  return (
    <div className="customer-master" style={{ textAlign: 'left' }}>
      <div className="customer-master-header">
        <div>
          <h2>Business Reports & Summaries</h2>
          <p>Outstanding Balances & Monthly Delivery Overview</p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="month" value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)} style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px' }} />
          <button type="button" className="cancel-btn" onClick={downloadBalancesCSV}>📥 Export CSV</button>
          <button type="button" className="cancel-btn" onClick={printDueOnlyReport}>🖨️ Print Due Report (PDF)</button>
          <button type="button" className="add-customer-btn" onClick={loadReportsData} disabled={loading}>{loading ? 'Loading...' : 'Refresh'}</button>
        </div>
      </div>

      {error && <div className="customer-error">{error}</div>}

      <div className="customer-summary-grid">
        <div className="customer-summary-card" onClick={() => setBalanceFilter('DUE')}>
          <span>Total Outstanding Due</span>
          <h3 style={{ color: '#b42318' }}>{fmtINR(totalOutstanding)}</h3>
        </div>
        <div className="customer-summary-card" onClick={() => setBalanceFilter('ADVANCE')}>
          <span>Total Customer Advance</span>
          <h3 style={{ color: '#1d4ed8' }}>{fmtINR(totalAdvance)}</h3>
        </div>
        <div className="customer-summary-card">
          <span>{monthLabel} Milk</span>
          <h3>{totalMilkLitres.toFixed(2)} L</h3>
          <span style={{ marginTop: '4px', color: '#15803d' }}>{fmtINR(totalMilkRevenue)}</span>
        </div>
        <div className="customer-summary-card">
          <span>{monthLabel} Veena Pusa</span>
          <h3>{totalVeenaKg.toFixed(2)} KG</h3>
          <span style={{ marginTop: '4px', color: '#15803d' }}>{fmtINR(totalVeenaRevenue)}</span>
        </div>
      </div>

      {trendsData.length > 0 && (() => {
        const maxMoney = Math.max(1000, ...trendsData.flatMap(d => [d.TotalRevenue, d.Collected, d.PendingDue]))
        const maxLitres = Math.max(10, ...trendsData.map(d => d.MilkLitres))
        const svgW = 540, svgH = 210, padL = 48, padR = 16, padT = 18, padB = 34
        const plotW = svgW - padL - padR, plotH = svgH - padT - padB
        const stepX = plotW / Math.max(1, trendsData.length - 1)
        const pts = trendsData.map((d, idx) => {
          const x = padL + (trendsData.length === 1 ? plotW / 2 : idx * stepX)
          const y = padT + plotH - (d.MilkLitres / maxLitres) * plotH
          return { x, y, ...d }
        })
        const polyPts = pts.map(p => `${p.x},${p.y}`).join(' ')
        const areaPts = `${pts[0].x},${padT + plotH} ${polyPts} ${pts[pts.length - 1].x},${padT + plotH}`

        return (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(330px, 1fr))', gap: '18px', marginBottom: '22px' }}>
            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16.5px', color: '#0f172a' }}>&#x1F4CA; Revenue vs Collections vs Due (Since Oct 2026)</h3>
                  <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748b' }}>Monthly Billing, Received Payments & Pending Balance</p>
                </div>
                <div style={{ display: 'flex', gap: '10px', fontSize: '11.5px', fontWeight: 700 }}>
                  <span style={{ color: '#0f766e' }}>&#9632; Revenue</span>
                  <span style={{ color: '#16a34a' }}>&#9632; Collected</span>
                  <span style={{ color: '#dc2626' }}>&#9632; Pending Due</span>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${trendsData.length}, 1fr)`, gap: '8px', alignItems: 'end', height: '190px', padding: '12px 6px 4px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                {trendsData.map(d => {
                  const hRev = Math.max(4, Math.round((d.TotalRevenue / maxMoney) * 135))
                  const hCol = Math.max(4, Math.round((d.Collected / maxMoney) * 135))
                  const hDue = Math.max(4, Math.round((d.PendingDue / maxMoney) * 135))
                  return (
                    <div key={d.Label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: '3px', height: '142px' }} title={`${d.Label}: Revenue ?${d.TotalRevenue} | Collected ?${d.Collected} | Due ?${d.PendingDue}`}>
                        <div style={{ width: '12px', height: `${hRev}px`, background: '#0f766e', borderRadius: '4px 4px 0 0' }} />
                        <div style={{ width: '12px', height: `${hCol}px`, background: '#16a34a', borderRadius: '4px 4px 0 0' }} />
                        <div style={{ width: '12px', height: `${hDue}px`, background: '#dc2626', borderRadius: '4px 4px 0 0' }} />
                      </div>
                      <span style={{ fontSize: '11px', fontWeight: 700, color: '#334155' }}>{d.Label}</span>
                    </div>
                  )
                })}
              </div>
            </div>

            <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '14px', padding: '18px' }}>
              <div style={{ marginBottom: '10px' }}>
                <h3 style={{ margin: 0, fontSize: '16.5px', color: '#0f172a' }}>&#x1F4C8; Milk Volume Trend in Litres (Since Oct 2026)</h3>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#64748b' }}>Total monthly delivered milk litres across all customers</p>
              </div>
              <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: '190px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                <defs>
                  <linearGradient id="milkAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0f766e" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#0f766e" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {[0, 0.5, 1].map((t, i) => {
                  const gy = padT + plotH - t * plotH
                  return (
                    <g key={i}>
                      <line x1={padL} y1={gy} x2={svgW - padR} y2={gy} stroke="#cbd5e1" strokeDasharray="3 3" strokeWidth="1" />
                      <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10.5" fill="#64748b" fontWeight="700">{Math.round(t * maxLitres)}L</text>
                    </g>
                  )
                })}
                <polygon points={areaPts} fill="url(#milkAreaGrad)" />
                <polyline fill="none" stroke="#0f766e" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={polyPts} />
                {pts.map(p => (
                  <g key={p.Label}>
                    <circle cx={p.x} cy={p.y} r="5" fill="#0f4c2e" stroke="#fff" strokeWidth="2" />
                    <text x={p.x} y={p.y - 9} textAnchor="middle" fontSize="10.5" fontWeight="800" fill="#0f4c2e">{Math.round(p.MilkLitres)}L</text>
                    <text x={p.x} y={svgH - 10} textAnchor="middle" fontSize="11" fontWeight="700" fill="#334155">{p.Label}</text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        )
      })()}

      <div className="customer-toolbar">
        <input type="text" placeholder="Search customer name, code, reference, or mobile..." value={search} onChange={e => setSearch(e.target.value)} />
        <select value={balanceFilter} onChange={e => setBalanceFilter(e.target.value)}>
          <option value="All">All Customers ({customers.length})</option>
          <option value="DUE">Only Due</option>
          <option value="ADVANCE">Only Advance</option>
          <option value="NO DUE">No Due</option>
        </select>
      </div>

      <div style={cardBox}>
        <div style={{ marginBottom: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '18px', color: '#0f172a' }}>Customer Balance Summary (Ledger) — {filteredBalanceCustomers.length}</h3>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>Account-wise Opening Balance, Milk & Veena Pusa Dues / Advances</p>
        </div>

        <div className="bill-table-wrapper">
          <table className="bill-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Customer Name</th>
                <th>Reference</th>
                <th>Opening Bal</th>
                <th>Milk Bal</th>
                <th>Veena Pusa Bal</th>
                <th>Net Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredBalanceCustomers.map(c => {
                const bal = balances[c.CustomerID]
                const acc = bal?.AccountBalances || {}
                const st = String(bal?.PaymentStatus || 'UNAVAILABLE').toUpperCase()
                const amt = Number(bal?.StatusAmount || 0)
                const cls = st === 'DUE' ? 'due' : st === 'ADVANCE' ? 'advance' : st === 'NO DUE' ? 'no-due' : 'unavailable'
                const txt = st === 'DUE' ? fmtINR(amt) + ' DUE' : st === 'ADVANCE' ? fmtINR(amt) + ' ADVANCE' : st === 'NO DUE' ? 'NO DUE' : 'Unavailable'
                return (
                  <tr key={c.CustomerID}>
                    <td>{c.CustomerCode}</td>
                    <td><strong>{c.CustomerName || 'Unnamed'}</strong></td>
                    <td>{c.ReferenceName || '-'}</td>
                    <td>{fmtAcc(acc.OpeningBalance)}</td>
                    <td>{fmtAcc(acc.Milk)}</td>
                    <td>{fmtAcc(acc.VeenaPusa)}</td>
                    <td><span className={'card-payment-status ' + cls}>{txt}</span></td>
                    <td>
                      {st === 'DUE' && c.MobileNumber ? (
                        <button type="button" onClick={() => sendDueReminder(c, amt)} style={{ padding: '5px 10px', background: '#dcfce7', color: '#15803d', border: '1px solid #86efac', borderRadius: '6px', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
                          💬 Remind
                        </button>
                      ) : '-'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div style={cardBox}>
        <div style={{ marginBottom: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '18px', color: '#0f172a' }}>{monthLabel} — Customer Delivery Summary</h3>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>Tap any customer name below to view their live monthly delivery calendar</p>
        </div>

        <div className="bill-table-wrapper">
          <table className="bill-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Customer Name</th>
                <th>Milk Qty (L)</th>
                <th>Milk Amount</th>
                <th>Veena Pusa (KG)</th>
                <th>Veena Pusa Amount</th>
                <th>Month Total</th>
              </tr>
            </thead>
            <tbody>
              {filteredSummaries.map(item => (
                <tr key={item.CustomerID}>
                  <td>{item.CustomerCode}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setCalendarCustomer(item)}
                      style={{ background: 'none', border: 'none', padding: 0, color: '#0f766e', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', fontSize: '14px', textAlign: 'left' }}
                    >
                      {item.CustomerName || 'Unnamed'}
                    </button>
                  </td>
                  <td>{item.MilkTotalQuantity.toFixed(2)} L</td>
                  <td>{fmtINR(item.MilkTotal)}</td>
                  <td>{item.VeenaPusaTotalQuantity.toFixed(2)} KG</td>
                  <td>{fmtINR(item.VeenaPusaTotal)}</td>
                  <td><strong>{fmtINR(item.MonthTotal)}</strong></td>
                </tr>
              ))}
              <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
                <td colSpan="2">Total ({filteredSummaries.length} Customers)</td>
                <td>{filteredSummaries.reduce((s, x) => s + x.MilkTotalQuantity, 0).toFixed(2)} L</td>
                <td>{fmtINR(filteredSummaries.reduce((s, x) => s + x.MilkTotal, 0))}</td>
                <td>{filteredSummaries.reduce((s, x) => s + x.VeenaPusaTotalQuantity, 0).toFixed(2)} KG</td>
                <td>{fmtINR(filteredSummaries.reduce((s, x) => s + x.VeenaPusaTotal, 0))}</td>
                <td style={{ color: '#0f4c2e' }}>{fmtINR(filteredSummaries.reduce((s, x) => s + x.MonthTotal, 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {calendarCustomer && (
        <div className="customer-modal-overlay" onClick={() => setCalendarCustomer(null)}>
          <div className="customer-modal" style={{ maxWidth: '760px' }} onClick={e => e.stopPropagation()}>
            <div className="customer-modal-header">
              <h2>📅 {calendarCustomer.CustomerName} — {monthLabel} Calendar</h2>
              <button type="button" onClick={() => setCalendarCustomer(null)}>✕</button>
            </div>
            <DeliveryHistory customer={calendarCustomer} initialYear={year} initialMonth={month} />
          </div>
        </div>
      )}
    </div>
  )
}
