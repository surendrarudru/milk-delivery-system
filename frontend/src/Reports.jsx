import React, { useState, useMemo, useRef, useEffect } from 'react'
import { API_URL, TELUGU_MONTHS } from './utils/dairyShared'
import DeliveryHistory from './DeliveryHistory'

const MONTHS = [
  { value: 1, en: 'January', te: TELUGU_MONTHS[0] },
  { value: 2, en: 'February', te: TELUGU_MONTHS[1] },
  { value: 3, en: 'March', te: TELUGU_MONTHS[2] },
  { value: 4, en: 'April', te: TELUGU_MONTHS[3] },
  { value: 5, en: 'May', te: TELUGU_MONTHS[4] },
  { value: 6, en: 'June', te: TELUGU_MONTHS[5] },
  { value: 7, en: 'July', te: TELUGU_MONTHS[6] },
  { value: 8, en: 'August', te: TELUGU_MONTHS[7] },
  { value: 9, en: 'September', te: TELUGU_MONTHS[8] },
  { value: 10, en: 'October', te: TELUGU_MONTHS[9] },
  { value: 11, en: 'November', te: TELUGU_MONTHS[10] },
  { value: 12, en: 'December', te: TELUGU_MONTHS[11] },
]

const DEFAULT_VENNAPUSA_RATE = 1000

const formatINR = (num) => {
  const n = Number(num) || 0
  return `₹${Math.round(n).toLocaleString('en-IN')}`
}

const formatLitres = (num) => `${(Number(num) || 0).toFixed(2)} L`
const formatKg = (num) => `${(Number(num) || 0).toFixed(2)} Kg`

export default function Reports({ onNavigate }) {
  const now = new Date()
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1)
  const [selectedYear, setSelectedYear] = useState(now.getFullYear())
  const [routeFilter, setRouteFilter] = useState('ALL')
  const [ledgerFilter, setLedgerFilter] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [activeDay, setActiveDay] = useState(null)
  const [selectedCustomer, setSelectedCustomer] = useState(null)

  const [customers, setCustomers] = useState([])
  const [morningIds, setMorningIds] = useState(new Set())
  const [eveningIds, setEveningIds] = useState(new Set())
  const [monthlyRows, setMonthlyRows] = useState([])
  const [dailyPulse, setDailyPulse] = useState([])
  const [trendsData, setTrendsData] = useState([])
  const [loading, setLoading] = useState(true)

  const ledgerRef = useRef(null)

  const monthObj = MONTHS.find((m) => m.value === Number(selectedMonth)) || MONTHS[11]
  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate()

  async function loadReports() {
    setLoading(true)
    try {
      const mCount = Math.max(1, (selectedYear - 2026) * 12 + (selectedMonth - 10) + 1)
      const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`

      const fetchJsonRetry = async (url, retries = 2) => {
        for (let i = 0; i <= retries; i++) {
          try {
            const res = await fetch(url)
            if (res.ok) return await res.json()
          } catch {}
          if (i < retries) await new Promise((r) => setTimeout(r, 350 * (i + 1)))
        }
        return null
      }

      const [custListRaw, mListRaw, eListRaw, billJsonRaw, ovJsonRaw, tdRaw, payJsonRaw] = await Promise.all([
        fetchJsonRetry(`${API_URL}/customers-summary`),
        fetchJsonRetry(`${API_URL}/routes/morning`),
        fetchJsonRetry(`${API_URL}/routes/evening`),
        fetchJsonRetry(`${API_URL}/billing/monthly-summary/${selectedYear}/${selectedMonth}`),
        fetchJsonRetry(`${API_URL}/reports/monthly-overview/${selectedYear}/${selectedMonth}`),
        fetchJsonRetry(`${API_URL}/reports/trends?year=${selectedYear}&month=${selectedMonth}&months=${mCount}`),
        fetchJsonRetry(`${API_URL}/payments`, 1),
      ])

      const custList = Array.isArray(custListRaw) ? custListRaw : []
      setCustomers(custList)

      const rateMap = {}
      const milkRateMap = {}
      custList.forEach((c) => {
        const cid = Number(c.CustomerID)
        rateMap[cid] = Number(c.VennaPusaRate || DEFAULT_VENNAPUSA_RATE)
        milkRateMap[cid] = Number(c.MilkRate || c.RatePerLitre || 100)
      })

      if (Array.isArray(mListRaw)) {
        setMorningIds(new Set(mListRaw.map((x) => Number(x.CustomerID))))
      }
      if (Array.isArray(eListRaw)) {
        setEveningIds(new Set(eListRaw.map((x) => Number(x.CustomerID))))
      }
      if (Array.isArray(tdRaw)) {
        setTrendsData(tdRaw)
      }

      const perCustPay = {}
      if (Array.isArray(payJsonRaw)) {
        payJsonRaw.forEach((p) => {
          const dt = String(p.PaymentDate || p.Date || p.CreatedAt || '')
          if (dt.startsWith(monthPrefix)) {
            const cid = Number(p.CustomerID)
            if (cid) perCustPay[cid] = (perCustPay[cid] || 0) + Number(p.Amount || p.AmountPaid || 0)
          }
        })
      }

      const billJson = billJsonRaw || {}
      const ovJson = Array.isArray(ovJsonRaw) ? ovJsonRaw : []
      const bRows = Array.isArray(billJson?.Rows) ? billJson.Rows : []
      const ovMap = {}
      ovJson.forEach((o) => { ovMap[o.CustomerID] = o })

      const buildRows = (sessMilk = {}, sessVpQty = {}) => {
        const computeVpQty = (cid, rawQty, vpTotal) => {
          const q = Number(rawQty || 0) || Number(sessVpQty[cid] || 0)
          if (q > 0) return q
          const rate = rateMap[cid] || DEFAULT_VENNAPUSA_RATE
          return vpTotal > 0 && rate > 0 ? Math.round((vpTotal / rate) * 100) / 100 : 0
        }

        if (bRows.some((x) => x.Bill)) {
          return bRows.map((x) => {
            const cid = Number(x.CustomerID)
            const ov = ovMap[x.CustomerID] || {}
            const billQty = Number(x.Bill?.MilkQuantity || 0)
            const ovQty = Number(ov.TotalMilkQuantity ?? ov.MilkQuantity ?? ov.MilkLitres ?? sessMilk[cid] ?? 0)
            const finalQty = billQty > 0 ? billQty : ovQty
            const billMilkTot = Number(x.Bill?.MilkTotal || 0)
            const fallbackMilkTot = finalQty * (milkRateMap[cid] || 100)
            const billPaid = Number(x.Bill?.AmountPaid || 0)
            const ovPaid = Number(ov.AmountPaid || perCustPay[cid] || 0)
            const vpTotal = Number(x.Bill?.VeenaPusaTotal ?? ov.VeenaPusaTotal ?? 0)
            const vpQty = computeVpQty(cid, x.Bill?.VeenaPusaQuantity ?? ov.VeenaPusaQuantity, vpTotal)
            return {
              CustomerID: x.CustomerID,
              CustomerCode: x.CustomerCode,
              CustomerName: x.CustomerName,
              MilkQuantity: finalQty,
              MilkTotal: billMilkTot > 0 ? billMilkTot : fallbackMilkTot,
              VeenaPusaQty: vpQty,
              VeenaPusaTotal: vpTotal,
              PreviousDue: Number(x.Bill?.PreviousDue ?? ov.PreviousDue ?? 0),
              AmountPaid: billPaid > 0 ? billPaid : ovPaid,
              BillStatus: x.Bill?.BillStatus || ov.BillStatus || '',
            }
          })
        }

        if (ovJson.length > 0) {
          return ovJson.map((o) => {
            const cid = Number(o.CustomerID)
            const ovQty = Number(o.TotalMilkQuantity ?? o.MilkQuantity ?? o.MilkLitres ?? sessMilk[cid] ?? 0)
            const vpTotal = Number(o.VeenaPusaTotal ?? 0)
            const vpQty = computeVpQty(cid, o.VeenaPusaQuantity, vpTotal)
            return {
              ...o,
              MilkQuantity: ovQty,
              MilkTotal: Number(o.MilkTotal || 0) || ovQty * (milkRateMap[cid] || 100),
              AmountPaid: Number(o.AmountPaid || perCustPay[cid] || 0),
              VeenaPusaQty: vpQty,
              VeenaPusaTotal: vpTotal,
            }
          })
        }

        return custList.map((c) => {
          const cid = Number(c.CustomerID)
          const q = Number(sessMilk[cid] || 0)
          const vpQ = Number(sessVpQty[cid] || 0)
          const vpTot = vpQ * (rateMap[cid] || DEFAULT_VENNAPUSA_RATE)
          return {
            CustomerID: c.CustomerID,
            CustomerCode: c.CustomerCode,
            CustomerName: c.CustomerName,
            MilkQuantity: q,
            MilkTotal: q * (milkRateMap[cid] || 100),
            VeenaPusaQty: vpQ,
            VeenaPusaTotal: vpTot,
            PreviousDue: Number(c.TotalDue || 0),
            AmountPaid: Number(perCustPay[cid] || 0),
            BillStatus: '',
          }
        })
      }

      // Render immediately with summary endpoints
      setMonthlyRows(buildRows())

      // Fetch daily sessions in safe batches of 5 days and backfill any missing figures
      const pulse = []
      const sessMilk = {}
      const sessVpQty = {}
      const nowD = new Date()
      const maxDayToFetch =
        selectedYear === nowD.getFullYear() && selectedMonth === nowD.getMonth() + 1
          ? Math.min(daysInMonth, nowD.getDate())
          : daysInMonth

      for (let start = 1; start <= maxDayToFetch; start += 5) {
        const end = Math.min(maxDayToFetch, start + 4)
        const batchReqs = []
        for (let d = start; d <= end; d++) {
          const ds = `${monthPrefix}-${String(d).padStart(2, '0')}`
          batchReqs.push(
            fetchJsonRetry(`${API_URL}/delivery/session/${ds}/Morning`, 1),
            fetchJsonRetry(`${API_URL}/delivery/session/${ds}/Evening`, 1)
          )
        }
        const batchRes = await Promise.all(batchReqs)
        for (let d = start; d <= end; d++) {
          const idx = (d - start) * 2
          const mData = batchRes[idx]
          const eData = batchRes[idx + 1]
          let mSum = 0
          let eSum = 0
          if (Array.isArray(mData?.Deliveries)) {
            mData.Deliveries.forEach((item) => {
              if (item.DeliveryStatus === 'Delivered') {
                const q = Number(item.MilkQuantity || 0)
                mSum += q
                const cid = Number(item.CustomerID)
                if (cid) {
                  sessMilk[cid] = (sessMilk[cid] || 0) + q
                  if (item.VeenaPusaDelivered) {
                    sessVpQty[cid] = (sessVpQty[cid] || 0) + Number(item.VeenaPusaQuantity || 0)
                  }
                }
              }
            })
          }
          if (Array.isArray(eData?.Deliveries)) {
            eData.Deliveries.forEach((item) => {
              if (item.DeliveryStatus === 'Delivered') {
                const q = Number(item.MilkQuantity || 0)
                eSum += q
                const cid = Number(item.CustomerID)
                if (cid) {
                  sessMilk[cid] = (sessMilk[cid] || 0) + q
                  if (item.VeenaPusaDelivered) {
                    sessVpQty[cid] = (sessVpQty[cid] || 0) + Number(item.VeenaPusaQuantity || 0)
                  }
                }
              }
            })
          }
          if (mSum > 0 || eSum > 0) {
            pulse.push({
              day: d,
              am: Number(mSum.toFixed(1)),
              pm: Number(eSum.toFixed(1)),
              total: Number((mSum + eSum).toFixed(1)),
            })
          }
        }
      }
      setDailyPulse(pulse)
      setMonthlyRows(buildRows(sessMilk, sessVpQty))
    } catch {} finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    loadReports()
  }, [selectedYear, selectedMonth])

  const isFinalized = useMemo(() => {
    return monthlyRows.some((r) => String(r.BillStatus || '').toLowerCase() === 'finalized')
  }, [monthlyRows])

  const isCurrentUnfinalizedMonth = useMemo(() => {
    const d = new Date()
    return selectedYear === d.getFullYear() && selectedMonth === d.getMonth() + 1 && !isFinalized
  }, [selectedYear, selectedMonth, isFinalized])

  const normalizedCustomers = useMemo(() => {
    const custMap = {}
    customers.forEach((c) => { custMap[c.CustomerID] = c })
    const mMap = {}
    monthlyRows.forEach((r) => { mMap[r.CustomerID] = r })
    const allIds = Array.from(new Set([...customers.map((c) => c.CustomerID), ...monthlyRows.map((r) => r.CustomerID)]))

    return allIds
      .map((cid) => {
        const c = custMap[cid] || {}
        const r = mMap[cid] || {}
        const idNum = Number(cid)
        const inM = morningIds.has(idNum)
        const inE = eveningIds.has(idNum)
        const route = inM && inE ? 'AM+PM' : inE ? 'PM' : 'AM'

        const milkLitres = Number(r.MilkQuantity ?? r.TotalLitres ?? 0)
        const dailySub = Number(c.DefaultMilkQuantity ?? c.DefaultQuantity ?? c.DailyQuantity ?? 0)
        const nowRef = new Date()
        const refDays =
          selectedYear === nowRef.getFullYear() && selectedMonth === nowRef.getMonth() + 1
            ? Math.max(1, nowRef.getDate())
            : daysInMonth
        const expectedMonthMilk = dailySub > 0 ? Math.round(dailySub * refDays * 100) / 100 : 0
        const vennapusaAmount = Number(r.VeenaPusaTotal ?? 0)
        const rate = Number(c.VennaPusaRate || DEFAULT_VENNAPUSA_RATE)
        const rawVpQty = Number(r.VeenaPusaQty ?? r.VeenaPusaQuantity ?? 0)
        const vennapusaKg =
          rawVpQty > 0 ? rawVpQty : vennapusaAmount > 0 && rate > 0 ? vennapusaAmount / rate : 0

        const monthBill = (Number(r.MilkTotal ?? 0) + vennapusaAmount) || Number(r.CurrentMonthBill ?? 0)
        const oldDue = Number(r.PreviousDue ?? 0)
        const paid = Number(r.AmountPaid ?? 0)

        let netBalance = isCurrentUnfinalizedMonth && c.CustomerID
          ? (Number(c.TotalDue || 0) - Number(c.TotalAdvance || 0))
          : oldDue + monthBill - paid
        netBalance = Math.round(netBalance * 100) / 100
        if (Math.abs(netBalance) < 0.01) netBalance = 0

        return {
          id: cid,
          code: r.CustomerCode || c.CustomerCode || '',
          name: r.CustomerName || c.CustomerName || '',
          reference: c.ReferenceName || '',
          route,
          isActive: c.IsActive !== false,
          milkLitres,
          dailySub,
          expectedMonthMilk,
          vennapusaKg: Math.round(vennapusaKg * 100) / 100,
          vennapusaAmount: Math.round(vennapusaAmount * 100) / 100,
          monthBill: Math.round(monthBill * 100) / 100,
          oldDue: Math.round(oldDue * 100) / 100,
          paid: Math.round(paid * 100) / 100,
          netBalance,
          fullCust: c.CustomerID ? c : r,
        }
      })
      .filter((c) => c.isActive || Math.abs(c.netBalance) > 0.01 || c.monthBill > 0.01 || c.vennapusaAmount > 0.01)
      .sort((a, b) => String(a.code).localeCompare(String(b.code)))
  }, [customers, monthlyRows, morningIds, eveningIds, isCurrentUnfinalizedMonth, selectedYear, selectedMonth, daysInMonth])

  const routeFilteredCustomers = useMemo(() => {
    if (routeFilter === 'ALL') return normalizedCustomers
    return normalizedCustomers.filter((c) => {
      if (routeFilter === 'AM') return c.route === 'AM' || c.route === 'AM+PM'
      if (routeFilter === 'PM') return c.route === 'PM' || c.route === 'AM+PM'
      return true
    })
  }, [normalizedCustomers, routeFilter])

  const kpis = useMemo(() => {
    const activeList = routeFilteredCustomers.filter((c) => c.isActive)
    const activeCount = activeList.length
    const amCount = activeList.filter((c) => c.route === 'AM' || c.route === 'AM+PM').length
    const pmCount = activeList.filter((c) => c.route === 'PM' || c.route === 'AM+PM').length

    const totalMilk = routeFilteredCustomers.reduce((s, c) => s + c.milkLitres, 0)
    const totalVennapusaKg = routeFilteredCustomers.reduce((s, c) => s + c.vennapusaKg, 0)
    const totalVennapusaRev = routeFilteredCustomers.reduce((s, c) => s + c.vennapusaAmount, 0)
    const vennapusaBuyers = routeFilteredCustomers.filter((c) => c.vennapusaKg > 0 || c.vennapusaAmount > 0).length

    const totalBilled = routeFilteredCustomers.reduce((s, c) => s + c.monthBill, 0)
    let totalCollected = routeFilteredCustomers.reduce((s, c) => s + c.paid, 0)
    if (routeFilter === 'ALL' && totalCollected <= 0 && trendsData.length > 0) {
      const latest = trendsData[trendsData.length - 1]
      if (Number(latest?.Collected || 0) > 0) totalCollected = Number(latest.Collected)
    }
    const dueAccounts = routeFilteredCustomers.filter((c) => c.netBalance > 0.01)
    const totalOutstanding = dueAccounts.reduce((s, c) => s + c.netBalance, 0)

    const collectible = totalCollected + totalOutstanding
    const collectionRate = collectible > 0 ? Math.min(100, Math.round((totalCollected / collectible) * 100)) : 100

    return {
      activeCount,
      amCount,
      pmCount,
      totalMilk,
      totalVennapusaKg,
      totalVennapusaRev,
      vennapusaBuyers,
      totalBilled,
      totalCollected,
      collectionRate,
      totalOutstanding,
      dueCount: dueAccounts.length,
    }
  }, [routeFilteredCustomers, routeFilter, trendsData])

  const topPending = useMemo(() => {
    return [...routeFilteredCustomers]
      .filter((c) => c.netBalance > 0.01)
      .sort((a, b) => b.netBalance - a.netBalance)
      .slice(0, 5)
  }, [routeFilteredCustomers, routeFilter, trendsData])

  const topVennapusa = useMemo(() => {
    return [...routeFilteredCustomers]
      .filter((c) => c.vennapusaKg > 0 || c.vennapusaAmount > 0)
      .sort((a, b) => b.vennapusaAmount - a.vennapusaAmount)
      .slice(0, 5)
  }, [routeFilteredCustomers, routeFilter, trendsData])

  const inspectedDay = useMemo(() => {
    if (!dailyPulse.length) return null
    if (activeDay != null) return dailyPulse.find((d) => d.day === activeDay) || dailyPulse[dailyPulse.length - 1]
    return dailyPulse[dailyPulse.length - 1]
  }, [activeDay, dailyPulse])

  const ledgerCounts = useMemo(() => {
    const all = routeFilteredCustomers.length
    const vennapusa = routeFilteredCustomers.filter((c) => c.vennapusaKg > 0 || c.vennapusaAmount > 0).length
    const due = routeFilteredCustomers.filter((c) => c.netBalance > 0.01).length
    const settled = routeFilteredCustomers.filter((c) => c.netBalance <= 0.01).length
    return { all, vennapusa, due, settled }
  }, [routeFilteredCustomers, routeFilter, trendsData])

  const filteredLedger = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return routeFilteredCustomers.filter((c) => {
      if (ledgerFilter === 'VENNAPUSA' && c.vennapusaKg <= 0 && c.vennapusaAmount <= 0) return false
      if (ledgerFilter === 'DUE' && c.netBalance <= 0.01) return false
      if (ledgerFilter === 'SETTLED' && c.netBalance > 0.01) return false
      if (q) {
        const hay = `${c.code} ${c.name} ${c.reference || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [routeFilteredCustomers, ledgerFilter, searchQuery])

  const maxMilkInLedger = useMemo(
    () => Math.max(1, ...filteredLedger.map((c) => c.milkLitres)),
    [filteredLedger]
  )

  const ledgerTotals = useMemo(() => {
    return filteredLedger.reduce(
      (acc, c) => {
        acc.milk += c.milkLitres
        acc.vennapusaKg += c.vennapusaKg
        acc.vennapusaAmt += c.vennapusaAmount
        acc.monthBill += c.monthBill
        acc.oldDue += c.oldDue
        acc.paid += c.paid
        acc.netDue += c.netBalance > 0.01 ? c.netBalance : 0
        return acc
      },
      { milk: 0, vennapusaKg: 0, vennapusaAmt: 0, monthBill: 0, oldDue: 0, paid: 0, netDue: 0 }
    )
  }, [filteredLedger])

  const scrollToLedgerWithFilter = (filterType) => {
    setLedgerFilter(filterType)
    ledgerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleExportCSV = () => {
    const headers = [
      'Code',
      'Customer',
      'Reference',
      'Route',
      'Milk (L)',
      'Vennapusa (Kg)',
      'Vennapusa (INR)',
      'Month Bill (INR)',
      'Old Due (INR)',
      'Paid (INR)',
      'Net Balance (INR)',
      'Status',
    ]
    const rows = filteredLedger.map((c) => [
      c.code,
      `"${String(c.name).replace(/"/g, '""')}"`,
      `"${String(c.reference || '').replace(/"/g, '""')}"`,
      c.route,
      c.milkLitres.toFixed(2),
      c.vennapusaKg.toFixed(2),
      c.vennapusaAmount,
      c.monthBill,
      c.oldDue,
      c.paid,
      c.netBalance,
      c.netBalance > 0.01 ? 'DUE' : c.netBalance < -0.01 ? 'ADV' : 'SETTLED',
    ])
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Milk_Vennapusa_Executive_${monthObj.en}_${selectedYear}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Donut Chart Geometry
  const donutTotal = Math.max(1, kpis.totalBilled + kpis.totalCollected + kpis.totalOutstanding)
  const billedPct = Math.round((kpis.totalBilled / donutTotal) * 100)
  const collectedPct = Math.round((kpis.totalCollected / donutTotal) * 100)
  const duePct = Math.max(0, 100 - billedPct - collectedPct)

  const radius = 44
  const circumference = 2 * Math.PI * radius
  const seg1 = (billedPct / 100) * circumference
  const seg2 = (collectedPct / 100) * circumference
  const seg3 = (duePct / 100) * circumference

  // 3-Line SVG Chart Geometry
  const chartW = 980
  const chartH = 220
  const padL = 36
  const padR = 20
  const padT = 26
  const padB = 28
  const maxDailyVal = Math.max(5, ...dailyPulse.map((d) => d.total)) * 1.15

  const getX = (index) =>
    padL + (dailyPulse.length === 1 ? (chartW - padL - padR) / 2 : (index / Math.max(1, dailyPulse.length - 1)) * (chartW - padL - padR))
  const getY = (val) => chartH - padB - (val / maxDailyVal) * (chartH - padT - padB)

  const buildPath = (key) =>
    dailyPulse.map((d, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(d[key])}`).join(' ')

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 pb-14 font-sans">
      <div className="max-w-7xl mx-auto px-2 sm:px-4 pt-2 space-y-4">
        {/* 1. EXECUTIVE HEADER & GLOBAL SLICERS */}
        <div
          className="rounded-xl shadow-md px-5 py-4 text-white border-b-4 relative"
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)',
            borderBottomColor: '#f2c811',
          }}
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-sky-200">
                <span>
                  {monthObj.en} {selectedYear} ({monthObj.te})
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase ${
                    isFinalized
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                  }`}
                >
                  {isFinalized ? 'FINALIZED' : 'DRAFT BILL'}
                </span>
              </div>
              <h1 style={{ color: '#ffffff', margin: '2px 0 0' }} className="text-lg sm:text-xl font-bold tracking-tight whitespace-nowrap">
                Milk &amp; Vennapusa Executive Dashboard
              </h1>
            </div>

            {/* Slicers & Quick Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg bg-slate-900/60 p-1 border border-white/10">
                {[
                  { id: 'ALL', label: 'All Routes' },
                  { id: 'AM', label: 'Morning' },
                  { id: 'PM', label: 'Evening' },
                ].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRouteFilter(r.id)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                      routeFilter === r.id
                        ? 'bg-[#f2c811] text-slate-950 shadow-sm'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="bg-slate-900/70 border border-white/15 text-white text-xs font-medium rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
              >
                {MONTHS.map((m) => (
                  <option key={m.value} value={m.value} className="text-slate-900">
                    {m.en} ({m.te})
                  </option>
                ))}
              </select>

              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="bg-slate-900/70 border border-white/15 text-white text-xs font-medium rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
              >
                {[2026, 2027].map((yr) => (
                  <option key={yr} value={yr} className="text-slate-900">
                    {yr}
                  </option>
                ))}
              </select>

              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('dailyDelivery')}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold shadow-sm transition"
                >
                  + Daily Entry
                </button>
              )}

              <button
                type="button"
                onClick={handleExportCSV}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-white text-xs font-semibold transition"
              >
                Export CSV
              </button>
            </div>
          </div>
        </div>

        {/* 2. TOP KPI SUMMARY CARDS (6 Actionable Cards) */}
        <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('customers')}
            className="text-left bg-white rounded-xl p-3.5 shadow-sm border border-slate-200/80 hover:border-sky-400 hover:shadow transition group"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <span>Active Customers</span>
              <span className="text-sky-600 group-hover:underline">Manage →</span>
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">{kpis.activeCount}</div>
            <div className="text-[11px] font-medium text-sky-700 mt-0.5">
              AM: {kpis.amCount} • PM: {kpis.pmCount}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate && onNavigate('dailyDelivery')}
            className="text-left bg-white rounded-xl p-3.5 shadow-sm border border-slate-200/80 hover:border-teal-400 hover:shadow transition group"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <span>Milk Volume</span>
              <span className="text-teal-600 group-hover:underline">Entry →</span>
            </div>
            <div className="text-2xl font-extrabold text-sky-700 mt-1">
              {kpis.totalMilk.toFixed(1)} L
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{routeFilteredCustomers.length} total accounts</div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate && onNavigate('payments')}
            className="text-left bg-white rounded-xl p-3.5 shadow-sm border border-slate-200/80 hover:border-amber-400 hover:shadow transition group"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <span>Vennapusa</span>
              <span className="text-amber-600 group-hover:underline">Add-ons →</span>
            </div>
            <div className="text-2xl font-extrabold text-amber-600 mt-1">
              {formatKg(kpis.totalVennapusaKg)}
            </div>
            <div className="text-[11px] font-medium text-amber-700 mt-0.5">
              {formatINR(kpis.totalVennapusaRev)} ({kpis.vennapusaBuyers} Buyers)
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate && onNavigate('monthlyBills')}
            className="text-left bg-white rounded-xl p-3.5 shadow-sm border border-slate-200/80 hover:border-indigo-400 hover:shadow transition group"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <span>{monthObj.en} Billed</span>
              <span className="text-indigo-600 group-hover:underline">Bills →</span>
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {formatINR(kpis.totalBilled)}
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                  isFinalized ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                }`}
              >
                {isFinalized ? 'FINALIZED' : 'DRAFT'}
              </span>
              <span className="text-[11px] text-slate-500 truncate">Milk + Vennapusa</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate && onNavigate('payments')}
            className="text-left bg-white rounded-xl p-3.5 shadow-sm border border-slate-200/80 hover:border-emerald-400 hover:shadow transition group"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <span>Total Collected</span>
              <span className="text-emerald-600 group-hover:underline">Payments →</span>
            </div>
            <div className="text-2xl font-extrabold text-emerald-600 mt-1">
              {formatINR(kpis.totalCollected)}
            </div>
            <div className="text-[11px] font-medium text-emerald-700 mt-0.5">
              Collection rate: {kpis.collectionRate}%
            </div>
          </button>

          <button
            type="button"
            onClick={() => scrollToLedgerWithFilter('DUE')}
            className="text-left bg-white rounded-xl p-3.5 shadow-sm border border-slate-200/80 hover:border-rose-400 hover:shadow transition group"
          >
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
              <span>Outstanding Due</span>
              <span className="text-rose-600 group-hover:underline">Filter ↓</span>
            </div>
            <div className="text-2xl font-extrabold text-rose-600 mt-1">
              {formatINR(kpis.totalOutstanding)}
            </div>
            <div className="text-[11px] font-medium text-rose-600 mt-0.5">
              {kpis.dueCount} pending accounts
            </div>
          </button>
        </section>

        {/* 3. VISUAL ANALYTICS SECTION */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card 1: Revenue vs Collected vs Due (Donut) */}
          <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200/80 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Revenue vs Collected vs Due ({monthObj.en})
                </h2>
                <p className="text-[11px] text-slate-500">Current month breakdown with exact values</p>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-sky-50 text-sky-700">
                {monthObj.en} {selectedYear}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <div className="relative w-32 h-32 shrink-0">
                <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                  <circle cx="60" cy="60" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="14" />
                  <circle
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke="#0284c7"
                    strokeWidth="14"
                    strokeDasharray={`${seg1} ${circumference}`}
                    strokeDashoffset={0}
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="14"
                    strokeDasharray={`${seg2} ${circumference}`}
                    strokeDashoffset={-seg1}
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={radius}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="14"
                    strokeDasharray={`${seg3} ${circumference}`}
                    strokeDashoffset={-(seg1 + seg2)}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[9px] font-bold uppercase text-slate-400">
                    {monthObj.en.slice(0, 3)}
                  </span>
                  <span className="text-xs font-extrabold text-slate-900">
                    {formatINR(kpis.totalBilled)}
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-600">
                    {kpis.collectionRate}% Paid
                  </span>
                </div>
              </div>

              <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-sky-50 border border-sky-100">
                  <div>
                    <div className="text-[11px] font-bold text-slate-700">Revenue Billed</div>
                    <div className="text-[10px] text-slate-500">{billedPct}% share</div>
                  </div>
                  <div className="text-xs font-extrabold text-sky-700">
                    {formatINR(kpis.totalBilled)}
                  </div>
                </div>

                <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-100">
                  <div>
                    <div className="text-[11px] font-bold text-slate-700">Collected (Paid)</div>
                    <div className="text-[10px] text-slate-500">{collectedPct}% share</div>
                  </div>
                  <div className="text-xs font-extrabold text-emerald-700">
                    {formatINR(kpis.totalCollected)}
                  </div>
                </div>

                <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-rose-50 border border-rose-100">
                  <div>
                    <div className="text-[11px] font-bold text-slate-700">Pending Due</div>
                    <div className="text-[10px] text-slate-500">{duePct}% share</div>
                  </div>
                  <div className="text-xs font-extrabold text-rose-600">
                    {formatINR(kpis.totalOutstanding)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Top 5 Pending Balances */}
          <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200/80 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Top 5 Pending Balances</h2>
                <p className="text-[11px] text-slate-500">Click any bar to inspect customer ledger</p>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-600">
                Action Required
              </span>
            </div>

            <div className="space-y-2.5 flex-1">
              {topPending.length === 0 ? (
                <div className="text-xs text-slate-400 py-8 text-center">No pending dues!</div>
              ) : (
                topPending.map((c) => {
                  const maxDue = topPending[0]?.netBalance || 1
                  const pct = Math.max(8, Math.round((c.netBalance / maxDue) * 100))
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCustomer(c.fullCust)}
                      className="w-full text-left group"
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-slate-800 group-hover:text-sky-700 truncate">
                          {c.name}{' '}
                          <span className="text-[10px] font-normal text-slate-400">({c.code})</span>
                        </span>
                        <span className="font-bold text-rose-600 shrink-0 ml-2">
                          {formatINR(c.netBalance)}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-600 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </div>

          {/* Card 3: Vennapusa Report */}
          <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200/80 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Vennapusa Report ({monthObj.en})
                </h2>
                <p className="text-[11px] text-slate-500">Top butter buyers &amp; monthly totals</p>
              </div>
              <button
                type="button"
                onClick={() => scrollToLedgerWithFilter('VENNAPUSA')}
                className="text-[11px] font-bold px-2.5 py-1 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-800 transition"
              >
                Filter Table ↓
              </button>
            </div>

            <div className="space-y-2.5 flex-1">
              {topVennapusa.length === 0 ? (
                <div className="text-xs text-slate-400 py-8 text-center">
                  No Vennapusa orders this month.
                </div>
              ) : (
                topVennapusa.map((c) => {
                  const maxAmt = topVennapusa[0]?.vennapusaAmount || 1
                  const pct = Math.max(12, Math.round((c.vennapusaAmount / maxAmt) * 100))
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCustomer(c.fullCust)}
                      className="w-full text-left group"
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-semibold text-slate-800 group-hover:text-amber-700 truncate">
                          {c.name}{' '}
                          <span className="text-[10px] font-normal text-slate-400">({c.code})</span>
                        </span>
                        <span className="font-bold text-amber-700 shrink-0 ml-2">
                          {formatKg(c.vennapusaKg)} • {formatINR(c.vennapusaAmount)}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-amber-50 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </section>

        {/* Row 2: Full-Width 3-Line Daily Milk Delivery Pulse */}
        <section className="bg-white rounded-xl p-4 shadow-sm border border-slate-200/80">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Daily Milk Delivery Pulse ({monthObj.en} {selectedYear})
              </h2>
              <p className="text-[11px] text-slate-500">
                Hover or tap any day to inspect exact Morning, Evening &amp; Total litres
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              {inspectedDay && (
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 font-semibold">
                  <span className="text-slate-600">Day {inspectedDay.day}:</span>
                  <span className="text-[#0f766e]">Total {inspectedDay.total} L</span>
                  <span className="text-slate-300">|</span>
                  <span className="text-[#0284c7]">Morning {inspectedDay.am} L</span>
                  <span className="text-slate-300">|</span>
                  <span className="text-[#f59e0b]">Evening {inspectedDay.pm} L</span>
                </div>
              )}

              <div className="flex items-center gap-3 text-[11px] font-semibold">
                <span className="flex items-center gap-1 text-[#0f766e]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0f766e]" /> Total
                </span>
                <span className="flex items-center gap-1 text-[#0284c7]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0284c7]" /> Morning
                </span>
                <span className="flex items-center gap-1 text-[#f59e0b]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]" /> Evening
                </span>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs font-semibold text-slate-500 bg-slate-50 rounded-lg">
              Loading daily delivery pulse...
            </div>
          ) : dailyPulse.length === 0 ? (
            <div className="py-10 text-center text-xs font-semibold text-slate-500 bg-slate-50 rounded-lg">
              No day-wise delivery records found for {monthObj.en} {selectedYear}.
            </div>
          ) : (
            <div className="w-full overflow-x-auto bg-slate-50/70 rounded-lg border border-slate-100 p-1">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[680px] h-52 select-none"
                onMouseLeave={() => setActiveDay(null)}
              >
                {[0.25, 0.5, 0.75, 1].map((frac, idx) => {
                  const y = padT + frac * (chartH - padT - padB)
                  return (
                    <line
                      key={idx}
                      x1={padL}
                      x2={chartW - padR}
                      y1={y}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                  )
                })}

                <path d={buildPath('total')} fill="none" stroke="#0f766e" strokeWidth="2.8" />
                <path d={buildPath('am')} fill="none" stroke="#0284c7" strokeWidth="2.2" />
                <path d={buildPath('pm')} fill="none" stroke="#f59e0b" strokeWidth="2.2" />

                {dailyPulse.map((d, i) => {
                  const x = getX(i)
                  const yTotal = getY(d.total)
                  const yAm = getY(d.am)
                  const yPm = getY(d.pm)
                  const isSelected = inspectedDay?.day === d.day

                  return (
                    <g
                      key={d.day}
                      className="cursor-pointer"
                      onMouseEnter={() => setActiveDay(d.day)}
                      onClick={() => setActiveDay(d.day)}
                    >
                      {isSelected && (
                        <line
                          x1={x}
                          x2={x}
                          y1={padT}
                          y2={chartH - padB}
                          stroke="#94a3b8"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                        />
                      )}

                      <rect
                        x={x - 14}
                        y={padT}
                        width={28}
                        height={chartH - padT - padB}
                        fill="transparent"
                      />

                      <circle
                        cx={x}
                        cy={yTotal}
                        r={isSelected ? 5 : 3.4}
                        fill="#0f766e"
                        stroke="#fff"
                        strokeWidth="1.3"
                      />
                      {d.total > 0 && (i % 2 === 0 || isSelected) && (
                        <text
                          x={x}
                          y={yTotal - 8}
                          textAnchor="middle"
                          fontSize="9.5"
                          fontWeight="800"
                          fill="#0f766e"
                        >
                          {Math.round(d.total)}
                        </text>
                      )}

                      <circle cx={x} cy={yAm} r={isSelected ? 4.2 : 2.8} fill="#0284c7" />
                      <circle cx={x} cy={yPm} r={isSelected ? 4.2 : 2.8} fill="#f59e0b" />

                      <text
                        x={x}
                        y={chartH - 8}
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight={isSelected ? '800' : '600'}
                        fill={isSelected ? '#0f172a' : '#64748b'}
                      >
                        {d.day}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>
          )}
        </section>

        {/* 4. CUSTOMER & VENNAPUSA LEDGER MATRIX */}
        <section
          ref={ledgerRef}
          className="bg-white rounded-xl shadow-md border border-slate-200/80 overflow-hidden"
        >
          <div className="bg-slate-900 text-white px-4 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b-2 border-[#f2c811]">
            <div className="flex flex-wrap items-center gap-2">
              <h2 style={{ color: '#ffffff', margin: 0 }} className="text-sm font-bold tracking-tight">Customer &amp; Vennapusa Ledger Matrix</h2>
              <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 text-[11px] font-bold">
                {filteredLedger.length} Accounts
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  isFinalized
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-400/20 text-amber-300'
                }`}
              >
                {isFinalized ? 'FINALIZED BILL' : 'DRAFT BILL (Running)'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or code..."
                className="bg-slate-800 border border-slate-700 text-xs text-white placeholder-slate-400 rounded-lg px-3 py-1.5 w-48 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
              />

              {[
                { id: 'ALL', label: 'All', count: ledgerCounts.all },
                { id: 'VENNAPUSA', label: 'Vennapusa', count: ledgerCounts.vennapusa },
                { id: 'DUE', label: 'Pending Due', count: ledgerCounts.due },
                { id: 'SETTLED', label: 'Settled / Adv', count: ledgerCounts.settled },
              ].map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setLedgerFilter(btn.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                    ledgerFilter === btn.id
                      ? 'bg-[#f2c811] text-slate-950'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <span>{btn.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] ${
                      ledgerFilter === btn.id
                        ? 'bg-slate-950/15 text-slate-950'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {btn.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-50 border-b border-slate-200 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-600">
            <span>Subscription Fill Legend (vs Running Monthly Quota):</span>
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Normal / Default (95–103%)</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-violet-500" /> Over-Subscribed (&gt;103%)</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Less Subscribed (&lt;95%)</span>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-3 text-center">Route</th>
                  <th className="py-2.5 px-3 text-right">Milk Volume</th>
                  <th className="py-2.5 px-3 text-center">Vennapusa</th>
                  <th className="py-2.5 px-3 text-right">Month Bill</th>
                  <th className="py-2.5 px-3 text-right">Old Due</th>
                  <th className="py-2.5 px-3 text-right">Paid</th>
                  <th className="py-2.5 px-4 text-right">Net Balance</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredLedger.map((c) => {
                  const milkBarPct = Math.round((c.milkLitres / maxMilkInLedger) * 100)
                  return (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedCustomer(c.fullCust)}
                      className="hover:bg-sky-50/70 cursor-pointer transition"
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono font-bold text-slate-600">
                            {c.code}
                          </span>
                          <div>
                            <div className="font-bold text-slate-900">{c.name}</div>
                            {c.reference && (
                              <div className="text-[10px] text-slate-400">{c.reference}</div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            c.route === 'AM'
                              ? 'bg-amber-100 text-amber-800'
                              : c.route === 'PM'
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-teal-100 text-teal-800'
                          }`}
                        >
                          {c.route}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        {(() => {
                          const target = c.expectedMonthMilk
                          const ratio = target > 0 ? c.milkLitres / target : 1
                          const barWidth = target > 0
                            ? Math.min(100, Math.max(c.milkLitres > 0 ? 8 : 0, Math.round(ratio * 100)))
                            : milkBarPct
                          const subState =
                            target <= 0
                              ? 'NO_SUB'
                              : ratio > 1.03
                              ? 'OVER'
                              : ratio < 0.95
                              ? 'LESS'
                              : 'NORMAL'
                          const barColor =
                            subState === 'OVER'
                              ? '#8b5cf6'
                              : subState === 'LESS'
                              ? '#f59e0b'
                              : subState === 'NORMAL'
                              ? '#10b981'
                              : '#0ea5e9'
                          const textColor =
                            subState === 'OVER'
                              ? '#6d28d9'
                              : subState === 'LESS'
                              ? '#b45309'
                              : subState === 'NORMAL'
                              ? '#047857'
                              : '#0369a1'
                          return (
                            <div
                              className="inline-flex flex-col items-end"
                              title={target > 0 ? `Delivered: ${c.milkLitres.toFixed(2)}L | Expected (${c.dailySub}L/day): ${target.toFixed(2)}L` : `${c.milkLitres.toFixed(2)}L`}
                            >
                              <div className="flex items-center gap-1">
                                <span className="font-bold" style={{ color: textColor }}>
                                  {formatLitres(c.milkLitres)}
                                </span>
                                {target > 0 && (
                                  <span
                                    className="text-[9px] font-extrabold px-1 rounded"
                                    style={{
                                      background:
                                        subState === 'OVER'
                                          ? '#ede9fe'
                                          : subState === 'LESS'
                                          ? '#fef3c7'
                                          : '#d1fae5',
                                      color: textColor,
                                    }}
                                  >
                                    {subState === 'OVER'
                                      ? `+${(c.milkLitres - target).toFixed(1)}L`
                                      : subState === 'LESS'
                                      ? `${Math.round(ratio * 100)}%`
                                      : 'OK'}
                                  </span>
                                )}
                              </div>
                              <div className="w-24 h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{ width: `${barWidth}%`, backgroundColor: barColor }}
                                />
                              </div>
                              {target > 0 && (
                                <span className="text-[9.5px] text-slate-400 mt-0.5">
                                  Sub: {target.toFixed(1)}L ({c.dailySub}L/d)
                                </span>
                              )}
                            </div>
                          )
                        })()}
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        {c.vennapusaKg > 0 || c.vennapusaAmount > 0 ? (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                            {formatKg(c.vennapusaKg)} • {formatINR(c.vennapusaAmount)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-bold text-slate-800">
                        {formatINR(c.monthBill)}
                      </td>

                      <td className="py-2.5 px-3 text-right text-slate-500">
                        {formatINR(c.oldDue)}
                      </td>

                      <td className="py-2.5 px-3 text-right font-semibold text-emerald-700">
                        {formatINR(c.paid)}
                      </td>

                      <td className="py-2.5 px-4 text-right">
                        {c.netBalance > 0.01 ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[11px] font-extrabold">
                            {formatINR(c.netBalance)} DUE
                          </span>
                        ) : c.netBalance < -0.01 ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-700 text-[11px] font-extrabold">
                            {formatINR(Math.abs(c.netBalance))} ADV
                          </span>
                        ) : (
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-extrabold">
                            SETTLED
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>

              <tfoot className="sticky bottom-0 z-10 bg-slate-950 text-white text-xs font-bold">
                <tr>
                  <td className="py-3 px-4" colSpan={2}>
                    TOTAL ({filteredLedger.length} Accounts)
                  </td>
                  <td className="py-3 px-3 text-right text-sky-300">
                    {formatLitres(ledgerTotals.milk)}
                  </td>
                  <td className="py-3 px-3 text-center text-amber-300">
                    {formatKg(ledgerTotals.vennapusaKg)} • {formatINR(ledgerTotals.vennapusaAmt)}
                  </td>
                  <td className="py-3 px-3 text-right">{formatINR(ledgerTotals.monthBill)}</td>
                  <td className="py-3 px-3 text-right text-slate-300">
                    {formatINR(ledgerTotals.oldDue)}
                  </td>
                  <td className="py-3 px-3 text-right text-emerald-400">
                    {formatINR(ledgerTotals.paid)}
                  </td>
                  <td className="py-3 px-4 text-right text-rose-400">
                    {formatINR(ledgerTotals.netDue)} DUE
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      </div>

      {selectedCustomer && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          onClick={() => setSelectedCustomer(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-3">
              <h3 className="m-0 font-bold text-slate-900">
                {selectedCustomer.CustomerName} ({selectedCustomer.CustomerCode}) - Delivery History
              </h3>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 font-bold text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
            <DeliveryHistory customer={selectedCustomer} />
          </div>
        </div>
      )}
    </div>
  )
}