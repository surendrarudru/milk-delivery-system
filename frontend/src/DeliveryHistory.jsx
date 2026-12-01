import { useEffect, useState } from 'react'
import './DeliveryHistory.css'

const isLocal = window.location.hostname === 'localhost' || window.location.hostname.startsWith('192.168.')
const API_URL = import.meta.env.VITE_API_URL || (isLocal ? 'http://' + window.location.hostname + ':8000' : 'https://milk-delivery-api-bn26.onrender.com')

export default function DeliveryHistory({ customer, initialYear = null, initialMonth = null }) {
  const today = new Date()
  const [year, setYear] = useState(initialYear || today.getFullYear())
  const [month, setMonth] = useState(initialMonth || today.getMonth() + 1)
  const [calendarData, setCalendarData] = useState(null)
  const [selectedDate, setSelectedDate] = useState(
    (initialYear || today.getFullYear()) + '-' + String(initialMonth || today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0')
  )
  const [historyData, setHistoryData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [error, setError] = useState('')
  const [editingRecord, setEditingRecord] = useState(null)
  const [editForm, setEditForm] = useState({ DeliveryStatus: 'Delivered', MilkQuantity: 0, VeenaPusaDelivered: false, VeenaPusaQuantity: 0, Notes: '' })
  const [savingCorrection, setSavingCorrection] = useState(false)
  const [correctionMessage, setCorrectionMessage] = useState('')
  const [gridEditMode, setGridEditMode] = useState(false)
  const [gridSession, setGridSession] = useState(customer?.EveningDelivery && !customer?.MorningDelivery ? 'Evening' : 'Morning')
  const [gridValues, setGridValues] = useState({})
  const [savingGrid, setSavingGrid] = useState(false)

  useEffect(() => {
    if (initialYear) setYear(initialYear)
    if (initialMonth) setMonth(initialMonth)
  }, [customer?.CustomerID, initialYear, initialMonth])

  useEffect(() => {
    if (!customer?.CustomerID) return
    async function loadCalendar() {
      setLoading(true); setError('')
      try {
        const res = await fetch(API_URL + '/customers/' + customer.CustomerID + '/delivery-calendar/' + year + '/' + month)
        if (!res.ok) throw new Error('Calendar load failed.')
        setCalendarData(await res.json())
      } catch (err) { setError(err.message); setCalendarData(null) } finally { setLoading(false) }
    }
    loadCalendar()
  }, [customer?.CustomerID, year, month])

  useEffect(() => {
    if (!customer?.CustomerID || !selectedDate) return
    async function loadHistory() {
      setHistoryLoading(true); setHistoryData(null)
      try {
        const res = await fetch(API_URL + '/customers/' + customer.CustomerID + '/delivery-history/' + selectedDate)
        if (!res.ok) throw new Error('Selected date details load failed.')
        setHistoryData(await res.json())
      } catch (err) { setHistoryData({ error: err.message }) } finally { setHistoryLoading(false) }
    }
    loadHistory()
  }, [customer?.CustomerID, selectedDate])

  function loadGridForSession(sess) {
    setGridSession(sess)
    const vals = {}
    for (let d = 1; d <= totalDays; d++) {
      const ds = year + '-' + String(month).padStart(2, '0') + '-' + String(d).padStart(2, '0')
      const dayObj = calendarData?.Days?.find(x => x.Date === ds)
      const rec = dayObj?.[sess]
      vals[ds] = rec?.DeliveryStatus === 'Delivered' ? Number(rec.MilkQuantity || 0) : 0
    }
    setGridValues(vals)
  }

  function openQuickGridEditor() {
    const defSess = customer?.EveningDelivery && !customer?.MorningDelivery ? 'Evening' : 'Morning'
    loadGridForSession(defSess)
    setGridEditMode(true)
    setCorrectionMessage('')
  }

  function stepGridDay(ds, delta) {
    setGridValues(p => ({ ...p, [ds]: Math.max(0, Math.round((Number(p[ds] || 0) + delta) * 100) / 100) }))
  }

  function fillAllGrid(qty) {
    const vals = {}
    for (let d = 1; d <= totalDays; d++) {
      vals[year + '-' + String(month).padStart(2, '0') + '-' + String(d).padStart(2, '0')] = Number(qty || 0)
    }
    setGridValues(vals)
  }

  async function saveQuickMonthGrid() {
    if (!customer?.CustomerID) return
    setSavingGrid(true); setCorrectionMessage('')
    try {
      const Days = Object.entries(gridValues).map(([DeliveryDate, MilkQuantity]) => ({ DeliveryDate, MilkQuantity: Number(MilkQuantity || 0) }))
      const res = await fetch(`${API_URL}/customers/${customer.CustomerID}/delivery-month-bulk`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ Session: gridSession, Days })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'Month grid save failed')
      setGridEditMode(false)
      setCorrectionMessage(`Saved ${monthName} ${year} (${gridSession}) full month grid!`)
      const cRes = await fetch(`${API_URL}/customers/${customer.CustomerID}/delivery-calendar/${year}/${month}`)
      if (cRes.ok) setCalendarData(await cRes.json())
    } catch (err) { setCorrectionMessage(err.message) } finally { setSavingGrid(false) }
  }

  function previousMonth() {
    if (month === 1) { setMonth(12); setYear(y => y - 1) } else { setMonth(m => m - 1) }
  }

  function nextMonth() {
    if (month === 12) { setMonth(1); setYear(y => y + 1) } else { setMonth(m => m + 1) }
  }

  const monthName = new Date(year, month - 1).toLocaleString('en-IN', { month: 'long' })
  const totalDays = new Date(year, month, 0).getDate()
  const firstDay = new Date(year, month - 1, 1).getDay()
  const calendarDays = []
  for (let i = 0; i < firstDay; i++) calendarDays.push(null)
  for (let day = 1; day <= totalDays; day++) {
    const dateString = year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0')
    const dayData = calendarData?.Days?.find(item => item.Date === dateString)
    const mQty = dayData?.Morning?.DeliveryStatus === 'Delivered' ? Number(dayData.Morning.MilkQuantity || 0) : 0
    const eQty = dayData?.Evening?.DeliveryStatus === 'Delivered' ? Number(dayData.Evening.MilkQuantity || 0) : 0
    const qty = Math.round((mQty + eQty) * 100) / 100
    calendarDays.push({ day, dateString, color: dayData?.Color || 'Grey', qty })
  }

  const selectedDayData = calendarData?.Days?.find(item => item.Date === selectedDate)
  function getSessionRecord(sessionName) {
    if (Array.isArray(historyData?.Sessions)) return historyData.Sessions.find(i => i.Session === sessionName) || null
    if (Array.isArray(historyData?.Deliveries)) return historyData.Deliveries.find(i => i.Session === sessionName) || null
    return selectedDayData?.[sessionName] || null
  }

  const morningRecord = getSessionRecord('Morning')
  const eveningRecord = getSessionRecord('Evening')
  const formatDate = ds => (ds ? ds.split('-').reverse().join('-') : '')

  function startEdit(record, sessionName = 'Evening') {
    if (!record?.DeliveryDetailID) {
      setEditingRecord({ isNew: true, Session: sessionName })
      setEditForm({ DeliveryStatus: 'Delivered', MilkQuantity: customer?.DefaultMilkQuantity ?? 1, VeenaPusaDelivered: false, VeenaPusaQuantity: 0, Notes: '' })
      setCorrectionMessage('')
      return
    }
    setEditingRecord(record)
    setEditForm({ DeliveryStatus: record.DeliveryStatus || 'Delivered', MilkQuantity: record.MilkQuantity ?? 0, VeenaPusaDelivered: Boolean(record.VeenaPusaDelivered), VeenaPusaQuantity: record.VeenaPusaQuantity ?? 0, Notes: record.Notes || '' })
    setCorrectionMessage('')
  }

  function handleEditChange(e) {
    const { name, value, type, checked } = e.target
    setEditForm(p => ({ ...p, [name]: type === 'checkbox' ? checked : value }))
  }

  async function saveCorrection(e) {
    e.preventDefault()
    if (!editingRecord) return
    if (!window.confirm(editingRecord.isNew ? 'Save this new delivery record?' : 'Are you sure you want to correct this delivery record?')) return
    setSavingCorrection(true); setCorrectionMessage('')
    try {
      const payload = {
        CustomerID: customer.CustomerID,
        DeliveryDate: selectedDate,
        Session: editingRecord.Session,
        DeliveryStatus: editForm.DeliveryStatus,
        MilkQuantity: editForm.DeliveryStatus === 'Undelivered' ? 0 : Number(editForm.MilkQuantity),
        VeenaPusaDelivered: editForm.DeliveryStatus === 'Undelivered' ? false : Boolean(editForm.VeenaPusaDelivered),
        VeenaPusaQuantity: editForm.DeliveryStatus === 'Undelivered' || !editForm.VeenaPusaDelivered ? 0 : Number(editForm.VeenaPusaQuantity),
        Notes: editForm.Notes,
        ChangedBy: 'Admin'
      }
      const url = editingRecord.isNew ? (API_URL + '/delivery/manual-entry') : (API_URL + '/delivery/correction/' + editingRecord.DeliveryDetailID)
      const res = await fetch(url, {
        method: editingRecord.isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.detail || 'Delivery save failed')
      setEditingRecord(null)
      setCorrectionMessage(editingRecord.isNew ? 'Delivery entry added successfully.' : 'Delivery record corrected successfully.')
      const [hRes, cRes] = await Promise.all([
        fetch(API_URL + '/customers/' + customer.CustomerID + '/delivery-history/' + selectedDate),
        fetch(API_URL + '/customers/' + customer.CustomerID + '/delivery-calendar/' + year + '/' + month)
      ])
      if (hRes.ok) setHistoryData(await hRes.json())
      if (cRes.ok) setCalendarData(await cRes.json())
    } catch (err) {
      setCorrectionMessage(err.message)
    } finally {
      setSavingCorrection(false)
    }
  }
  function renderSession(title, record, sessionName) {
    return (
      <div className="dh-session-card">
        <h4>{title}</h4>
        {!record ? (
          <><p className="dh-no-record">No delivery record found.</p><button type="button" className="dh-edit-button" style={{ marginTop: "8px", background: "#0f766e", color: "#fff" }} onClick={() => startEdit(null, sessionName)}>+ Add Delivery Entry</button></>
        ) : (
          <>
            <div className="dh-detail-row"><span>Delivery Status</span><strong>{record.DeliveryStatus || 'Not Available'}</strong></div>
            <div className="dh-detail-row"><span>Session Status</span><strong>{record.SessionStatus || 'Not Available'}</strong></div>
            <div className="dh-detail-row"><span>Milk Quantity</span><strong>{record.MilkQuantity ?? 0} L</strong></div>
            <div className="dh-detail-row"><span>Milk Rate</span><strong>₹{record.MilkRate ?? 0}</strong></div>
            <div className="dh-detail-row"><span>Milk Amount</span><strong>₹{record.MilkAmount ?? 0}</strong></div>
            <div className="dh-detail-row"><span>Veena Pusa</span><strong>{record.VeenaPusaDelivered ? 'Yes' : 'No'}</strong></div>
            <div className="dh-detail-row"><span>Veena Pusa Quantity</span><strong>{record.VeenaPusaQuantity ?? 0} KG</strong></div>
            <div className="dh-detail-row"><span>Veena Pusa Amount</span><strong>₹{record.VeenaPusaAmount ?? 0}</strong></div>
            <div className="dh-detail-row dh-total-row"><span>Total Amount</span><strong>₹{record.TotalAmount ?? 0}</strong></div>
            {record.Notes && <div className="dh-notes"><span>Notes:</span> {record.Notes}</div>}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
              <button type="button" className="dh-edit-button" onClick={() => startEdit(record)}>✎ Edit Delivery</button>
              {record.DeliveryStatus === 'Delivered' && Number(customer.DefaultMilkQuantity || 0) > 0 && Number(record.MilkQuantity || 0) !== Number(customer.DefaultMilkQuantity || 0) && (() => {
                const defQty = Number(customer.DefaultMilkQuantity || 0)
                const totQty = Number(record.MilkQuantity || 0)
                const diff = Number((totQty - defQty).toFixed(2))
                const isExtra = diff > 0
                const clean = String(customer.MobileNumber || '').replace(/\D/g, '').slice(-10)
                const shiftTe = record.Session === 'Evening' ? 'సాయంత్రం' : 'ఉదయం'
                const dateTe = formatDate(selectedDate)
                const changeTe = isExtra ? `అదనంగా *+${diff} లీటర్ల*` : `తక్కువగా *${diff} లీటర్ల*`
                const msg = `నమస్తే *${customer.CustomerName}* గారు \u{1F64F}\n${dateTe} తేదీన ${shiftTe} మీ సాధారణ కోటా (${defQty} లీ) కంటే ${changeTe} పాలు తీసుకున్నారు.\n\u{1F95B} మొత్తం డెలివరీ పాలు: *${totQty} లీటర్లు*\nధన్యవాదాలు!`
                const waHref = clean.length >= 10 ? ['https:/', 'wa.me', '91' + clean].join('/') + '?text=' + encodeURIComponent(msg) : '#'
                return clean.length >= 10 ? (
                  <a href={waHref} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', padding: '8px 12px', background: isExtra ? '#d97706' : '#0284c7', color: '#fff', borderRadius: '7px', fontSize: '13px', fontWeight: 700 }}>
                    {isExtra ? `➕ Extra (+${diff}L) WA` : `➖ Less (${diff}L) WA`}
                  </a>
                ) : null
              })()}
            </div>
          </>
        )}
      </div>
    )
  }

  if (!customer) return <p>Customer details not found.</p>

  return (
    <div className="delivery-history">
      {editingRecord && (
        <div className="dh-edit-overlay">
          <form className="dh-edit-form" onSubmit={saveCorrection}>
            <h3>{editingRecord.isNew ? "Add Delivery" : "Edit Delivery"} — {editingRecord.Session}</h3>
            <label>Delivery Status</label>
            <select name="DeliveryStatus" value={editForm.DeliveryStatus} onChange={handleEditChange}>
              <option value="Delivered">Delivered</option>
              <option value="Undelivered">Undelivered</option>
            </select>
            {editForm.DeliveryStatus === 'Delivered' && (
              <>
                <label>Milk Quantity (L)</label>
                <input type="number" name="MilkQuantity" min="0" step="0.25" value={editForm.MilkQuantity} onChange={handleEditChange} />
                <label className="dh-edit-checkbox">
                  <input type="checkbox" name="VeenaPusaDelivered" checked={editForm.VeenaPusaDelivered} onChange={handleEditChange} />
                  Veena Pusa Delivered
                </label>
                {editForm.VeenaPusaDelivered && (
                  <>
                    <label>Veena Pusa Quantity (KG)</label>
                    <input type="number" name="VeenaPusaQuantity" min="0.5" step="0.5" value={editForm.VeenaPusaQuantity} onChange={handleEditChange} />
                  </>
                )}
              </>
            )}
            <label>Correction Notes</label>
            <textarea name="Notes" value={editForm.Notes} onChange={handleEditChange} placeholder="Reason for correction..." rows="3" />
            <div className="dh-edit-actions">
              <button type="submit" disabled={savingCorrection}>{savingCorrection ? 'Saving...' : 'Save Correction'}</button>
              <button type="button" onClick={() => { setEditingRecord(null); setCorrectionMessage('') }} disabled={savingCorrection}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
        <h3 style={{ margin: 0 }}>Delivery History</h3>
        <button type="button" onClick={() => (gridEditMode ? setGridEditMode(false) : openQuickGridEditor())} style={{ padding: '9px 15px', borderRadius: '9px', border: 'none', fontWeight: 700, cursor: 'pointer', background: gridEditMode ? '#64748b' : '#0f766e', color: '#fff' }}>
          {gridEditMode ? '? Close Grid Editor' : '? Quick Month Grid Editor'}
        </button>
      </div>
      <div className="dh-customer-info">
        <strong>{customer.CustomerName}</strong>
        <span>Customer Code: {customer.CustomerCode}</span>
      </div>

      {correctionMessage && <div className={correctionMessage.includes('successfully') ? 'dh-success' : 'dh-error'}>{correctionMessage}</div>}
      {error && <div className="dh-error">{error}</div>}

      {gridEditMode && (
        <div style={{ background: '#f8fafc', border: '2px solid #0f766e', borderRadius: '14px', padding: '16px', marginBottom: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
            <div>
              <strong style={{ fontSize: '16px', color: '#0f4c2e' }}>? {monthName} {year} ? Full Month Quick Grid</strong>
              <div style={{ fontSize: '12.5px', color: '#475569', marginTop: '2px' }}>
                Total: <strong>{Object.values(gridValues).reduce((s, v) => s + Number(v || 0), 0).toFixed(2)} L</strong> ? Est. Bill: <strong>?{(Object.values(gridValues).reduce((s, v) => s + Number(v || 0), 0) * Number(customer.MilkRate || 100)).toFixed(2)}</strong>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => loadGridForSession('Morning')} style={{ padding: '7px 12px', borderRadius: '7px', border: '1px solid #cbd5e1', fontWeight: 700, cursor: 'pointer', background: gridSession === 'Morning' ? '#fef3c7' : '#fff', color: '#92400e' }}>?? Morning</button>
              <button type="button" onClick={() => loadGridForSession('Evening')} style={{ padding: '7px 12px', borderRadius: '7px', border: '1px solid #cbd5e1', fontWeight: 700, cursor: 'pointer', background: gridSession === 'Evening' ? '#e0e7ff' : '#fff', color: '#3730a3' }}>?? Evening</button>
              <button type="button" onClick={() => fillAllGrid(customer.DefaultMilkQuantity || 0.5)} style={{ padding: '7px 12px', borderRadius: '7px', border: 'none', fontWeight: 700, cursor: 'pointer', background: '#16a34a', color: '#fff' }}>? Fill All ({customer.DefaultMilkQuantity || 0.5}L)</button>
              <button type="button" onClick={() => fillAllGrid(0)} style={{ padding: '7px 12px', borderRadius: '7px', border: 'none', fontWeight: 700, cursor: 'pointer', background: '#dc2626', color: '#fff' }}>? All Absent (0L)</button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: '8px', marginBottom: '14px' }}>
            {Array.from({ length: totalDays }, (_, idx) => {
              const day = idx + 1
              const ds = year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0')
              const val = Number(gridValues[ds] || 0)
              const wk = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(year, month - 1, day).getDay()]
              return (
                <div key={ds} style={{ background: val > 0 ? '#dcfce7' : '#fee2e2', border: val > 0 ? '1.5px solid #4ade80' : '1.5px solid #f87171', borderRadius: '10px', padding: '8px', textAlign: 'center' }}>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: wk === 'Sun' ? '#b91c1c' : '#1e293b', marginBottom: '5px' }}>{String(day).padStart(2, '0')} ({wk})</div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                    <button type="button" onClick={() => stepGridDay(ds, -0.25)} style={{ width: '26px', height: '26px', borderRadius: '6px', border: '1px solid #94a3b8', background: '#fff', fontWeight: 900, cursor: 'pointer' }}>?</button>
                    <span onClick={() => setGridValues(p => ({ ...p, [ds]: val > 0 ? 0 : Number(customer.DefaultMilkQuantity || 0.5) }))} style={{ minWidth: '40px', fontWeight: 900, fontSize: '13px', color: val > 0 ? '#14532d' : '#991b1b', cursor: 'pointer' }}>{val > 0 ? `${val}L` : '0L'}</span>
                    <button type="button" onClick={() => stepGridDay(ds, 0.25)} style={{ width: '26px', height: '26px', borderRadius: '6px', border: '1px solid #94a3b8', background: '#fff', fontWeight: 900, cursor: 'pointer' }}>+</button>
                  </div>
                </div>
              )
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button type="button" onClick={() => setGridEditMode(false)} disabled={savingGrid} style={{ padding: '10px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
            <button type="button" onClick={saveQuickMonthGrid} disabled={savingGrid} style={{ padding: '10px 20px', borderRadius: '8px', border: 'none', background: '#0f766e', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>{savingGrid ? 'Saving Full Month...' : `?? Save ${monthName} ${year} Grid`}</button>
          </div>
        </div>
      )}

      <div className="dh-calendar-container">
        <div className="dh-calendar-header">
          <button type="button" onClick={previousMonth}>❮</button>
          <h3>{monthName} {year}</h3>
          <button type="button" onClick={nextMonth}>❯</button>
        </div>

        <div className="dh-calendar-grid">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <div className="dh-weekday" key={day}>{day}</div>)}
          {loading ? <div className="dh-loading">Loading calendar...</div> : calendarDays.map((item, idx) =>
            !item ? <div className="dh-empty-day" key={'empty-' + idx} /> : (
              <button
                type="button"
                key={item.dateString}
                className={'dh-calendar-day dh-' + String(item.color).toLowerCase() + (selectedDate === item.dateString ? ' dh-selected' : '')}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '52px', padding: '4px 2px', lineHeight: 1.15 }}
                onClick={() => setSelectedDate(item.dateString)}
              >
                <span style={{ fontSize: '15px', fontWeight: 800 }}>{item.day}</span>
                {item.qty > 0 && <span style={{ fontSize: '11px', fontWeight: 800, color: '#064e3b', marginTop: '2px' }}>{item.qty}L</span>}
                {item.color === 'Red' && item.qty === 0 && <span style={{ fontSize: '10px', fontWeight: 800, color: '#991b1b', marginTop: '2px' }}>?</span>}
              </button>
            )
          )}
        </div>

        <div className="dh-legend">
          <span><i className="dh-green-box" /> Default Quantity</span>
          <span><i className="dh-red-box" /> Undelivered / Missing</span>
          <span><i className="dh-yellow-box" /> Quantity Changed</span>
          <span><i className="dh-grey-box" /> Future Date</span>
        </div>
      </div>

      <div className="dh-selected-details">
        <h3>Delivery Details — {formatDate(selectedDate)}</h3>
        {historyLoading ? <p>Loading delivery details...</p> : historyData?.error ? <p className="dh-error">{historyData.error}</p> : (
          <div className="dh-session-grid">
            {renderSession('Morning Delivery', morningRecord, 'Morning')}
            {renderSession('Evening Delivery', eveningRecord, 'Evening')}
          </div>
        )}
      </div>
    </div>
  )
}
