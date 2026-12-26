import { openWhatsAppMessage } from './utils/dairyShared'
import { useEffect, useState } from 'react'
import './CustomerMaster.css'

const isLocal = window.location.hostname === 'localhost' || window.location.hostname.startsWith('192.168.')
const API_URL =
  import.meta.env.VITE_API_URL ||
  (isLocal ? 'http://' + window.location.hostname + ':8000' : 'https://onrender.com')
const INTERVAL_SEC = 120

export default function RouteManager({ session = 'Morning' }) {
  const today = new Date().toLocaleDateString('en-CA')
  const [selectedDate, setSelectedDate] = useState(today)
  const [routeCustomers, setRouteCustomers] = useState([])
  const [statusMap, setStatusMap] = useState({})
  const [statusFilter, setStatusFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [sentIds, setSentIds] = useState({})
  const [autoRunning, setAutoRunning] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(INTERVAL_SEC)

  async function loadRoute() {
    setLoading(true)
    setError('')
    try {
      const [rRes, sRes] = await Promise.all([
        fetch(API_URL + '/routes/' + session),
        fetch(API_URL + '/delivery/session/' + selectedDate + '/' + session)
      ])
      if (!rRes.ok) throw new Error(session + ' route load failed')
      const rData = await rRes.json()
      setRouteCustomers(Array.isArray(rData) ? rData : [])
      const map = {}
      if (sRes.ok) {
        const sData = await sRes.json()
        ;(sData.Deliveries || []).forEach(d => {
          map[d.CustomerID] = d.DeliveryStatus
        })
      }
      setStatusMap(map)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadRoute()
    setSentIds({})
    setAutoRunning(false)
    setSecondsLeft(INTERVAL_SEC)
  }, [session, selectedDate])

  const getStatus = id => statusMap[id] || 'Yet to Delivery'
  const formatPhone = num => {
    const c = String(num || '').replace(/\D/g, '')
    return c.length === 10 ? '91' + c : c
  }

  const openWhatsAppDirect = cust => {
    const phone = formatPhone(cust.MobileNumber)
    if (!phone) return
    setSentIds(p => ({ ...p, [cust.CustomerID]: true }))
    const shiftTe = session === 'Morning' ? '\u0C09\u0C26\u0C2F\u0C02' : '\u0C38\u0C3E\u0C2F\u0C02\u0C24\u0C4D\u0C30\u0C02'
    const text = `\u0C28\u0C2E\u0C38\u0C4D\u0C24\u0C47 *${cust.CustomerName || ''}* \u0C17\u0C3E\u0C30\u0C41 \u{1F64F}\n\u0C2E\u0C3E \u0C21\u0C46\u0C32\u0C3F\u0C35\u0C30\u0C40 \u0C2C\u0C3E\u0C2F\u0C4D \u0C08\u0C30\u0C4B\u0C1C\u0C41 ${shiftTe} \u0C2A\u0C3E\u0C32\u0C24\u0C4B \u0C2E\u0C40 \u0C30\u0C42\u0C1F\u0C4D\u200C\u0C32\u0C4B \u0C2C\u0C2F\u0C32\u0C41\u0C26\u0C47\u0C30\u0C3E\u0C30\u0C41. \u0C2E\u0C30\u0C3F\u0C15\u0C4A\u0C26\u0C4D\u0C26\u0C3F \u0C28\u0C3F\u0C2E\u0C3F\u0C37\u0C3E\u0C32\u0C4D\u0C32\u0C4B \u0C2E\u0C40 \u0C07\u0C02\u0C1F\u0C3F\u0C15\u0C3F \u0C1A\u0C47\u0C30\u0C41\u0C15\u0C41\u0C02\u0C1F\u0C3E\u0C30\u0C41. \u0C27\u0C28\u0C4D\u0C2F\u0C35\u0C3E\u0C26\u0C3E\u0C32\u0C41! \u{1F6F5}\u{1F95B}`
    openWhatsAppMessage(phone, text)
  }

  const reachable = routeCustomers.filter(c => formatPhone(c.MobileNumber).length >= 10)
  const nextCust = reachable.find(c => !sentIds[c.CustomerID])
  const sentCount = reachable.filter(c => sentIds[c.CustomerID]).length

  useEffect(() => {
    if (!autoRunning) return
    if (!nextCust) {
      setAutoRunning(false)
      setSecondsLeft(INTERVAL_SEC)
      return
    }
    const t = setInterval(
      () =>
        setSecondsLeft(s =>
          s <= 1 ? (setSentIds(p => ({ ...p, [nextCust.CustomerID]: true })), INTERVAL_SEC) : s - 1
        ),
      1000
    )
    return () => clearInterval(t)
  }, [autoRunning, nextCust?.CustomerID])

  const startAuto = async () => {
    const pending = reachable.filter(c => !sentIds[c.CustomerID])
    if (!pending.length) return
    setSentIds(p => ({ ...p, [pending[0].CustomerID]: true }))
    setSecondsLeft(INTERVAL_SEC)
    setAutoRunning(true)
    await fetch(API_URL + '/routes/' + session + '/auto-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start', customers: pending })
    }).catch(() => {})
  }

  const stopAuto = async () => {
    setAutoRunning(false)
    await fetch(API_URL + '/routes/' + session + '/auto-alert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stop' })
    }).catch(() => {})
  }

  const fmtTime = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
  const totalMilk = routeCustomers.reduce((s, c) => s + Number(c.DefaultMilkQuantity || 0), 0)
  const yetCount = routeCustomers.filter(c => getStatus(c.CustomerID) === 'Yet to Delivery').length
  const delCount = routeCustomers.filter(c => getStatus(c.CustomerID) === 'Delivered').length
  const undelCount = routeCustomers.filter(c => getStatus(c.CustomerID) === 'Undelivered').length

  const filtered = routeCustomers.filter(
    c =>
      (statusFilter === 'All' || getStatus(c.CustomerID) === statusFilter) &&
      (!search.trim() ||
        [c.CustomerName, c.ReferenceName, c.CustomerCode, c.MobileNumber].some(v =>
          (v || '').toLowerCase().includes(search.toLowerCase().trim())
        ))
  )

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 pb-24 font-sans">
      <div className="max-w-7xl mx-auto px-2 sm:px-4 pt-2 space-y-4">
        {/* 1. EXECUTIVE NAVY + GOLD HEADER & SLICERS */}
        <div
          className="rounded-xl shadow-md px-5 py-4 text-white border-b-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)',
            borderBottomColor: '#f2c811'
          }}
        >
          <div>
            <div className="text-xs font-medium text-sky-200">
              Sudheer Field Delivery Sheet &bull; {selectedDate}
            </div>
            <h2
              style={{ color: '#ffffff', margin: '2px 0 0' }}
              className="text-lg sm:text-xl font-bold tracking-tight flex items-center gap-2"
            >
              <span>{session === 'Morning' ? '\u2600\uFE0F Morning Route' : '\u{1F319} Evening Route'}</span>
              <span className="px-2 py-0.5 rounded-md bg-white/10 text-[#f2c811] text-xs font-extrabold">
                {routeCustomers.length} Stops
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="px-3.5 py-2 rounded-lg bg-[#f2c811] hover:bg-amber-300 text-slate-950 font-extrabold text-xs shadow-sm cursor-pointer transition"
            >
              {'\u{1F680}'} Start Route Telugu Alert ({reachable.length})
            </button>

            <input
              type="date"
              value={selectedDate}
              onChange={e => setSelectedDate(e.target.value)}
              style={{ colorScheme: 'dark' }}
              className="bg-slate-900/75 border border-white/15 text-white text-xs font-semibold rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
            />

            <button
              type="button"
              onClick={loadRoute}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-800 border border-white/15 text-sky-200 font-bold text-xs cursor-pointer transition"
            >
              {loading ? 'Loading...' : '\u21BB Refresh'}
            </button>
          </div>
        </div>

        {/* 2. CLICKABLE 5 EXECUTIVE KPI FILTER CARDS */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div
            onClick={() => setStatusFilter('All')}
            className={`bg-white rounded-xl p-3.5 shadow-xs border cursor-pointer transition ${
              statusFilter === 'All'
                ? 'border-2 border-[#0b4a8c] ring-2 ring-sky-200'
                : 'border-slate-200/80 hover:border-sky-300'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">All Route</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{routeCustomers.length}</div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">Total route stops</div>
          </div>

          <div
            onClick={() => setStatusFilter('Yet to Delivery')}
            className={`bg-white rounded-xl p-3.5 shadow-xs border cursor-pointer transition ${
              statusFilter === 'Yet to Delivery'
                ? 'border-2 border-amber-500 ring-2 ring-amber-200'
                : 'border-slate-200/80 hover:border-amber-300'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Yet to Delivery</div>
            <div className="text-2xl font-extrabold text-amber-600 mt-1">{yetCount}</div>
            <div className="text-[11px] font-medium text-amber-700 mt-0.5">Pending stops</div>
          </div>

          <div
            onClick={() => setStatusFilter('Delivered')}
            className={`bg-white rounded-xl p-3.5 shadow-xs border cursor-pointer transition ${
              statusFilter === 'Delivered'
                ? 'border-2 border-emerald-500 ring-2 ring-emerald-200'
                : 'border-slate-200/80 hover:border-emerald-300'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Delivered</div>
            <div className="text-2xl font-extrabold text-emerald-600 mt-1">{delCount}</div>
            <div className="text-[11px] font-medium text-emerald-700 mt-0.5">Completed stops</div>
          </div>

          <div
            onClick={() => setStatusFilter('Undelivered')}
            className={`bg-white rounded-xl p-3.5 shadow-xs border cursor-pointer transition ${
              statusFilter === 'Undelivered'
                ? 'border-2 border-rose-500 ring-2 ring-rose-200'
                : 'border-slate-200/80 hover:border-rose-300'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Undelivered</div>
            <div className="text-2xl font-extrabold text-rose-600 mt-1">{undelCount}</div>
            <div className="text-[11px] font-medium text-rose-600 mt-0.5">Skipped / Absent</div>
          </div>

          <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80 col-span-2 sm:col-span-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Expected Milk</div>
            <div className="text-2xl font-extrabold text-sky-700 mt-1">{totalMilk.toFixed(2)} L</div>
            <div className="text-[11px] font-medium text-sky-700 mt-0.5">{session} route quota</div>
          </div>
        </div>

        {/* 3. SEARCH TOOLBAR */}
        <div className="bg-white rounded-xl p-2.5 shadow-xs border border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
          <input
            type="text"
            placeholder="Search customer, reference, or mobile..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b4a8c]"
          />
          {statusFilter !== 'All' && (
            <button
              type="button"
              onClick={() => setStatusFilter('All')}
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-[#f2c811] text-xs font-extrabold cursor-pointer"
            >
              Showing: {statusFilter} &times; Clear
            </button>
          )}
        </div>

        {error && (
          <div className="px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-extrabold">
            {error}
          </div>
        )}

        {/* 4. ROUTE CUSTOMER CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {filtered.map((c, i) => {
            const st = getStatus(c.CustomerID)
            const isDel = st === 'Delivered'
            const isUndel = st === 'Undelivered'
            return (
              <div
                key={c.CustomerID}
                className={`bg-white rounded-2xl p-4 shadow-xs border transition flex flex-col justify-between ${
                  isDel
                    ? 'border-l-4 border-l-emerald-500 border-slate-200/90'
                    : isUndel
                    ? 'border-l-4 border-l-rose-500 border-rose-200/90'
                    : 'border-l-4 border-l-amber-400 border-slate-200/90 hover:border-sky-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-[#0f172a] text-[#f2c811] font-mono text-[11px] font-extrabold">
                        #{c.RouteOrder || i + 1}
                      </span>
                      <h3 style={{ margin: 0 }} className="text-sm font-extrabold text-slate-900">
                        {c.CustomerName}
                      </h3>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                        isDel
                          ? 'bg-emerald-100 text-emerald-700'
                          : isUndel
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {st}
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-slate-600">
                    <p style={{ margin: 0 }}>
                      <strong className="text-slate-700">Reference:</strong> {c.ReferenceName || '-'}
                    </p>
                    <p style={{ margin: 0 }}>
                      <strong className="text-slate-700">Default Qty:</strong>{' '}
                      <span className="font-bold text-slate-900">
                        {Number(c.DefaultMilkQuantity || 0).toFixed(2)} L
                      </span>{' '}
                      <span className="text-slate-500">({'\u20B9'}{c.MilkRate}/L)</span>
                    </p>
                    <p style={{ margin: 0 }}>
                      <strong className="text-slate-700">Mobile:</strong> {c.MobileNumber || '-'}
                    </p>
                  </div>
                </div>

                {formatPhone(c.MobileNumber) && (
                  <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-slate-100">
                    <a
                      href={'tel:' + c.MobileNumber}
                      className="flex-1 text-center py-2 px-2 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 font-extrabold no-underline text-xs transition"
                    >
                      {'\u{1F4DE}'} Call
                    </a>
                    <button
                      type="button"
                      onClick={() => openWhatsAppDirect(c)}
                      className="flex-1 py-2 px-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-extrabold text-xs cursor-pointer transition"
                    >
                      {'\u{1F4AC}'} Telugu Alert
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* AUTO-ALERT MODAL (Executive Navy + Gold Theme) */}
      {showModal && (
        <div
          style={{ zIndex: 9999 }}
          className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3"
          onClick={() => {
            setShowModal(false)
            stopAuto()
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
                {'\u{1F680}'} {session} Route Telugu Alert (2-Min Auto)
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowModal(false)
                  stopAuto()
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-900/70 text-[#f2c811] text-xs font-extrabold cursor-pointer"
              >
                {'\u2715'}
              </button>
            </div>

            <div className="p-4">
              <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl mb-3">
                <div className="flex items-center justify-between mb-2">
                  <strong className="text-xs text-emerald-800">
                    Sent: {sentCount} / {reachable.length}
                  </strong>
                  {autoRunning && nextCust && (
                    <span className="bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full font-extrabold text-xs">
                      {'\u23F1'} Next ({nextCust.CustomerName}) in {fmtTime(secondsLeft)}
                    </span>
                  )}
                </div>

                {nextCust ? (
                  <div className="flex gap-2 flex-wrap">
                    {!autoRunning ? (
                      <button
                        type="button"
                        onClick={startAuto}
                        className="flex-1 py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-extrabold text-xs cursor-pointer"
                      >
                        {'\u25B6'} Start Auto-Send (Every 2 Mins)
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={stopAuto}
                        className="flex-1 py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs cursor-pointer"
                      >
                        {'\u23F8'} Pause Timer
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        openWhatsAppDirect(nextCust)
                        setSecondsLeft(INTERVAL_SEC)
                      }}
                      className="py-2 px-3 rounded-lg bg-[#0b4a8c] text-white font-extrabold text-xs cursor-pointer"
                    >
                      Send Now ({nextCust.CustomerName})
                    </button>
                  </div>
                ) : (
                  <div className="font-extrabold text-xs text-emerald-900">
                    {'\u2705'} All {reachable.length} route customers notified!
                  </div>
                )}
              </div>

              <div className="grid gap-2 max-h-[50vh] overflow-y-auto">
                {reachable.map((c, i) => (
                  <div
                    key={c.CustomerID}
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border ${
                      sentIds[c.CustomerID] ? 'bg-emerald-50/70 border-emerald-200' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div>
                      <strong className="text-xs text-slate-900">
                        #{c.RouteOrder || i + 1} {c.CustomerName}
                      </strong>
                      <div className="text-[11px] text-slate-500">{c.MobileNumber}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openWhatsAppDirect(c)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                        sentIds[c.CustomerID]
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-[#0b4a8c] text-white'
                      }`}
                    >
                      {sentIds[c.CustomerID] ? '\u2713 Sent Again' : 'Send Telugu Msg'}
                    </button>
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