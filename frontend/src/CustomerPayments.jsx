import { API_URL } from './utils/dairyShared'
import { useEffect, useState } from 'react'

export function parseLedgerBalances(d) {
  if (d?.AccountBalances) {
    const ab = d.AccountBalances
    const opening = Number(ab.OpeningBalance ?? 0)
    const milk = Number(ab.Milk ?? 0)
    const butter = Number(ab.VeenaPusa ?? 0)
    return { opening, milk, butter, total: opening + milk + butter }
  }
  return { opening: 0, milk: 0, butter: 0, total: 0 }
}

export default function CustomerPayments({ customer = null, onPaymentSaved = null }) {
  const todayStr = new Date().toLocaleDateString('en-CA')
  const [customers, setCustomers] = useState([])
  const [custId, setCustId] = useState(customer?.CustomerID ? String(customer.CustomerID) : '')
  const [bal, setBal] = useState({ opening: 0, milk: 0, butter: 0, total: 0 })
  const [fullPaid, setFullPaid] = useState(0)
  const [showVp, setShowVp] = useState(false)
  const [form, setForm] = useState({ date: todayStr, amountPaid: '', addVpBill: '', notes: '' })
  const [msg, setMsg] = useState('')
  const [errMsg, setErrMsg] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    fetch(`${API_URL}/customers-summary`).then(r => r.ok ? r.json() : []).then(d => setCustomers(d.filter(c => c.IsActive))).catch(() => {})
  }, [])

  async function pickCust(id) {
    setCustId(String(id)); setMsg(''); setErrMsg('')
    if (!id) { setBal({ opening: 0, milk: 0, butter: 0, total: 0 }); setFullPaid(0); return }
    try {
      const r = await fetch(`${API_URL}/customers/${id}/ledger`)
      if (r.ok) {
        const data = await r.json()
        setBal(parseLedgerBalances(data))
        const entries = Array.isArray(data?.Entries) ? data.Entries : []
        const cred = entries.filter(e => String(e.EntryType || '').toUpperCase() === 'CREDIT').reduce((s, e) => s + Number(e.Amount || 0), 0)
        const rev = entries.filter(e => String(e.Description || '').includes('Payment Reversal')).reduce((s, e) => s + Number(e.Amount || 0), 0)
        setFullPaid(Math.max(0, cred - rev))
      }
    } catch {}
  }

  useEffect(() => { if (customer?.CustomerID) pickCust(customer.CustomerID) }, [customer?.CustomerID])

  const selectedCust = customer || customers.find(c => String(c.CustomerID) === String(custId))
  const paid = Number(form.amountPaid || 0)
  const vpAdd = Number(form.addVpBill || 0)
  const projectedBalance = Math.round((bal.total + vpAdd - paid) * 100) / 100

  async function handleSave(e) {
    e.preventDefault()
    setMsg(''); setErrMsg('')
    if (!custId) return setErrMsg('Please select a customer first.')
    if (paid === 0 && vpAdd <= 0) return setErrMsg('Enter Amount Paid (or negative to reverse) or Veena Pusa amount.')

    setSaving(true)
    const logs = []
    try {
      if (paid > 0) {
        const opPay = Math.min(paid, Math.max(0, bal.opening))
        const remAfterOp = Math.round((paid - opPay) * 100) / 100
        const vpPay = Math.min(remAfterOp, Math.max(0, bal.butter))
        const milkPay = Math.round((remAfterOp - vpPay) * 100) / 100
        const res = await fetch(`${API_URL}/payments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), PaymentDate: form.date, PaymentMode: 'Cash', OpeningBalanceAmount: opPay, MilkAmount: milkPay, VeenaPusaAmount: vpPay, TotalAmount: paid, Notes: form.notes })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Payment save failed') }
        logs.push(`Paid \u20B9${paid.toFixed(2)}`)
      } else if (paid < 0) {
        const revAmt = Math.abs(paid)
        const noteTxt = form.notes ? `Payment Reversal - ${form.notes}` : 'Payment Reversal'
        const res = await fetch(`${API_URL}/addons/old-due`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), EntryDate: form.date, AccountType: 'Milk', Amount: revAmt, Notes: noteTxt })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Reversal failed') }
        logs.push(`Reversed Payment -\u20B9${revAmt.toFixed(2)}`)
      }
      if (vpAdd > 0) {
        const res = await fetch(`${API_URL}/addons/veenapusa`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), EntryDate: form.date, QuantityKg: 0, Amount: vpAdd, Notes: form.notes })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Veena Pusa save failed') }
        logs.push(`Added Veena Pusa \u20B9${vpAdd.toFixed(2)}`)
      }
      setMsg(`Saved for ${selectedCust?.CustomerName || 'Customer'}: ${logs.join(' | ')}`)
      setForm(f => ({ ...f, amountPaid: '', addVpBill: '', notes: '' }))
      await pickCust(custId)
      if (onPaymentSaved) onPaymentSaved()
    } catch (err) { setErrMsg(err.message) } finally { setSaving(false) }
  }
  const inp = { width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff' }

  return (
    <div style={{ background: '#fff', padding: '22px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
      <h2 style={{ marginTop: 0, marginBottom: '14px' }}>Customer Payment</h2>
      {msg && <div style={{ padding: '10px 14px', background: '#dcfce7', color: '#15803d', borderRadius: '8px', marginBottom: '12px', fontWeight: 700 }}>{msg}</div>}
      {errMsg && <div style={{ padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: '8px', marginBottom: '12px', fontWeight: 700 }}>{errMsg}</div>}

      <form onSubmit={handleSave} style={{ display: 'grid', gap: '14px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
          {customer ? (
            <div><label style={{ fontWeight: 700 }}>Customer</label><div style={{ ...inp, background: '#f1f5f9', fontWeight: 700 }}>{customer.CustomerName} ({customer.CustomerCode})</div></div>
          ) : (
            <div>
              <label style={{ fontWeight: 700 }}>Select Customer *</label>
              <select value={custId} onChange={e => pickCust(e.target.value)} style={inp}>
                <option value="">-- Choose Customer --</option>
                {customers.map(c => <option key={c.CustomerID} value={c.CustomerID}>{c.CustomerName} {c.ReferenceName ? `(${c.ReferenceName})` : ''} - {c.CustomerCode}</option>)}
              </select>
            </div>
          )}
          <div><label style={{ fontWeight: 700 }}>Date</label><input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} style={inp} /></div>
        </div>

        {custId && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', padding: '12px 14px', background: bal.total > 0 ? '#fef3c7' : '#dcfce7', borderRadius: '8px', fontSize: '14px' }}>
            <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap' }}>
              <span style={{ color: '#92400e' }}><strong>Previous Month Due:</strong> &#8377;{Math.max(0, bal.opening).toFixed(2)}</span>
              <span style={{ color: '#15803d' }}><strong>Full Paid:</strong> &#8377;{fullPaid.toFixed(2)}</span>
              <strong style={{ color: bal.total > 0 ? '#b45309' : '#15803d' }}>
                {bal.total > 0 ? `Net Due: \u20B9${bal.total.toFixed(2)}` : bal.total < 0 ? `Advance: \u20B9${Math.abs(bal.total).toFixed(2)}` : 'Net Due: \u20B90.00'}
              </strong>
            </div>
            {bal.total > 0 && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setForm({ ...form, amountPaid: String(bal.total) })} style={{ padding: '5px 11px', borderRadius: '6px', border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>
                  &#x26A1; Pay Full (&#x20B9;{bal.total})
                </button>
                {[1000, 2000].filter(v => v < bal.total).map(v => (
                  <button key={v} type="button" onClick={() => setForm({ ...form, amountPaid: String(v) })} style={{ padding: '5px 10px', borderRadius: '6px', border: '1px solid #d97706', background: '#fff', color: '#92400e', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}>
                    &#x20B9;{v}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
            <label style={{ fontWeight: 700, color: '#15803d' }}>Amount Paid (&#x20B9;) <span style={{ fontWeight: 500, fontSize: '12px', color: '#64748b' }}>(Use -ve e.g. -500 to reverse wrong payment)</span></label>
            <button type="button" onClick={() => setShowVp(!showVp)} style={{ background: 'none', border: 'none', color: '#d97706', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer', textDecoration: 'underline' }}>
              {showVp ? 'Hide Veena Pusa' : '+ Add Veena Pusa'}
            </button>
          </div>
          <input type="number" step="1" onWheel={e => e.currentTarget.blur()} placeholder="Enter amount (or negative -500 to undo wrong entry)" value={form.amountPaid} onChange={e => setForm({ ...form, amountPaid: e.target.value })} style={{ ...inp, borderColor: paid < 0 ? '#f87171' : '#4ade80', fontWeight: 800, fontSize: '16px', color: paid < 0 ? '#b91c1c' : '#0f172a' }} />
          {custId && (paid !== 0 || vpAdd > 0) && (
            <div style={{ marginTop: '6px', fontSize: '13px', fontWeight: 700, color: projectedBalance > 0 ? '#c2410c' : '#15803d' }}>
              {projectedBalance > 0 ? `Remaining Due after entry: \u20B9${projectedBalance.toFixed(2)}` : projectedBalance < 0 ? `Advance Credit after entry: \u20B9${Math.abs(projectedBalance).toFixed(2)}` : 'Account will be 100% Settled (\u20B90.00)'}
            </div>
          )}
        </div>

        {showVp && (
          <div style={{ padding: '12px', background: '#fffbeb', borderRadius: '10px', border: '1px dashed #fcd34d' }}>
            <label style={{ fontWeight: 600, color: '#b45309' }}>+ Add Veena Pusa Bill (&#x20B9;)</label>
            <input type="number" min="0" step="1" onWheel={e => e.currentTarget.blur()} placeholder="Enter Veena Pusa amount" value={form.addVpBill} onChange={e => setForm({ ...form, addVpBill: e.target.value })} style={{ ...inp, borderColor: '#fcd34d', marginTop: '4px' }} />
          </div>
        )}

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="text" placeholder="Optional notes..." value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} style={{ ...inp, flex: 1, minWidth: '180px' }} />
          <button type="submit" disabled={saving} style={{ padding: '11px 26px', background: paid < 0 ? '#dc2626' : '#0f766e', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 800, cursor: 'pointer' }}>
            {saving ? 'Saving...' : paid < 0 ? 'Reverse Payment' : 'Save Payment'}
          </button>
        </div>
      </form>
    </div>
  )
}
