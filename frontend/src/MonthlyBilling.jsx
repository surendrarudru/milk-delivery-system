import { API_URL, safeStorage, openWhatsAppMessage } from './utils/dairyShared'
import { useEffect, useState } from 'react'
import './MonthlyBilling.css'

const TE_MONTHS = ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్']
const TE_DAYS = ['ఆది', 'సోమ', 'మంగళ', 'బుధ', 'గురు', 'శుక్ర', 'శని']

function drawRoundedRect(ctx, x, y, w, h, r, fill, stroke = null) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
  if (fill) { ctx.fillStyle = fill; ctx.fill() }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.3; ctx.stroke() }
}

function drawSoilPot(ctx, cx, cy, scale = 1) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(scale, scale)
  // Terracotta Clay Pot Body
  ctx.fillStyle = '#c2410c'
  ctx.beginPath()
  ctx.moveTo(-6, -7)
  ctx.bezierCurveTo(-11, -3, -12, 4, -8, 9)
  ctx.quadraticCurveTo(0, 12, 8, 9)
  ctx.bezierCurveTo(12, 4, 11, -3, 6, -7)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#7c2d12'
  ctx.lineWidth = 1.2
  ctx.stroke()
  // Pot Neck & Rim
  ctx.fillStyle = '#9a3412'
  ctx.fillRect(-5.5, -10, 11, 3.2)
  ctx.beginPath()
  ctx.ellipse(0, -10, 7, 2.2, 0, 0, Math.PI * 2)
  ctx.fillStyle = '#ea580c'
  ctx.fill()
  ctx.stroke()
  // Traditional decorative stripe on clay pot
  ctx.strokeStyle = '#fed7aa'
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.moveTo(-8.5, 1)
  ctx.quadraticCurveTo(0, 3.5, 8.5, 1)
  ctx.stroke()
  ctx.restore()
}

function loadTemplateImg() {
  const candidates = ['/bill-template.webp', '/bill%20template.png', '/bill-template.webp.png', '/bill-template.jpg']
  return new Promise(resolve => {
    let i = 0
    const tryNext = () => {
      if (i >= candidates.length) return resolve(null)
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => { i += 1; tryNext() }
      img.src = candidates[i]
    }
    tryNext()
  })
}

const formatGenDate = (iso) => { const d = iso ? new Date(iso) : new Date(); return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`; };

const getTodayDDMMYYYY = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`; };

const calcNetBillDue = (b) => {
  if (!b) return 0
  const net = Number(b.MilkTotal || 0) + Number(b.VeenaPusaTotal || 0) +
    Number(b.PreviousOpeningBalance || 0) + Number(b.PreviousMilkBalance || 0) + Number(b.PreviousVeenaPusaBalance || 0)
  return Math.max(0, net)
}

export default function MonthlyBilling() {
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [rows, setRows] = useState([])
  const [monthEnd, setMonthEnd] = useState('')
  const [loading, setLoading] = useState(false)
  const [working, setWorking] = useState(false)
  const [msg, setMsg] = useState('')
  const [msgError, setMsgError] = useState(false)
  const [preview, setPreview] = useState(null)
  const [customNotes, setCustomNotes] = useState('')

  const teMonthLabel = `${TE_MONTHS[month - 1]} ${year}`
  const yearList = [2025, 2026, 2027]

  function showNotice(text, isErr = false) {
    setMsg(text)
    setMsgError(isErr)
  }
  async function loadSummary() {
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/billing/monthly-summary/${year}/${month}`)
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.detail || 'Failed to load monthly bills')
      }
      const data = await res.json()
      setRows(Array.isArray(data.Rows) ? data.Rows : [])
      setMonthEnd(data.MonthEnd || '')
    } catch (e) {
      showNotice('Load failed: ' + e.message, true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setMsg('')
    loadSummary()
  }, [month, year])

  async function generateBill(custId = null) {
    setWorking(true)
    setMsg('')
    try {
      const url = custId
        ? `${API_URL}/billing/generate/${custId}/${year}/${month}`
        : `${API_URL}/billing/generate-all/${year}/${month}`
      const res = await fetch(url, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'Generate failed')
      await loadSummary()
      showNotice(custId ? 'Bill updated up-to-date!' : `${teMonthLabel} కోసం ${data.created ?? 0} కొత్తవి, ${data.updated ?? 0} బిల్లులు అప్‌డేట్ అయ్యాయి!`)
    } catch (e) {
      showNotice(e.message, true)
    } finally {
      setWorking(false)
    }
  }

  async function finalizeBill(billId = null) {
    if (!billId && !window.confirm(`${teMonthLabel} — Generated బిల్లులన్నింటినీ Finalize చేయాలా?`)) return
    setWorking(true)
    setMsg('')
    try {
      const url = billId
        ? `${API_URL}/billing/finalize/${billId}`
        : `${API_URL}/billing/finalize-all/${year}/${month}`
      const res = await fetch(url, { method: 'PUT' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'Finalize failed')
      await loadSummary()
      showNotice(billId ? 'Bill finalized!' : `${teMonthLabel} కోసం ${data.finalized ?? 0} బిల్లులు Finalize అయ్యాయి!`)
    } catch (e) {
      showNotice(e.message, true)
    } finally {
      setWorking(false)
    }
  }
  async function buildBillCanvas(cust, bill, noteText = '') {
    const cRes = await fetch(`${API_URL}/customers/${cust.CustomerID}/delivery-calendar/${year}/${month}`).catch(() => ({ ok: false }))
    const cal = cRes.ok ? await cRes.json() : { Days: [] }
    const daysList = Array.isArray(cal.Days) ? cal.Days : []

    const canvas = document.createElement('canvas')
    canvas.width = 1000
    canvas.height = 1350
    const ctx = canvas.getContext('2d')

    ctx.fillStyle = '#fbf5e6'
    ctx.fillRect(0, 0, 1000, 1350)
    const tpl = await loadTemplateImg()
    if (tpl) ctx.drawImage(tpl, 0, 0, 1000, 1350)

    drawRoundedRect(ctx, 80, 305, 840, 60, 30, '#1b4d24')
    ctx.fillStyle = '#fff'
    ctx.font = '700 27px "Noto Sans Telugu", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`📅 ${teMonthLabel} — నెలవారీ పాల సరఫరా నివేదిక`, 500, 344)

    const totalDays = new Date(year, month, 0).getDate()

      const pillsY = 379
    const genDateStr = formatGenDate(bill?.GeneratedAt)
    drawRoundedRect(ctx, 36, pillsY, 390, 46, 12, 'rgba(255,253,247,0.92)', '#9ca3af')
    ctx.fillStyle = '#1f2937'
    ctx.font = '700 18px "Noto Sans Telugu", sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(`\u0c15\u0c38\u0c4d\u0c1f\u0c2e\u0c30\u0c4d : ${cust.CustomerName} \u0c17\u0c3e\u0c30\u0c41`, 50, pillsY + 29)

    drawRoundedRect(ctx, 438, pillsY, 232, 46, 12, 'rgba(255,253,247,0.92)', '#9ca3af')
    ctx.fillStyle = '#1f2937'
    ctx.font = '700 18px "Noto Sans Telugu", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`\u0c28\u0c46\u0c32 : ${teMonthLabel}`, 554, pillsY + 29)

    drawRoundedRect(ctx, 682, pillsY, 282, 46, 12, 'rgba(255,253,247,0.92)', '#9ca3af')
    ctx.fillStyle = '#1f2937'
    ctx.font = '700 18px "Noto Sans Telugu", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(`\u0c30\u0c3f\u0c2a\u0c4b\u0c30\u0c4d\u0c1f\u0c4d \u0c24\u0c47\u0c26\u0c40 : ${genDateStr}`, 823, pillsY + 29)

    const gridTop = 437
    const colW = 928 / 7
    const firstDay = new Date(year, month - 1, 1).getDay()
    const numRows = Math.ceil((firstDay + totalDays) / 7)
    const rowH = numRows === 6 ? 70 : 82

    drawRoundedRect(ctx, 36, gridTop, 928, 44 + numRows * rowH, 10, 'rgba(255,253,247,0.86)', '#9ca3af')
    TE_DAYS.forEach((d, i) => {
      ctx.fillStyle = i === 0 ? '#b91c1c' : '#144522'
      ctx.fillRect(36 + i * colW, gridTop, colW, 44)
      ctx.fillStyle = '#fff'
      ctx.font = '700 19px "Noto Sans Telugu", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(d, 36 + i * colW + colW / 2, gridTop + 29)
    })

    // Draw crisp full-cell vertical & horizontal grid lines like sample template
    ctx.strokeStyle = '#9ca3af'
    ctx.lineWidth = 1.4
    for (let c = 1; c < 7; c++) {
      const lx = 36 + c * colW
      ctx.beginPath()
      ctx.moveTo(lx, gridTop)
      ctx.lineTo(lx, gridTop + 44 + numRows * rowH)
      ctx.stroke()
    }
    for (let r = 0; r < numRows; r++) {
      const ly = gridTop + 44 + r * rowH
      ctx.beginPath()
      ctx.moveTo(36, ly)
      ctx.lineTo(964, ly)
      ctx.stroke()
    }

    let calTotalQty = 0
    for (let day = 1; day <= totalDays; day++) {
      const slot = firstDay + day - 1
      const col = slot % 7
      const row = Math.floor(slot / 7)
      const cx = 36 + col * colW
      const cy = gridTop + 44 + row * rowH
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      const dayObj = daysList.find(d => d.Date === dateStr)
      const qty =
        (dayObj?.Morning?.DeliveryStatus === 'Delivered' ? Number(dayObj.Morning.MilkQuantity || 0) : 0) +
        (dayObj?.Evening?.DeliveryStatus === 'Delivered' ? Number(dayObj.Evening.MilkQuantity || 0) : 0)
      calTotalQty += qty

      ctx.textAlign = 'center'
      ctx.fillStyle = col === 0 ? '#b91c1c' : '#111827'
      ctx.font = '800 22px sans-serif'
      ctx.fillText(String(day), cx + colW / 2, cy + 29)

      if (qty > 0) {
        drawRoundedRect(ctx, cx + 14, cy + rowH - 35, colW - 28, 26, 13, '#dcfce7')
        ctx.fillStyle = '#14532d'
        ctx.font = '800 16px "Noto Sans Telugu", sans-serif'
        ctx.fillText(`${Number(qty.toFixed(2))} లీ`, cx + colW / 2, cy + rowH - 16)
      } else if (dayObj?.Color === 'Red') {
        drawRoundedRect(ctx, cx + 14, cy + rowH - 35, colW - 28, 26, 13, '#fee2e2')
        ctx.fillStyle = '#b91c1c'
        ctx.font = '800 16px "Noto Sans Telugu", sans-serif'
        ctx.fillText('లేవు', cx + colW / 2, cy + rowH - 16)
      }
    }
    const milkRate = Number(cust.MilkRate || 100)
    const milkQty = Number(calTotalQty > 0 ? calTotalQty : milkRate > 0 ? Number(bill.MilkTotal || 0) / milkRate : 0)
    const totalDue = calcNetBillDue(bill)
    const cardsY = gridTop + 44 + numRows * rowH + 16
    const cardW = (928 - 32) / 3

    const cards = [
      ['🥛 మొత్తం పాలు', `${Number(milkQty.toFixed(2))} లీటర్లు`, '#144522'],
      ['లీటరు ధర', `₹ ${milkRate.toFixed(2)}`, '#144522'],
      ['చెల్లించవలసిన మొత్తం', `₹ ${totalDue.toFixed(2)}`, '#b45309']
    ]

    cards.forEach(([lbl, val, col], idx) => {
      const x = 36 + idx * (cardW + 16)
      drawRoundedRect(ctx, x, cardsY, cardW, 88, 14, 'rgba(255,253,247,0.92)', '#6b7280')
      ctx.fillStyle = '#1f2937'
      ctx.font = '700 17px "Noto Sans Telugu", sans-serif'
      ctx.fillText(lbl, x + cardW / 2, cardsY + 30)
      ctx.fillStyle = col
      ctx.font = '800 24px "Noto Sans Telugu", sans-serif'
      ctx.fillText(val, x + cardW / 2, cardsY + 67)
    })

    const netPrev = Number(bill.PreviousOpeningBalance || 0) + Number(bill.PreviousMilkBalance || 0) + Number(bill.PreviousVeenaPusaBalance || 0)
    const prevTotal = netPrev > 0 ? netPrev : 0
    const advTotal = netPrev < 0 ? Math.abs(netPrev) : 0
    const extras = []
    if (Number(bill.VeenaPusaTotal || 0) > 0) extras.push(`\u0c35\u0c46\u0c28\u0c4d\u0c28\u0c2a\u0c42\u0c38: \u20b9 ${Number(bill.VeenaPusaTotal).toFixed(2)}`)
    if (prevTotal > 0) extras.push(`\u0c2a\u0c3e\u0c24 \u0c2c\u0c15\u0c3e\u0c2f\u0c3f: \u20b9 ${prevTotal.toFixed(2)}`)
    if (advTotal > 0) extras.push(`\u0c2e\u0c41\u0c02\u0c26\u0c38\u0c4d\u0c24\u0c41 \u0c1a\u0c46\u0c32\u0c4d\u0c32\u0c3f\u0c02\u0c2a\u0c41: \u20b9 ${advTotal.toFixed(2)}`)
    if (noteText.trim()) extras.push(noteText.trim())

    const notesY = cardsY + 102
    drawRoundedRect(ctx, 36, notesY, 928, 54, 12, 'rgba(255,253,247,0.92)', '#6b7280')
    ctx.fillStyle = '#1f2937'
    ctx.font = '700 17px "Noto Sans Telugu", sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(`గమనిక : ${extras.length ? extras.join(' | ') : 'ధన్యవాదాలు! సకాలంలో చెల్లించగలరు.'}`, 54, notesY + 34)

    return { canvas, dataUrl: canvas.toDataURL('image/png'), milkQty, milkRate, prevTotal, totalDue }
  }

  async function openPreview(cust, bill) {
    setWorking(true)
    try {
      setCustomNotes('')
      const built = await buildBillCanvas(cust, bill, '')
      setPreview({ cust, bill, ...built })
    } catch (e) {
      showNotice('Preview failed: ' + e.message, true)
    } finally {
      setWorking(false)
    }
  }

  async function downloadAndShare(cust, bill, openWa = true, existing = null) {
    try {
      const p = existing || (await buildBillCanvas(cust, bill, customNotes))
      const link = document.createElement('a')
      link.download = `${cust.CustomerName}_${teMonthLabel}.png`
      link.href = p.dataUrl
      link.click()
      try {
        const blob = await new Promise(r => p.canvas.toBlob(r, 'image/png'))
        if (blob && navigator.clipboard?.write) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        }
      } catch {}
      if (!openWa) return showNotice('Bill PNG downloaded & copied!')

      const clean = String(cust.MobileNumber || '').replace(/\D/g, '')
      if (clean.length < 10) return showNotice('Invalid customer mobile number.', true)
      const vpLine = Number(bill.VeenaPusaTotal || 0) > 0 ? `\n🧈 వెన్నపూస విలువ: ₹${Number(bill.VeenaPusaTotal).toFixed(2)}` : ''
      const prevM = month === 1 ? 12 : month - 1
      const prevY = month === 1 ? year - 1 : year
      const prevMonthLabel = `${['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'][prevM - 1]} ${prevY}`
      const prevDueLine = p.prevTotal > 0.01 ? `${prevMonthLabel} \u{1F5D3}\u{FE0F} పాత బకాయి: ₹${p.prevTotal.toFixed(2)}\n` : ''
      const text = `\u0C28\u0C2E\u0C38\u0C4D\u0C24\u0C47 *${cust.CustomerName}* \u0C17\u0C3E\u0C30\u0C41 \u{1F64F}\n\u0C2E\u0C40\u0C15\u0C41 \u0C2E\u0C30\u0C3F\u0C2F\u0C41 \u0C2E\u0C40 \u0C15\u0C41\u0C1F\u0C41\u0C02\u0C2C \u0C38\u0C2D\u0C4D\u0C2F\u0C41\u0C32\u0C15\u0C41 \u0C28\u0C42\u0C24\u0C28 \u0C38\u0C02\u0C35\u0C24\u0C4D\u0C38\u0C30 \u0C36\u0C41\u0C2D\u0C3E\u0C15\u0C3E\u0C02\u0C15\u0C4D\u0C37\u0C32\u0C41 2027 \u{1F389}\u2728\n\n${teMonthLabel} \u{1F4C5} \u0C2E\u0C40 \u0C2A\u0C3E\u0C32 \u0C2C\u0C3F\u0C32\u0C4D\u0C32\u0C41 \u{1F4C4} \u0C35\u0C3F\u0C35\u0C30\u0C3E\u0C32\u0C28\u0C41 \u0C2A\u0C02\u0C2A\u0C3F\u0C38\u0C4D\u0C24\u0C41\u0C28\u0C4D\u0C28\u0C3E\u0C2E\u0C41:\n\u{1F95B} \u0C2E\u0C4A\u0C24\u0C4D\u0C24\u0C02 \u0C2A\u0C3E\u0C32\u0C41: ${Number(p.milkQty.toFixed(2))} \u0C32\u0C40\u0C1F\u0C30\u0C4D\u0C32\u0C41\n\u{1F4B0} \u0C08 \u0C28\u0C46\u0C32 \u0C2C\u0C3F\u0C32\u0C4D\u0C32\u0C41: \u20B9${Number(bill.MilkTotal || 0).toFixed(2)}${vpLine}\n${prevDueLine}\u2705 \u0C1A\u0C46\u0C32\u0C4D\u0C32\u0C3F\u0C02\u0C1A\u0C35\u0C32\u0C38\u0C3F\u0C28 \u0C2E\u0C4A\u0C24\u0C4D\u0C24\u0C02: \u20B9${p.totalDue.toFixed(2)}\n\n\u0C26\u0C2F\u0C1A\u0C47\u0C38\u0C3F \u0C38\u0C15\u0C3E\u0C32\u0C02\u0C32\u0C4B \u0C1A\u0C46\u0C32\u0C4D\u0C32\u0C3F\u0C02\u0C1A\u0C17\u0C32\u0C30\u0C41. \u0C27\u0C28\u0C4D\u0C2F\u0C35\u0C3E\u0C26\u0C3E\u0C32\u0C41! \u{1F64F}`
      openWhatsAppMessage(clean, text)
    } catch (e) {
      showNotice('Share error: ' + e.message, true)
    }
  }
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
              Report Date: <strong className="text-white">{formatGenDate(rows.find(r => r.Bill?.GeneratedAt)?.Bill?.GeneratedAt)}</strong> &bull; Preview Telugu bill card or share on WhatsApp
            </div>
            <h2 style={{ color: '#ffffff', margin: '2px 0 0' }} className="text-lg sm:text-xl font-bold tracking-tight">
              Customer-wise Monthly Bills &mdash; {teMonthLabel}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={month}
              onChange={e => setMonth(Number(e.target.value))}
              className="bg-slate-900/75 border border-white/15 text-white text-xs font-bold rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
            >
              {TE_MONTHS.map((m, i) => (
                <option key={i + 1} value={i + 1}>{m}</option>
              ))}
            </select>

            <select
              value={year}
              onChange={e => setYear(Number(e.target.value))}
              className="bg-slate-900/75 border border-white/15 text-white text-xs font-bold rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
            >
              {yearList.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => generateBill(null)}
              disabled={working || loading}
              className="px-3.5 py-2 rounded-lg bg-[#f2c811] hover:bg-amber-300 text-slate-950 font-extrabold text-xs shadow-sm cursor-pointer transition"
            >
              {'\u{1F504}'} Update / Generate All Bills
            </button>

            <button
              type="button"
              onClick={() => finalizeBill(null)}
              disabled={working || loading}
              className="px-3.5 py-2 rounded-lg bg-slate-900/85 hover:bg-slate-800 border border-white/20 text-white font-extrabold text-xs shadow-sm cursor-pointer transition"
            >
              {'\u{1F512}'} Finalize All Bills
            </button>
          </div>
        </div>

        {msg && (
          <div
            className={`px-4 py-3 rounded-xl text-xs font-extrabold border ${
              msgError
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {msg}
          </div>
        )}

        {/* 2. EXECUTIVE BILLS TABLE */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-900 text-white border-b-2 border-[#f2c811]">
                <th className="px-4 py-3 font-extrabold">Customer</th>
                <th className="px-4 py-3 font-extrabold">Milk Amt</th>
                <th className="px-4 py-3 font-extrabold">Veena Pusa</th>
                <th className="px-4 py-3 font-extrabold">Total Due</th>
                <th className="px-4 py-3 font-extrabold">Status</th>
                <th className="px-4 py-3 font-extrabold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan="6" className="p-6 text-center text-slate-500 font-semibold">
                    Loading bills...
                  </td>
                </tr>
              )}
              {!loading &&
                rows.map(c => {
                  const b = c.Bill
                  const isFinal = b?.BillStatus === 'Finalized'
                  const vpVal = Number(b?.VeenaPusaTotal ?? 0)
                  return (
                    <tr key={c.CustomerID} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3">
                        <strong className="text-slate-900">{c.CustomerName}</strong>
                        <div className="text-[11px] font-mono text-slate-500">{c.CustomerCode}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">
                        {'\u20B9'}{Number(b?.MilkTotal ?? 0).toFixed(2)}
                      </td>
                      <td className={`px-4 py-3 font-semibold ${vpVal > 0 ? 'text-orange-700 font-extrabold' : 'text-slate-600'}`}>
                        {'\u20B9'}{vpVal.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 font-extrabold text-[#0b4a8c]">
                        {'\u20B9'}{calcNetBillDue(b).toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                            isFinal
                              ? 'bg-emerald-100 text-emerald-700'
                              : b
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {b ? b.BillStatus : 'Not Generated'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1.5 flex-wrap">
                          {!b && (
                            <button
                              type="button"
                              onClick={() => generateBill(c.CustomerID)}
                              disabled={working}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0b4a8c] hover:bg-slate-900 text-white text-xs font-extrabold cursor-pointer transition"
                            >
                              Generate
                            </button>
                          )}
                          {b && !isFinal && (
                            <button
                              type="button"
                              onClick={() => finalizeBill(b.BillID)}
                              disabled={working}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0b4a8c] hover:bg-slate-900 text-white text-xs font-extrabold cursor-pointer transition"
                            >
                              Finalize
                            </button>
                          )}
                          {b && (
                            <>
                              <button
                                type="button"
                                onClick={() => openPreview(c, b)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer transition"
                              >
                                {'\u{1F5BC}\uFE0F'} Telugu Bill Preview
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadAndShare(c, b)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer transition"
                              >
                                {'\u{1F4AC}'} WhatsApp
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. TELUGU BILL PREVIEW MODAL (Above bottom nav bar with full visible action buttons) */}
      {preview && (
        <div
          style={{ zIndex: 9999 }}
          className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          onClick={() => setPreview(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
            onClick={e => e.stopPropagation()}
          >
            <div
              className="px-4 py-3 text-white flex items-center justify-between border-b-4 shrink-0"
              style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)',
                borderBottomColor: '#f2c811'
              }}
            >
              <h2 style={{ color: '#fff', margin: 0 }} className="text-sm sm:text-base font-extrabold">
                {preview.cust.CustomerName} &mdash; {teMonthLabel} {'\u0C2C\u0C3F\u0C32\u0C4D\u0C32\u0C41 \u0C2A\u0C4D\u0C30\u0C3F\u0C35\u0C4D\u0C2F\u0C42'}
              </h2>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="px-2.5 py-1 rounded-lg bg-slate-900/75 text-[#f2c811] text-xs font-extrabold cursor-pointer"
              >
                {'\u2715'}
              </button>
            </div>

            <div className="p-3.5 overflow-y-auto space-y-3 flex-1">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customNotes}
                  onChange={e => setCustomNotes(e.target.value)}
                  placeholder={'\u0C17\u0C2E\u0C28\u0C3F\u0C15 (Notes) \u0C24\u0C46\u0C32\u0C41\u0C17\u0C41\u0C32\u0C4B \u0C32\u0C47\u0C26\u0C3E \u0C07\u0C02\u0C17\u0C4D\u0C32\u0C40\u0C37\u0C4D\u200C\u0C32\u0C4B \u0C30\u0C3E\u0C2F\u0C02\u0C21\u0C3F...'}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b4a8c]"
                />
                <button
                  type="button"
                  onClick={async () =>
                    setPreview({ ...preview, ...(await buildBillCanvas(preview.cust, preview.bill, customNotes)) })
                  }
                  className="px-3.5 py-2 rounded-lg bg-[#0b4a8c] hover:bg-slate-900 text-white font-extrabold text-xs cursor-pointer transition shrink-0"
                >
                  Update Note
                </button>
              </div>

              <img
                src={preview.dataUrl}
                alt="Telugu Bill"
                className="w-full rounded-xl border border-slate-300 block"
              />
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => downloadAndShare(preview.cust, preview.bill, false, preview)}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs cursor-pointer transition shadow-xs"
              >
                {'\u{1F4E5}'} Download PNG &amp; Copy
              </button>
              <button
                type="button"
                onClick={() => downloadAndShare(preview.cust, preview.bill, true, preview)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs cursor-pointer transition shadow-xs"
              >
                {'\u{1F4AC}'} Copy Image &amp; Send WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}