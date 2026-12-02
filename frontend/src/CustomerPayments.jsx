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
  const [form, setForm] = useState({ date: todayStr, mode: 'Cash', amountPaid: '', addOldDue: '', addVpBill: '', notes: '' })
  const [msg, setMsg] = useState('')
  const [errMsg, setErrMsg] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch(`${API_URL}/customers-summary`).then(r => r.ok ? r.json() : []).then(d => setCustomers(d.filter(c => c.IsActive))).catch(() => {})
  }, [])

  async function pickCust(id) {
    setCustId(String(id)); setMsg(''); setErrMsg('')
    if (!id) return setBal({ opening: 0, milk: 0, butter: 0, total: 0 })
    try {
      const r = await fetch(`${API_URL}/customers/${id}/ledger`)
      if (r.ok) setBal(parseLedgerBalances(await r.json()))
    } catch {}
  }

  useEffect(() => { if (customer?.CustomerID) pickCust(customer.CustomerID) }, [customer?.CustomerID])

  const selectedCust = customer || customers.find(c => String(c.CustomerID) === String(custId))
  const paid = Number(form.amountPaid || 0)
  const oldDueAdd = Number(form.addOldDue || 0)
  const vpAdd = Number(form.addVpBill || 0)

  async function handleSave(e) {
    e.preventDefault()
    setMsg(''); setErrMsg('')
    if (!custId) return setErrMsg('Please select a customer first.')
    if (paid <= 0 && oldDueAdd <= 0 && vpAdd <= 0) return setErrMsg('Enter Amount Paid or Add Due amount.')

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
          body: JSON.stringify({
            CustomerID: Number(custId), PaymentDate: form.date, PaymentMode: form.mode,
            OpeningBalanceAmount: opPay, MilkAmount: milkPay, VeenaPusaAmount: vpPay,
            TotalAmount: paid, Notes: form.notes
          })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Payment save failed') }
        logs.push(`Paid ₹${paid.toFixed(2)}`)
      }
      if (oldDueAdd > 0) {
        const res = await fetch(`${API_URL}/addons/old-due`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), EntryDate: form.date, AccountType: 'OpeningBalance', Amount: oldDueAdd, Notes: form.notes })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Old due save failed') }
        logs.push(`Added Old Due ₹${oldDueAdd.toFixed(2)}`)
      }
      if (vpAdd > 0) {
        const res = await fetch(`${API_URL}/addons/veenapusa`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), EntryDate: form.date, QuantityKg: 0, Amount: vpAdd, Notes: form.notes })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Veena Pusa save failed') }
        logs.push(`Added Veena Pusa ₹${vpAdd.toFixed(2)}`)
      }
      setMsg(`Saved for ${selectedCust?.CustomerName || 'Customer'}: ${logs.join(' | ')}`)
      setForm(f => ({ ...f, amountPaid: '', addOldDue: '', addVpBill: '', notes: '' }))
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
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
          <div>
            <label style={{ fontWeight: 700 }}>Payment Mode</label>
            <select value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })} style={inp}>
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </select>
          </div>
        </div>

        {custId && (
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', padding: '10px 14px', background: '#fef3c7', borderRadius: '8px', fontSize: '13.5px' }}>
            <span><strong>Old Due:</strong> &#8377;{bal.opening}</span>
            <span><strong>Milk Due:</strong> &#8377;{bal.milk}</span>
            <span><strong>Veena Pusa:</strong> &#8377;{bal.butter}</span>
            <strong style={{ color: '#b45309' }}>Total Bill Due: &#8377;{bal.total}</strong>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px' }}>
          <div><label style={{ fontWeight: 700, color: '#15803d' }}>Amount Paid (&#8377;)</label><input type="number" min="0" step="1" onWheel={e => e.currentTarget.blur()} placeholder="Enter received amount" value={form.amountPaid} onChange={e => setForm({ ...form, amountPaid: e.target.value })} style={{ ...inp, borderColor: '#86efac', fontWeight: 700 }} /></div>
          <div><label style={{ fontWeight: 600, color: '#dc2626' }}>+ Add Old Due (&#8377;)</label><input type="number" min="0" step="1" onWheel={e => e.currentTarget.blur()} placeholder="Optional" value={form.addOldDue} onChange={e => setForm({ ...form, addOldDue: e.target.value })} style={{ ...inp, borderColor: '#fca5a5' }} /></div>
          <div><label style={{ fontWeight: 600, color: '#d97706' }}>+ Add Veena Pusa (&#8377;)</label><input type="number" min="0" step="1" onWheel={e => e.currentTarget.blur()} placeholder="Optional" value={form.addVpBill} onChange={e => setForm({ ...form, addVpBill: e.target.value })} style={{ ...inp, borderColor: '#fcd34d' }} /></div>
        </div>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="text" placeholder="Optional notes..." value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} style={{ ...inp, flex: 1, minWidth: '180px' }} />
          <button type="submit" disabled={saving} style={{ padding: '10px 24px', background: '#0f766e', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Saving...' : 'Save Payment'}
          </button>
        </div>
      </form>
    </div>
  )
}