import { useEffect, useState } from 'react'
import { API_URL } from './utils/dairyShared'

const EXACT_TELUGU_NAMES = {
  "ada bidda": "ఆడబిడ్డ",
  "syed": "సయ్యద్",
  "ration shop": "రేషన్ షాప్",
  "ramana": "రమణ",
  "chekkalolla thammudu pie na": "చెక్కలోళ్ళ తమ్ముడు పైన",
  "chekkalolla thammudu paina": "చెక్కలోళ్ళ తమ్ముడు పైన",
  "bharath": "భరత్",
  "tenali road": "తెనాలి రోడ్",
  "jareena": "జరీనా",
  "shankar basha pakkana": "శంకర్ బాషా పక్కన",
  "imran khan": "ఇమ్రాన్ ఖాన్",
  "sushma pakkana": "సుష్మా పక్కన",
  "kalavathi": "కళావతి",
  "mangalolla kodalu": "మంగలోళ్ళ కోడలు",
  "hanumantha rao": "హనుమంతరావు",
  "pedda kodalu kodalu": "పెద్ద కోడలు కోడలు",
  "ayesha": "ఆయేషా",
  "naga babu": "నాగబాబు",
  "ada bidda yedduru": "ఆడబిడ్డ ఎదురు",
  "ada bidda eduru": "ఆడబిడ్డ ఎదురు",
  "balaya chelli": "బాలయ్య చెల్లి",
  "balayya chelli": "బాలయ్య చెల్లి",
  "asha": "ఆశా",
  "sharukh": "షారుఖ్",
  "manjula": "మంజుల",
  "suresh": "సురేష్"
}

function transliteratePhoneticTelugu(word) {
  if (!word) return ""
  const w = word.toLowerCase()
  const cons = [
    ["ksh", "క్ష"], ["shr", "శ్ర"], ["chh", "ఛ"], ["thh", "థ"], ["dhh", "ఢ"],
    ["kh", "ఖ"], ["gh", "ఘ"], ["ch", "చ"], ["jh", "ఝ"], ["th", "త"], ["dh", "ధ"],
    ["ph", "ఫ"], ["bh", "భ"], ["sh", "శ"], ["zh", "ళ"], ["ng", "ంగ"], ["nj", "ంజ"],
    ["k", "క"], ["g", "గ"], ["c", "క"], ["j", "జ"], ["t", "ట"], ["d", "డ"],
    ["n", "న"], ["p", "ప"], ["f", "ఫ"], ["b", "బ"], ["m", "మ"], ["y", "య"],
    ["r", "ర"], ["l", "ల"], ["v", "వ"], ["w", "వ"], ["s", "స"], ["h", "హ"]
  ]
  const matras = [
    ["aa", "ా"], ["ee", "ీ"], ["ii", "ీ"], ["oo", "ూ"], ["uu", "ూ"],
    ["ai", "ై"], ["au", "ౌ"], ["ou", "ౌ"],
    ["a", ""], ["e", "ె"], ["i", "ి"], ["o", "ొ"], ["u", "ు"]
  ]
  const indep = [
    ["aa", "ఆ"], ["ee", "ఈ"], ["ii", "ఈ"], ["oo", "ఊ"], ["uu", "ఊ"],
    ["ai", "ఐ"], ["au", "ఔ"], ["ou", "ఔ"],
    ["a", "అ"], ["e", "ఎ"], ["i", "ఇ"], ["o", "ఒ"], ["u", "ఉ"]
  ]
  let out = ""
  let i = 0
  while (i < w.length) {
    if (i === 0) {
      let matchedIndep = false
      for (const [lat, tel] of indep) {
        if (w.startsWith(lat, i)) { out += tel; i += lat.length; matchedIndep = true; break }
      }
      if (matchedIndep) continue
    }
    let matchedCons = false
    for (const [lat, tel] of cons) {
      if (w.startsWith(lat, i)) {
        i += lat.length
        let matchedV = false
        for (const [vLat, vMat] of matras) {
          if (w.startsWith(vLat, i)) { out += tel + vMat; i += vLat.length; matchedV = true; break }
        }
        if (!matchedV) {
          out += (i >= w.length) ? tel : (tel + "్")
        }
        matchedCons = true
        break
      }
    }
    if (!matchedCons) { i += 1 }
  }
  return out
}

export function toTeluguScript(raw) {
  if (!raw) return ""
  const s = String(raw).trim()
  if (!s) return ""
  if (/[\u0C00-\u0C7F]/.test(s)) return s
  const low = s.toLowerCase().replace(/\s+/g, " ")
  if (EXACT_TELUGU_NAMES[low]) return EXACT_TELUGU_NAMES[low]

  const wordMap = {
    ada: "ఆడ", bidda: "బిడ్డ", ration: "రేషన్", shop: "షాప్",
    chekkalolla: "చెక్కలోళ్ళ", thammudu: "తమ్ముడు", pie: "పై", na: "న", paina: "పైన",
    tenali: "తెనాలి", road: "రోడ్", shankar: "శంకర్", basha: "బాషా", pakkana: "పక్కన",
    sushma: "సుష్మా", mangalolla: "మంగలోళ్ళ", kodalu: "కోడలు", pedda: "పెద్ద",
    chinna: "చిన్న", naga: "నాగ", babu: "బాబు", yedduru: "ఎదురు", eduru: "ఎదురు",
    balaya: "బాలయ్య", balayya: "బాలయ్య", chelli: "చెల్లి", akka: "అక్క", anna: "అన్న",
    garu: "గారు", rao: "రావు", reddy: "రెడ్డి", kumar: "కుమార్", devi: "దేవి",
    lakshmi: "లక్ష్మి", venkata: "వెంకట", sai: "సాయి", krishna: "కృష్ణ", raju: "రాజు",
    swamy: "స్వామి", srinivas: "శ్రీనివాస్", ramesh: "రమేష్", mahesh: "మహేష్",
    naresh: "నరేష్", ganesh: "గణేష్", prasad: "ప్రసాద్", murthy: "మూర్తి",
    begum: "బేగం", khan: "ఖాన్", shaik: "షేక్", syed: "సయ్యద్",
    ammi: "అమ్మి", amma: "అమ్మ", ayya: "అయ్య", thatha: "తాత", inti: "ఇంటి",
    venuka: "వెనుక", mundu: "ముందు", kindha: "కింద", meda: "మీద"
  }

  return s.split(/\s+/).map(w => {
    const lw = w.toLowerCase().replace(/[^a-z]/g, "")
    if (wordMap[lw]) return wordMap[lw]
    return transliteratePhoneticTelugu(lw) || w
  }).join(" ")
}

const getBestName = item => {
  const ref = toTeluguScript(item?.ReferenceName || '')
  const cust = toTeluguScript(item?.CustomerName || '')
  if (ref && cust && ref !== cust) return `${ref} (${cust})`
  return ref || cust || toTeluguScript(item?.DisplayName || '')
}

const getSpokenName = item => {
  return toTeluguScript(item?.ReferenceName || item?.DisplayName || item?.CustomerName || '')
}

export default function PartnerPortal() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [search, setSearch] = useState('')

  async function loadTodayReport() {
    setLoading(true); setError('')
    try {
      const todayStr = new Date().toLocaleDateString('en-CA')
      const res = await fetch(`${API_URL}/partner/dashboard?today_str=${todayStr}`)
      if (!res.ok) throw new Error('రిపోర్ట్ లోడ్ కాలేదు')
      setData(await res.json())
    } catch (e) { setError(e.message) } finally { setLoading(false) }
  }

  useEffect(() => {
    loadTodayReport()
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices()
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices()
    }
  }, [])

  function stopVoice() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    if (window._mmAudioPlayer) { window._mmAudioPlayer.pause(); window._mmAudioPlayer = null }
    window._mmAudioStop = true
    setIsSpeaking(false)
  }

  function speakBrowserTelugu(text, onDone) {
    if (!('speechSynthesis' in window)) { setIsSpeaking(false); return }
    const voices = window.speechSynthesis.getVoices()
    const teVoices = voices.filter(v => v.lang.toLowerCase().includes('te'))
    const femaleTe = teVoices.find(v => /shruti|google|female|woman|girl|lekha|kalpana/i.test(v.name)) || teVoices[0]
    const utter = new SpeechSynthesisUtterance(text)
    if (femaleTe) utter.voice = femaleTe
    utter.lang = 'te-IN'; utter.pitch = 1.15; utter.rate = 0.98
    utter.onstart = () => setIsSpeaking(true)
    utter.onend = () => { if (onDone) onDone(); else setIsSpeaking(false) }
    utter.onerror = () => setIsSpeaking(false)
    window.speechSynthesis.speak(utter)
  }

  function speakAsBujjayi(fullText) {
    stopVoice()
    window._mmAudioStop = false
    const chunks = fullText
      .split(/(?<=[.?!।])\s+/)
      .flatMap(s => (s.length > 140 ? s.match(/.{1,140}(\s|$)/g) || [s] : [s]))
      .map(s => s.trim())
      .filter(Boolean)
    if (!chunks.length) return
    let idx = 0
    setIsSpeaking(true)
    const playNext = async () => {
      if (window._mmAudioStop || idx >= chunks.length) {
        setIsSpeaking(false)
        return
      }
      const chunkText = chunks[idx++]
      try {
        const res = await fetch(`${API_URL}/tts/telugu?q=${encodeURIComponent(chunkText)}`)
        if (!res.ok) throw new Error('TTS API failed')
        const blob = await res.blob()
        const url = URL.createObjectURL(blob)
        const audio = new Audio(url)
        audio.playbackRate = 1.06
        window._mmAudioPlayer = audio
        audio.onended = () => { URL.revokeObjectURL(url); playNext() }
        audio.onerror = () => { URL.revokeObjectURL(url); speakBrowserTelugu(chunkText, playNext) }
        await audio.play()
      } catch (e) {
        speakBrowserTelugu(chunkText, playNext)
      }
    }
    playNext()
  }

  function playOneTapTodayBriefing() {
    if (!data) return
    const mLiters = Number(data.MorningMilkLiters || 0).toFixed(2)
    const mCount = Number(data.MorningDeliveredCount || 0)
    const mPend = Number(data.MorningPendingCount || 0)
    const eLiters = Number(data.EveningMilkLiters || 0).toFixed(2)
    const eCount = Number(data.EveningDeliveredCount || 0)
    const ePend = Number(data.EveningPendingCount || 0)
    const todayPays = data.TodayPayments || []
    const payAmt = Math.round(Number(data.TodayCollectedAmount || 0))
    const dueList = data.DueCustomers || []
    const dueAmt = Math.round(Number(data.TotalDueAmount || 0))

    const mornStatus = mCount === 0
      ? 'ఈరోజు ఉదయం పాల డెలివరీ ఇంకా నమోదు కాలేదు.'
      : `ఈరోజు ఉదయం ${mCount} మంది కస్టమర్లకు మొత్తం ${mLiters} లీటర్ల పాలు డెలివరీ పూర్తయ్యాయి.${mPend > 0 ? ` ఇంకా ${mPend} మందికి డెలివరీ పెండింగ్ ఉంది.` : ''}`

    const eveStatus = eCount === 0
      ? 'సాయంత్రం పాల డెలివరీ ఇంకా నమోదు కాలేదు.'
      : `సాయంత్రం ${eCount} మంది కస్టమర్లకు మొత్తం ${eLiters} లీటర్ల పాలు డెలివరీ పూర్తయ్యాయి.${ePend > 0 ? ` ఇంకా ${ePend} మందికి డెలివరీ పెండింగ్ ఉంది.` : ''}`

    const paySentence = todayPays.length === 0
      ? 'ఈరోజు ఇప్పటివరకు ఎలాంటి పేమెంట్లు రాలేదు.'
      : `ఈరోజు ${todayPays.length} మంది నుండి మొత్తం ${payAmt} రూపాయల పేమెంట్ వచ్చింది. వివరాలు: ${todayPays.map(p => `${getSpokenName(p)} ${Math.round(p.TotalPaid)} రూపాయలు ఇచ్చారు, దీనిని ${p.UpdatedBy === 'Admin' ? 'అడ్మిన్' : 'సుధీర్'} అప్‌డేట్ చేశారు`).join('. ')}.`

    const dueSentence = dueList.length === 0
      ? 'ప్రస్తుతం ఏ కస్టమర్‌కు పెండింగ్ బకాయి లేదు.'
      : `ఇంకా బకాయి ఇవ్వవలసిన కస్టమర్లు ${dueList.length} మంది ఉన్నారు, మొత్తం బకాయి ${dueAmt} రూపాయలు. వారి పేర్లు: ${dueList.map((c, i) => `${i + 1}. ${getSpokenName(c)} ${Math.round(c.TotalDue)} రూపాయలు`).join(', ')}.`

    speakAsBujjayi(`నమస్కారం! ఈరోజు డెలివరీ మరియు బకాయి రిపోర్ట్. ${mornStatus} ${eveStatus} ${paySentence} ${dueSentence}`)
  }

  const todayPays = data?.TodayPayments || []
  const dueList = (data?.DueCustomers || []).filter(c => {
    const q = search.toLowerCase().trim()
    return !q || [c.ReferenceName, c.CustomerName, c.DisplayName, getBestName(c), c.CustomerCode].some(v => (v || '').toLowerCase().includes(q))
  })

  const totalTodayLitres = (Number(data?.MorningMilkLiters || 0) + Number(data?.EveningMilkLiters || 0)).toFixed(2)
  const totalDeliveredCount = Number(data?.MorningDeliveredCount || 0) + Number(data?.EveningDeliveredCount || 0)
  const totalPendingCount = Number(data?.MorningPendingCount || 0) + Number(data?.EveningPendingCount || 0)

  return (
    <div style={{ display: 'grid', gap: '18px', maxWidth: '1120px', margin: '0 auto' }}>
      {/* Royal Forest-Green & Gold Partner Hero Card */}
      <div style={{ background: 'radial-gradient(circle at top right, #166534 0%, #0b3b1e 60%, #052010 100%)', color: '#fff', padding: '20px 22px', borderRadius: '22px', border: '1px solid rgba(245, 158, 11, 0.35)', boxShadow: '0 12px 28px rgba(11, 59, 30, 0.24)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
          <div onClick={playOneTapTodayBriefing} style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: 1, minWidth: '250px', cursor: 'pointer' }}>
            <img src="/BujjiAayi.webp" alt="BujjiAyyi" style={{ width: '74px', height: '74px', objectFit: 'contain', borderRadius: '50%', background: '#fff', padding: '5px', border: isSpeaking ? '4px solid #f59e0b' : '3px solid #fcd34d', boxShadow: '0 8px 20px rgba(0,0,0,0.3)' }} />
            <div>
              <span style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#fcd34d', border: '1px solid rgba(245, 158, 11, 0.4)', padding: '4px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 800 }}>
                📅 {data?.DateFormatted || ''} • 🔊 తెలుగు వాయిస్ రిపోర్ట్
              </span>
              <h2 style={{ margin: '8px 0 3px', fontSize: '21px', fontWeight: 900, color: '#fff' }}>బుజ్జి ఆయి — డెలివరీ పార్టనర్ వ్యూ</h2>
              <div style={{ fontSize: '13px', color: '#d1fae5', fontWeight: 600 }}>ఈరోజు మొత్తం పాలు: <strong style={{ color: '#fbbf24' }}>{totalTodayLitres} L</strong> • డెలివరీలు: <strong>{totalDeliveredCount}</strong></div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {isSpeaking ? (
              <button type="button" onClick={stopVoice} style={{ padding: '13px 18px', background: '#ef4444', color: '#fff', border: 'none', borderRadius: '13px', fontWeight: 900, fontSize: '15px', cursor: 'pointer', boxShadow: '0 6px 16px rgba(239, 68, 68, 0.35)' }}>⏹ ఆపండి</button>
            ) : (
              <button type="button" onClick={playOneTapTodayBriefing} disabled={!data} style={{ padding: '13px 20px', background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', color: '#0b3b1e', border: 'none', borderRadius: '13px', fontWeight: 900, fontSize: '15px', cursor: 'pointer', boxShadow: '0 6px 16px rgba(245, 158, 11, 0.35)' }}>🔊 తెలుగులో వినండి</button>
            )}
            <button type="button" onClick={() => loadTodayReport()} disabled={loading} style={{ padding: '13px 16px', background: 'rgba(255,255,255,0.14)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '13px', fontWeight: 800, fontSize: '14px', cursor: 'pointer' }}>{loading ? 'లోడ్...' : '↻ రిఫ్రెష్'}</button>
          </div>
        </div>
      </div>

      {error && <div style={{ padding: '14px 18px', background: '#fee2e2', color: '#b91c1c', borderRadius: '12px', fontWeight: 800 }}>⚠️ {error}</div>}

      {/* DairyKhata-Style Today Delivery Status Mobile Grid */}
      <div style={{ background: '#ffffff', borderRadius: '20px', border: '1px solid #e2e8f0', padding: '18px', boxShadow: '0 6px 20px rgba(11, 59, 30, 0.05)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 900, color: '#0b3b1e' }}>📊 Today Delivery Status (ఈరోజు స్థితి)</h3>
          <span style={{ fontSize: '12px', fontWeight: 800, padding: '4px 10px', borderRadius: '999px', background: totalPendingCount > 0 ? '#fef3c7' : '#dcfce7', color: totalPendingCount > 0 ? '#92400e' : '#15803d' }}>
            {totalPendingCount > 0 ? `⏳ ${totalPendingCount} పెండింగ్` : '✅ ఆల్ క్లియర్'}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
          <div style={{ background: '#f0fdf4', padding: '16px', borderRadius: '16px', border: '1px solid #bbf7d0', borderTop: '4px solid #16a34a' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#0b4a8c' }}>🌅 ఉదయం డెలివరీ</span>
              <span style={{ fontSize: '12px', fontWeight: 800, background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: '999px' }}>{data?.MorningDeliveredCount || 0} ఇళ్ళు</span>
            </div>
            <div style={{ fontSize: '24px', fontWeight: 900, color: '#0b3b1e', marginTop: '8px' }}>{Number(data?.MorningMilkLiters || 0).toFixed(2)} L</div>
            <div style={{ fontSize: '12.5px', color: '#166534', fontWeight: 700, marginTop: '4px' }}>
              {data?.MorningPendingCount > 0 ? `⏳ ఇంకా ${data.MorningPendingCount} పెండింగ్` : '✓ ఉదయం సెషన్ పూర్తి'}
            </div>
          </div>

          <div style={{ background: '#eff6ff', padding: '16px', borderRadius: '16px', border: '1px solid #bfdbfe', borderTop: '4px solid #2563eb' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#1e3a8a' }}>🌆 సాయంత్రం డెలివరీ</span>
              <span style={{ fontSize: '12px', fontWeight: 800, background: '#dbeafe', color: '#1d4ed8', padding: '2px 8px', borderRadius: '999px' }}>{data?.EveningDeliveredCount || 0} ఇళ్ళు</span>
            </div>
            <div style={{ fontSize: '24px', fontWeight: 900, color: '#1e3a8a', marginTop: '8px' }}>{Number(data?.EveningMilkLiters || 0).toFixed(2)} L</div>
            <div style={{ fontSize: '12.5px', color: '#1d4ed8', fontWeight: 700, marginTop: '4px' }}>
              {data?.EveningPendingCount > 0 ? `⏳ ఇంకా ${data.EveningPendingCount} పెండింగ్` : '✓ సాయంత్రం సెషన్ పూర్తి'}
            </div>
          </div>

          <div style={{ background: '#f0fdf4', padding: '16px', borderRadius: '16px', border: '1px solid #86efac', borderTop: '4px solid #0f766e' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#115e59' }}>💳 ఈరోజు వసూలు</span>
              <span style={{ fontSize: '12px', fontWeight: 800, background: '#ccfbf1', color: '#0f766e', padding: '2px 8px', borderRadius: '999px' }}>{todayPays.length} మంది</span>
            </div>
            <div style={{ fontSize: '24px', fontWeight: 900, color: '#0f766e', marginTop: '8px' }}>₹{Number(data?.TodayCollectedAmount || 0).toLocaleString('en-IN')}</div>
            <div style={{ fontSize: '12.5px', color: '#115e59', fontWeight: 700, marginTop: '4px' }}>ఈరోజు కట్టిన మొత్తం</div>
          </div>

          <div style={{ background: '#fffbeb', padding: '16px', borderRadius: '16px', border: '1px solid #fde68a', borderTop: '4px solid #f59e0b' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#92400e' }}>📌 మొత్తం బకాయి</span>
              <span style={{ fontSize: '12px', fontWeight: 800, background: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '999px' }}>{data?.DueCustomerCount || 0} మంది</span>
            </div>
            <div style={{ fontSize: '24px', fontWeight: 900, color: '#b45309', marginTop: '8px' }}>₹{Number(data?.TotalDueAmount || 0).toLocaleString('en-IN')}</div>
            <div style={{ fontSize: '12.5px', color: '#92400e', fontWeight: 700, marginTop: '4px' }}>బకాయి ఉన్నవారు మాత్రమే</div>
          </div>
        </div>
      </div>

      {/* Today Payments List */}
      <div style={{ background: '#fff', borderRadius: '18px', border: '1px solid #e2e8f0', padding: '18px', boxShadow: '0 4px 14px rgba(15, 23, 42, 0.04)' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '15px', fontWeight: 900, color: '#0b3b1e' }}>💳 ఈరోజు పేమెంట్లు & అప్‌డేట్ చేసినవారు ({todayPays.length})</h3>
        {todayPays.length === 0 ? <div style={{ padding: '18px', textAlign: 'center', color: '#64748b', fontSize: '14px', fontWeight: 600 }}>ఈరోజు ఇంకా పేమెంట్లు నమోదు కాలేదు.</div> : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {todayPays.map((p, idx) => {
              const isAdmin = p.UpdatedBy === 'Admin'
              return (
                <div key={p.PaymentID} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '14px 16px', borderRadius: '14px', background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>{idx + 1}. {getBestName(p)} <span style={{ fontSize: '13px', color: '#475569' }}>({p.CustomerCode})</span></div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: '5px' }}>
                      <span style={{ fontSize: '13px', color: '#166534', fontWeight: 700 }}>విధానం: {p.PaymentMode === 'Cash' ? 'నగదు' : p.PaymentMode}</span>
                      <span style={{ padding: '3px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 800, background: isAdmin ? '#dcfce7' : '#fef3c7', color: isAdmin ? '#15803d' : '#92400e' }}>{isAdmin ? '🛡️ అప్‌డేట్: అడ్మిన్' : '👤 అప్‌డేట్: సుధీర్'}</span>
                      {p.UpdatedAt && <span style={{ fontSize: '12px', color: '#475569', fontWeight: 600 }}>🕒 {p.UpdatedAt}</span>}
                    </div>
                  </div>
                  <div style={{ fontSize: '20px', fontWeight: 900, color: '#15803d' }}>₹{Number(p.TotalPaid || 0).toLocaleString('en-IN')}</div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Due Customers List */}
      <div style={{ background: '#fff', borderRadius: '18px', border: '1px solid #e2e8f0', padding: '18px', boxShadow: '0 4px 14px rgba(15, 23, 42, 0.04)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 900, color: '#0b3b1e' }}>📌 బకాయి రిపోర్ట్ — బకాయి ఉన్న కస్టమర్లు ({dueList.length})</h3>
          <input type="text" placeholder="🔍 తెలుగులో పేరు వెతకండి..." value={search} onChange={e => setSearch(e.target.value)} style={{ padding: '9px 14px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '14.5px', minWidth: '220px' }} />
        </div>
        {dueList.length === 0 ? <div style={{ padding: '18px', textAlign: 'center', color: '#64748b', fontSize: '14px', fontWeight: 600 }}>బకాయి ఉన్న కస్టమర్లు లేరు.</div> : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {dueList.map((c, idx) => (
              <div key={c.CustomerID} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '14px 16px', borderRadius: '14px', background: '#fffbeb', border: '1px solid #fde68a' }}>
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>{idx + 1}. {getBestName(c)} <span style={{ fontSize: '13px', color: '#64748b' }}>({c.CustomerCode})</span></div>
                  <div style={{ fontSize: '13.5px', color: '#475569', fontWeight: 600, marginTop: '4px' }}>పాత బకాయి: ₹{Math.round(c.OpeningDue || 0).toLocaleString('en-IN')} • పాలు: ₹{Math.round(c.MilkDue || 0).toLocaleString('en-IN')} • వెన్నపూస: ₹{Math.round(c.VeenaPusaDue || 0).toLocaleString('en-IN')}</div>
                </div>
                <div style={{ fontSize: '19px', fontWeight: 900, color: '#b91c1c' }}>₹{Number(c.TotalDue || 0).toLocaleString('en-IN')}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}