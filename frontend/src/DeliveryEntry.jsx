import { API_URL, safeStorage, openWhatsAppMessage } from './utils/dairyShared'
import { useEffect, useMemo, useState } from 'react'
import './DeliveryEntry.css'

export default function DeliveryEntry() {
  const today = new Date().toLocaleDateString('en-CA')

  const [deliveryDate, setDeliveryDate] = useState(today)
  const [session, setSession] = useState('Morning')
  const [deliveryBoyID, setDeliveryBoyID] = useState('')
  const [customers, setCustomers] = useState([])
  const [deliveries, setDeliveries] = useState({})
  const [search, setSearch] = useState('')
  const [openNoteIds, setOpenNoteIds] = useState({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [completed, setCompleted] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [waModalList, setWaModalList] = useState([])
  const [waSentIds, setWaSentIds] = useState({})
  const [qtyModalList, setQtyModalList] = useState([])
  const [qtySentIds, setQtySentIds] = useState({})

  useEffect(() => {
    fetch(`${API_URL}/delivery/boys`)
      .then(r => r.json())
      .then(data => {
        const list = Array.isArray(data) ? data : []
        if (list.length > 0) setDeliveryBoyID(String(list[0].DeliveryBoyID))
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    let isActive = true
    async function loadSessionData() {
      setLoading(true)
      setMessage('')
      setCompleted(false)
      setCustomers([])
      setDeliveries({})
      try {
        const cRes = await fetch(`${API_URL}/delivery/customers/${session}`)
        if (!cRes.ok) throw new Error('Customers API failed')
        const customerData = await cRes.json()
        if (!isActive) return
        setCustomers(customerData)

        const init = {}
        customerData.forEach(c => {
          init[c.CustomerID] = {
            DeliveryStatus: 'Delivered',
            MilkQuantity: Number(c.DefaultMilkQuantity ?? 0),
            VeenaPusaDelivered: false,
            VeenaPusaQuantity: 0,
            Notes: ''
          }
        })

        const dRes = await fetch(`${API_URL}/delivery/session/${deliveryDate}/${session}`)
        if (!dRes.ok) throw new Error('Existing delivery API failed')
        const deliveryData = await dRes.json()
        if (!isActive) return

        const updated = { ...init }
        customerData.forEach(c => {
          const ex = deliveryData.Deliveries?.find(i => i.CustomerID === c.CustomerID)
          if (ex) {
            updated[c.CustomerID] = {
              DeliveryStatus: ex.DeliveryStatus,
              MilkQuantity: Number(ex.MilkQuantity ?? 0),
              VeenaPusaDelivered: Boolean(ex.VeenaPusaDelivered),
              VeenaPusaQuantity: Number(ex.VeenaPusaQuantity ?? 0),
              Notes: ex.Notes || ''
            }
          }
        })

        setDeliveries(updated)
        const isDone = deliveryData.SessionStatus === 'Completed'
        setCompleted(isDone)
        if (deliveryData.DeliveryBoyID) setDeliveryBoyID(String(deliveryData.DeliveryBoyID))
        setMessage(
          isDone
            ? `${session} session completed (Read-only).`
            : deliveryData.Deliveries?.length
            ? 'Existing delivery records loaded.'
            : 'Tap Delivered / Undelivered or use \u2212 / + (0.25L).'
        )
      } catch (err) {
        if (isActive) setMessage(`Data load failed: ${err.message}`)
      } finally {
        if (isActive) setLoading(false)
      }
    }
    loadSessionData()
    return () => {
      isActive = false
    }
  }, [deliveryDate, session, reloadKey])

  function updateDelivery(customerID, field, value) {
    if (completed) return
    setDeliveries(prev => {
      const cur = prev[customerID]
      if (!cur) return prev
      if (field === 'DeliveryStatus' && value === 'Undelivered') {
        return { ...prev, [customerID]: { ...cur, DeliveryStatus: 'Undelivered', MilkQuantity: 0 } }
      }
      if (field === 'DeliveryStatus' && value === 'Delivered') {
        const c = customers.find(x => x.CustomerID === customerID)
        const restored = Number(cur.MilkQuantity) > 0 ? cur.MilkQuantity : Number(c?.DefaultMilkQuantity ?? 0)
        return { ...prev, [customerID]: { ...cur, DeliveryStatus: 'Delivered', MilkQuantity: restored } }
      }
      return { ...prev, [customerID]: { ...cur, [field]: value } }
    })
  }

  function stepQuantity(customerID, delta) {
    if (completed) return
    const curVal = Number(deliveries[customerID]?.MilkQuantity || 0)
    const nextVal = Math.max(0, Math.round((curVal + delta) * 100) / 100)
    setDeliveries(prev => ({
      ...prev,
      [customerID]: {
        ...prev[customerID],
        DeliveryStatus: nextVal > 0 ? 'Delivered' : 'Undelivered',
        MilkQuantity: nextVal
      }
    }))
  }

  async function saveDeliveries() {
    if (completed) return
    setSaving(true)
    setMessage('')
    try {
      const res = await fetch(`${API_URL}/delivery/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          DeliveryDate: deliveryDate,
          Session: session,
          DeliveryBoyID: Number(deliveryBoyID || 1),
          Deliveries: customers.map(c => ({ CustomerID: c.CustomerID, ...deliveries[c.CustomerID] }))
        })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Save failed')
      setReloadKey(k => k + 1)
      setMessage('Delivery details saved successfully.')
    } catch (e) {
      setMessage(`Save failed: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function reopenSession() {
    if (!window.confirm(`${session} (${deliveryDate}) \u0C2E\u0C33\u0C4D\u0C33\u0C40 Re-open \u0C1A\u0C47\u0C38\u0C3F \u0C0E\u0C21\u0C3F\u0C1F\u0C4D \u0C1A\u0C47\u0C2F\u0C3E\u0C32\u0C3E?`)) return
    setSaving(true)
    try {
      const res = await fetch(`${API_URL}/delivery/session/${deliveryDate}/${session}/reopen`, { method: 'PUT' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'Reopen failed')
      setCompleted(false)
      setMessage(`${session} session reopened! Edit entries and click Complete Session to lock again.`)
    } catch (e) {
      setMessage(`Reopen failed: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  async function completeSession() {
    if (completed) return
    const undeliveredList = customers.filter(c => deliveries[c.CustomerID]?.DeliveryStatus === 'Undelivered')
    if (!window.confirm(`${session} delivery complete \u0C1A\u0C47\u0C2F\u0C3E\u0C32\u0C3E?`)) return
    setSaving(true)
    try {
      await fetch(`${API_URL}/delivery/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          DeliveryDate: deliveryDate,
          Session: session,
          DeliveryBoyID: Number(deliveryBoyID || 1),
          Deliveries: customers.map(c => ({ CustomerID: c.CustomerID, ...deliveries[c.CustomerID] }))
        })
      })
      const res = await fetch(`${API_URL}/delivery/session/${deliveryDate}/${session}/complete`, { method: 'PUT' })
      if (!res.ok) throw new Error('Completion failed')
      setCompleted(true)
      if (undeliveredList.length > 0) {
        setWaSentIds({})
        setWaModalList(undeliveredList)
        if (qtyChangedCustomers.length > 0) window._pendingQtyAlerts = qtyChangedCustomers
      } else if (qtyChangedCustomers.length > 0) {
        setQtySentIds({})
        setQtyModalList(qtyChangedCustomers)
      }
      setMessage(`${session} session completed!`)
    } catch (e) {
      setMessage(`Complete failed: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  function buildUndeliveredWaUrl(cust) {
    const clean = String(cust?.MobileNumber || '').replace(/\D/g, '').slice(-10)
    if (clean.length < 10) return '#'
    const shiftTe = session === 'Morning' ? '\u0C09\u0C26\u0C2F\u0C02' : '\u0C38\u0C3E\u0C2F\u0C02\u0C24\u0C4D\u0C30\u0C02'
    const dateTe = deliveryDate.split('-').reverse().join('-')
    const whenTe =
      deliveryDate === today
        ? `\u0C08\u0C30\u0C4B\u0C1C\u0C41 (${dateTe})`
        : `${dateTe} \u0C24\u0C47\u0C26\u0C40\u0C28`
    const text = `\u0C28\u0C2E\u0C38\u0C4D\u0C24\u0C47 *${cust.CustomerName}* \u0C17\u0C3E\u0C30\u0C41 \u{1F64F}\n${whenTe} ${shiftTe} \u0C2A\u0C3E\u0C32 \u0C38\u0C30\u0C2B\u0C30\u0C3E \u0C1C\u0C30\u0C17\u0C32\u0C47\u0C26\u0C41 (Undelivered)\u{274C}\n\u0C0F\u0C26\u0C48\u0C28\u0C3E \u0C38\u0C02\u0C26\u0C47\u0C39\u0C02 \u0C09\u0C02\u0C1F\u0C47 \u0C2E\u0C2E\u0C4D\u0C2E\u0C32\u0C4D\u0C28\u0C3F \u0C38\u0C02\u0C2A\u0C4D\u0C30\u0C26\u0C3F\u0C02\u0C1A\u0C02\u0C21\u0C3F. \u0C27\u0C28\u0C4D\u0C2F\u0C35\u0C3E\u0C26\u0C3E\u0C32\u0C41!`
    return ['https:/', 'wa.me', '91' + clean].join('/') + '?text=' + encodeURIComponent(text)
  }

  function buildQtyChangeWaUrl(cust) {
    const clean = String(cust?.MobileNumber || '').replace(/\D/g, '').slice(-10)
    if (clean.length < 10) return '#'
    const defQty = Number(cust.DefaultMilkQuantity || 0)
    const totQty = Number(cust.MilkQuantity || 0)
    const diff = Number((totQty - defQty).toFixed(2))
    const shiftTe = session === 'Morning' ? '\u0C09\u0C26\u0C2F\u0C02' : '\u0C38\u0C3E\u0C2F\u0C02\u0C24\u0C4D\u0C30\u0C02'
    const dateTe = deliveryDate.split('-').reverse().join('-')
    const whenTe =
      deliveryDate === today
        ? `\u0C08\u0C30\u0C4B\u0C1C\u0C41 (${dateTe})`
        : `${dateTe} \u0C24\u0C47\u0C26\u0C40\u0C28`
    const changeTe =
      diff > 0
        ? `\u0C05\u0C26\u0C28\u0C02\u0C17\u0C3E *+${diff} \u0C32\u0C40\u0C1F\u0C30\u0C4D\u0C32*`
        : `\u0C24\u0C15\u0C4D\u0C15\u0C41\u0C35\u0C17\u0C3E *${diff} \u0C32\u0C40\u0C1F\u0C30\u0C4D\u0C32*`
    const text = `\u0C28\u0C2E\u0C38\u0C4D\u0C24\u0C47 *${cust.CustomerName}* \u0C17\u0C3E\u0C30\u0C41 \u{1F64F}\n${whenTe} ${shiftTe} \u0C2E\u0C40 \u0C38\u0C3E\u0C27\u0C3E\u0C30\u0C23 \u0C15\u0C4B\u0C1F\u0C3E (${defQty} \u0C32\u0C40) \u0C15\u0C02\u0C1F\u0C47 ${changeTe} \u0C2A\u0C3E\u0C32\u0C41 \u0C24\u0C40\u0C38\u0C41\u0C15\u0C41\u0C28\u0C4D\u0C28\u0C3E\u0C30\u0C41.\n\u{1F95B} \u0C2E\u0C4A\u0C24\u0C4D\u0C24\u0C02 \u0C21\u0C46\u0C32\u0C3F\u0C35\u0C30\u0C40 \u0C2A\u0C3E\u0C32\u0C41: *${totQty} \u0C32\u0C40\u0C1F\u0C30\u0C4D\u0C32\u0C41*\n\u0C27\u0C28\u0C4D\u0C2F\u0C35\u0C3E\u0C26\u0C3E\u0C32\u0C41!`
    return ['https:/', 'wa.me', '91' + clean].join('/') + '?text=' + encodeURIComponent(text)
  }

  const deliveredCount = Object.values(deliveries).filter(i => i.DeliveryStatus === 'Delivered').length
  const undeliveredCount = Object.values(deliveries).filter(i => i.DeliveryStatus === 'Undelivered').length
  const totalLitres = Object.values(deliveries).reduce(
    (s, i) => s + (i.DeliveryStatus === 'Delivered' ? Number(i.MilkQuantity || 0) : 0),
    0
  )

  const qtyChangedCustomers = customers
    .filter(c => {
      const it = deliveries[c.CustomerID]
      const defQ = Number(c.DefaultMilkQuantity || 0)
      return it?.DeliveryStatus === 'Delivered' && defQ > 0 && Number(it?.MilkQuantity || 0) !== defQ
    })
    .map(c => ({
      ...c,
      MilkQuantity: Number(deliveries[c.CustomerID]?.MilkQuantity || 0),
      Diff: Number((Number(deliveries[c.CustomerID]?.MilkQuantity || 0) - Number(c.DefaultMilkQuantity || 0)).toFixed(2))
    }))

  const filteredCustomers = useMemo(() => {
    const q = search.toLowerCase().trim()
    if (!q) return customers
    return customers.filter(c =>
      [c.CustomerName, c.ReferenceName, c.CustomerCode, c.MobileNumber].some(v => (v || '').toLowerCase().includes(q))
    )
  }, [customers, search])

  const nextWaCust = waModalList.find(
    c => String(c.MobileNumber || '').replace(/\D/g, '').length >= 10 && !waSentIds[c.CustomerID]
  )
  const nextQtyCust = qtyModalList.find(
    c => String(c.MobileNumber || '').replace(/\D/g, '').length >= 10 && !qtySentIds[c.CustomerID]
  )

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 pb-24 font-sans">
      <div className="max-w-7xl mx-auto px-2 sm:px-4 pt-2 space-y-4">
        {/* 1. EXECUTIVE NAVY + GOLD HEADER & SLICERS */}
        <div
          className="rounded-xl shadow-md px-5 py-4 text-white border-b-4 relative"
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)',
            borderBottomColor: '#f2c811'
          }}
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-sky-200">
                <span>Route Dispatch &amp; Daily Sheet</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide ${
                    completed
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                  }`}
                >
                  {completed ? 'COMPLETED & LOCKED' : 'LIVE ENTRY'}
                </span>
              </div>
              <h1 style={{ color: '#ffffff', margin: '2px 0 0' }} className="text-lg sm:text-xl font-bold tracking-tight">
                Daily Delivery Operations
              </h1>
            </div>

            {/* Slicers: Session, Date, Search */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-900/60 p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setSession('Morning')}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    session === 'Morning'
                      ? 'bg-[#f2c811] text-slate-950 shadow-xs'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {'\u2600\uFE0F'} Morning
                </button>
                <button
                  type="button"
                  onClick={() => setSession('Evening')}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    session === 'Evening'
                      ? 'bg-[#f2c811] text-slate-950 shadow-xs'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {'\u{1F319}'} Evening
                </button>
              </div>

              <input
                type="date"
                value={deliveryDate}
                onChange={e => setDeliveryDate(e.target.value)}
                style={{ colorScheme: "dark" }} className="bg-slate-900/75 border border-white/15 text-white text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
              />

              <input
                type="text"
                placeholder="Search name or reference..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="bg-slate-900/75 border border-white/15 text-white placeholder-slate-400 text-xs font-medium rounded-lg px-3 py-1.5 w-48 sm:w-56 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
              />
            </div>
          </div>
        </div>

        {/* 2. TOP 4 EXECUTIVE KPI CARDS */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Route Customers</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{customers.length}</div>
            <div className="text-[11px] font-medium text-sky-700 mt-0.5">{session} shift route</div>
          </div>

          <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Delivered</div>
            <div className="text-2xl font-extrabold text-emerald-600 mt-1">{deliveredCount}</div>
            <div className="text-[11px] font-medium text-emerald-700 mt-0.5">
              {customers.length > 0 ? Math.round((deliveredCount / customers.length) * 100) : 0}% route completed
            </div>
          </div>

          <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Undelivered</div>
            <div className="text-2xl font-extrabold text-rose-600 mt-1">{undeliveredCount}</div>
            <div className="text-[11px] font-medium text-rose-600 mt-0.5">Skipped / Absent today</div>
          </div>

          <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Milk</div>
            <div className="text-2xl font-extrabold text-sky-700 mt-1">{totalLitres.toFixed(2)} L</div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              {qtyChangedCustomers.length} quantity adjustments
            </div>
          </div>
        </div>

        {/* 3. WHATSAPP ALERT BANNERS */}
        {(undeliveredCount > 0 || qtyChangedCustomers.length > 0) && (
          <div className="flex flex-wrap gap-2.5">
            {undeliveredCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setWaModalList(customers.filter(c => deliveries[c.CustomerID]?.DeliveryStatus === 'Undelivered'))
                }
                className="flex-1 min-w-[230px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-extrabold shadow-xs cursor-pointer transition"
              >
                {'\u{1F4AC}'} Send Undelivered Alerts ({undeliveredCount})
              </button>
            )}
            {qtyChangedCustomers.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQtySentIds({})
                  setQtyModalList(qtyChangedCustomers)
                }}
                className="flex-1 min-w-[230px] px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold shadow-xs cursor-pointer transition"
              >
                {'\u{1F95B}'} Send Extra / Less Alerts ({qtyChangedCustomers.length})
              </button>
            )}
          </div>
        )}

        {/* 4. STATUS BANNER */}
        {message && (
          <div className="px-4 py-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-bold flex items-center justify-between">
            <span>{message}</span>
            <span className="text-[10px] uppercase tracking-wider text-sky-600 font-extrabold">
              {deliveryDate} &bull; {session}
            </span>
          </div>
        )}

        {/* 5. CUSTOMER DELIVERY CARDS */}
        {loading ? (
          <div className="bg-white rounded-xl p-10 text-center text-xs font-semibold text-slate-500 border border-slate-200">
            Loading customers...
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredCustomers.map((customer, index) => {
                const item = deliveries[customer.CustomerID]
                if (!item) return null
                const isUndelivered = item.DeliveryStatus === 'Undelivered'
                const defQty = Number(customer.DefaultMilkQuantity ?? 0)
                const curQty = Number(item.MilkQuantity ?? 0)
                const diff = Number((curQty - defQty).toFixed(2))
                const amt = isUndelivered ? 0 : curQty * Number(customer.MilkRate || 0)
                const noteOpen = Boolean(openNoteIds[customer.CustomerID] || item.Notes)

                return (
                  <div
                    key={customer.CustomerID}
                    className={`bg-white rounded-xl p-4 shadow-xs border transition ${
                      isUndelivered
                        ? 'border-l-4 border-l-rose-500 border-rose-200/80 bg-rose-50/20'
                        : 'border-l-4 border-l-emerald-500 border-slate-200/80 hover:border-sky-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-[#0f172a] text-[#f2c811] font-mono text-[11px] font-extrabold">
                            #{customer.RouteOrder || index + 1}
                          </span>
                          <strong className="text-[15px] font-extrabold text-slate-900 truncate">
                            {customer.CustomerName}
                          </strong>
                          {customer.ReferenceName && (
                            <span className="text-[11.5px] font-bold text-sky-800 bg-sky-50 px-2 py-0.5 rounded-md border border-sky-200">
                              {customer.ReferenceName}
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 flex items-center gap-2 flex-wrap text-xs text-slate-500">
                          <span>
                            Default: <strong className="text-slate-800">{defQty} L</strong>
                          </span>
                          <span>&bull;</span>
                          <span>
                            Today:{' '}
                            <strong className={isUndelivered ? 'text-rose-600' : 'text-emerald-700'}>
                              {isUndelivered ? '0 L' : `${curQty} L`}
                            </strong>
                          </span>
                          {!isUndelivered && diff !== 0 && (
                            <span
                              className={`font-extrabold text-[11px] px-1.5 py-0.5 rounded ${
                                diff > 0 ? 'bg-violet-100 text-violet-700' : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {diff > 0 ? `+${diff}L` : `${diff}L`}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={completed}
                        onClick={() =>
                          updateDelivery(
                            customer.CustomerID,
                            'DeliveryStatus',
                            isUndelivered ? 'Delivered' : 'Undelivered'
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-extrabold text-white shrink-0 transition disabled:opacity-65 disabled:cursor-not-allowed cursor-pointer ${
                          isUndelivered ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'
                        }`}
                      >
                        {isUndelivered ? '\u2715 Undelivered' : '\u2713 Delivered'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-100 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={completed}
                          onClick={() => stepQuantity(customer.CustomerID, -0.25)}
                          className="w-9 h-8 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed font-black text-base text-slate-700 cursor-pointer"
                        >
                          &minus;
                        </button>
                        <span
                          className={`min-w-[64px] text-center font-extrabold text-sm px-2 py-1 rounded-lg border ${
                            isUndelivered
                              ? 'bg-rose-50 border-rose-200 text-rose-600'
                              : 'bg-slate-50 border-slate-200 text-slate-900'
                          }`}
                        >
                          {isUndelivered ? '0 L' : `${curQty} L`}
                        </span>
                        <button
                          type="button"
                          disabled={completed}
                          onClick={() => stepQuantity(customer.CustomerID, 0.25)}
                          className="w-9 h-8 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed font-black text-base text-slate-700 cursor-pointer"
                        >
                          +
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!isUndelivered && defQty > 0 && curQty !== defQty && (
                          <a
                            href={buildQtyChangeWaUrl({ ...customer, MilkQuantity: curQty })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`no-underline px-2.5 py-1 rounded-md text-white text-[11px] font-bold ${
                              diff > 0 ? 'bg-amber-600' : 'bg-sky-600'
                            }`}
                          >
                            {'\u{1F4AC}'} WA
                          </a>
                        )}
                        {customer.MobileNumber && (
                          <a
                            href={`tel:${customer.MobileNumber}`}
                            className="no-underline px-2 py-1 rounded-md bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-bold"
                          >
                            {'\u{1F4DE}'}
                          </a>
                        )}
                        {!completed && (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenNoteIds(p => ({ ...p, [customer.CustomerID]: !p[customer.CustomerID] }))
                            }
                            className="px-2 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                          >
                            {'\u{1F4DD}'}
                          </button>
                        )}
                        <strong className="text-sm font-extrabold text-slate-900 min-w-[68px] text-right">
                          {'\u20B9'}{amt.toFixed(2)}
                        </strong>
                      </div>
                    </div>

                    {noteOpen && (
                      <div className="mt-2.5">
                        <input
                          type="text"
                          placeholder="Optional note..."
                          value={item.Notes}
                          disabled={completed}
                          onChange={e => updateDelivery(customer.CustomerID, 'Notes', e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* 6. EXECUTIVE ACTION BAR */}
            <div className="bg-slate-900 rounded-xl p-3 shadow-lg border-t-2 border-[#f2c811] flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={saveDeliveries}
                disabled={saving || loading || completed || customers.length === 0}
                className="flex-1 min-w-[160px] py-2.5 px-4 rounded-lg bg-[#0b4a8c] hover:bg-sky-700 disabled:opacity-50 text-white font-extrabold text-xs sm:text-sm cursor-pointer transition"
              >
                {saving ? 'Saving...' : '\u{1F4BE} Save Deliveries'}
              </button>
              <button
                type="button"
                onClick={completeSession}
                disabled={saving || completed || customers.length === 0}
                className="flex-1 min-w-[160px] py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-xs sm:text-sm cursor-pointer transition"
              >
                {'\u2705'} Complete Session
              </button>
            </div>
          </>
        )}

        {/* 7. COMPLETED LOCKED NOTICE */}
        {completed && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-extrabold text-amber-900">
              {'\u{1F512}'} This delivery session is completed and locked.
            </span>
            <button
              type="button"
              onClick={reopenSession}
              disabled={saving}
              className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold cursor-pointer transition"
            >
              {'\u{1F513}'} Reopen Session for Re-Entry
            </button>
          </div>
        )}
      </div>

      {/* UNDELIVERED WHATSAPP MODAL (Executive Theme) */}
      {waModalList.length > 0 && (
        <div
          style={{ zIndex: 9999 }}
          className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => {
            setWaModalList([])
            if (window._pendingQtyAlerts?.length) {
              setQtySentIds({})
              setQtyModalList(window._pendingQtyAlerts)
              window._pendingQtyAlerts = null
            }
          }}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={e => e.stopPropagation()}
          >
            <div
              className="px-4 py-3 text-white flex items-center justify-between border-b-4"
              style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)',
                borderBottomColor: '#f2c811'
              }}
            >
              <h2 style={{ color: '#fff', margin: 0 }} className="text-sm font-extrabold">
                {'\u{1F4AC}'} Undelivered Telugu WhatsApp Alerts ({waModalList.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  setWaModalList([])
                  if (window._pendingQtyAlerts?.length) {
                    setQtySentIds({})
                    setQtyModalList(window._pendingQtyAlerts)
                    window._pendingQtyAlerts = null
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900/70 text-[#f2c811] text-xs font-extrabold cursor-pointer"
              >
                {'\u2715'}
              </button>
            </div>

            <div className="p-4">
              {nextWaCust ? (
                <div className="bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 rounded-xl mb-3 flex items-center justify-between">
                  <strong className="text-xs text-emerald-800">Next: {nextWaCust.CustomerName}</strong>
                  <a
                    href={buildUndeliveredWaUrl(nextWaCust)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setWaSentIds(p => ({ ...p, [nextWaCust.CustomerID]: true }))}
                    className="no-underline px-3.5 py-1.5 bg-emerald-700 text-white rounded-lg text-xs font-extrabold"
                  >
                    {'\u25B6'} Send Next
                  </a>
                </div>
              ) : (
                <div className="bg-emerald-100 text-emerald-800 px-3 py-2 rounded-xl text-xs font-extrabold mb-3">
                  {'\u2705'} {'\u0C05\u0C02\u0C26\u0C30\u0C3F\u0C15\u0C40 \u0C2A\u0C02\u0C2A\u0C21\u0C02 \u0C2A\u0C42\u0C30\u0C4D\u0C24\u0C2F\u0C3F\u0C02\u0C26\u0C3F!'}
                </div>
              )}

              <div className="grid gap-2 max-h-[50vh] overflow-y-auto">
                {waModalList.map((c, idx) => (
                  <div
                    key={c.CustomerID}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border ${
                      waSentIds[c.CustomerID] ? 'bg-emerald-50/70 border-emerald-200' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div>
                      <strong className="text-xs text-slate-900">
                        {idx + 1}. {c.CustomerName}
                      </strong>
                      <div className="text-[11px] text-slate-500">{c.MobileNumber || 'No Mobile'}</div>
                    </div>
                    {String(c.MobileNumber || '').replace(/\D/g, '').length >= 10 && (
                      <a
                        href={buildUndeliveredWaUrl(c)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setWaSentIds(p => ({ ...p, [c.CustomerID]: true }))}
                        className={`no-underline px-3 py-1.5 rounded-lg text-xs font-extrabold ${
                          waSentIds[c.CustomerID]
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-[#0b4a8c] text-white'
                        }`}
                      >
                        {waSentIds[c.CustomerID] ? '\u2713 Sent' : '\u{1F4AC} Send'}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EXTRA / LESS MILK WHATSAPP MODAL (Executive Theme) */}
      {qtyModalList.length > 0 && (
        <div
          style={{ zIndex: 9999 }}
          className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => setQtyModalList([])}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={e => e.stopPropagation()}
          >
            <div
              className="px-4 py-3 text-white flex items-center justify-between border-b-4"
              style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)',
                borderBottomColor: '#f2c811'
              }}
            >
              <h2 style={{ color: '#fff', margin: 0 }} className="text-sm font-extrabold">
                {'\u{1F95B}'} Extra / Less Milk Alerts ({qtyModalList.length})
              </h2>
              <button
                type="button"
                onClick={() => setQtyModalList([])}
                className="px-2.5 py-1 rounded-lg bg-slate-900/70 text-[#f2c811] text-xs font-extrabold cursor-pointer"
              >
                {'\u2715'}
              </button>
            </div>

            <div className="p-4">
              {nextQtyCust ? (
                <div className="bg-amber-50 border border-amber-200 px-3.5 py-2.5 rounded-xl mb-3 flex items-center justify-between">
                  <strong className="text-xs text-amber-800">
                    Next: {nextQtyCust.CustomerName} ({nextQtyCust.Diff > 0 ? `+${nextQtyCust.Diff}L` : `${nextQtyCust.Diff}L`})
                  </strong>
                  <a
                    href={buildQtyChangeWaUrl(nextQtyCust)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setQtySentIds(p => ({ ...p, [nextQtyCust.CustomerID]: true }))}
                    className="no-underline px-3.5 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-extrabold"
                  >
                    {'\u25B6'} Send Next
                  </a>
                </div>
              ) : (
                <div className="bg-emerald-100 text-emerald-800 px-3 py-2 rounded-xl text-xs font-extrabold mb-3">
                  {'\u2705'} {'\u0C05\u0C02\u0C26\u0C30\u0C3F\u0C15\u0C40 \u0C2A\u0C02\u0C2A\u0C21\u0C02 \u0C2A\u0C42\u0C30\u0C4D\u0C24\u0C2F\u0C3F\u0C02\u0C26\u0C3F!'}
                </div>
              )}

              <div className="grid gap-2 max-h-[50vh] overflow-y-auto">
                {qtyModalList.map((c, idx) => (
                  <div
                    key={c.CustomerID}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border ${
                      qtySentIds[c.CustomerID] ? 'bg-emerald-50/70 border-emerald-200' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div>
                      <strong className="text-xs text-slate-900">
                        {idx + 1}. {c.CustomerName}
                      </strong>{' '}
                      <span
                        className={`text-[11px] font-extrabold ${
                          c.Diff > 0 ? 'text-violet-700' : 'text-amber-700'
                        }`}
                      >
                        ({c.Diff > 0 ? `+${c.Diff}L` : `${c.Diff}L`})
                      </span>
                      <div className="text-[11px] text-slate-500">
                        Default: {c.DefaultMilkQuantity}L &rarr; Today: {c.MilkQuantity}L
                      </div>
                    </div>
                    {String(c.MobileNumber || '').replace(/\D/g, '').length >= 10 && (
                      <a
                        href={buildQtyChangeWaUrl(c)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setQtySentIds(p => ({ ...p, [c.CustomerID]: true }))}
                        className={`no-underline px-3 py-1.5 rounded-lg text-xs font-extrabold ${
                          qtySentIds[c.CustomerID]
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {qtySentIds[c.CustomerID] ? '\u2713 Sent' : '\u{1F4AC} Send'}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}