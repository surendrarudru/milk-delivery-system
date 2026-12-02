import { API_URL } from './utils/dairyShared'
import { paymentSchema, validateWithSchema } from './validation/schemas'
import { useEffect, useState } from 'react'

export function parseLedgerBalances(d) {
  if (d?.AccountBalances) {
    const ab = d.AccountBalances
    const opening = Number(ab.OpeningBalance ?? 0)
    const milk = Number(ab.Milk ?? 0)
    const butter = Number(ab.VeenaPusa ?? 0)
    return { opening, milk, butter, total: opening + milk + butter }
  }
  const rows = Array.isArray(d) ? d : (d?.Transactions || d?.Entries || d?.LedgerEntries || [])
  if (Array.isArray(rows) && rows.length > 0) {
    const latest = {}
    rows.forEach(r => {
      const acc = String(r.AccountType || r.Account || r.Category || 'Opening').toLowerCase()
      latest[acc] = Number(r.Balance ?? r.AccountBalance ?? r.RunningBalance ?? 0)
    })
    const opening = latest['openingbalance'] ?? latest['opening balance'] ?? latest['opening'] ?? 0
    const milk = latest['milk'] ?? latest['milk account'] ?? 0
    const butter = latest['veenapusa'] ?? latest['veena pusa'] ?? latest['veena pusa account'] ?? 0
    return { opening, milk, butter, total: opening + milk + butter }
  }
  return { opening: 0, milk: 0, butter: 0, total: 0 }
}

export default function CustomerPayments({ customer = null, onPaymentSaved = null }) {
  const todayStr = new Date().toLocaleDateString('en-CA')
  const [customers, setCustomers] = useState([])
  const [custId, setCustId] = useState(customer?.CustomerID ? String(customer.CustomerID) : '')
  const [entryMode, setEntryMode] = useState('PAYMENT')
  const [bal, setBal] = useState({ opening: 0, milk: 0, butter: 0, total: 0 })
  const [form, setForm] = useState({ date: todayStr, mode: 'Cash', opening: 0, milk: 0, butter: 0, notes: '' })
  const [dueForm, setDueForm] = useState({ account: 'OpeningBalance', amount: '' })
  const [vpForm, setVpForm] = useState({ qtyKg: 0.5, amount: 500 })
  const [msg, setMsg] = useState('')
  const [errMsg, setErrMsg] = useState('')
  const [saving, setSaving] = useState(false)
  async function loadAll() {
    try {
      const res = await fetch(`${API_URL}/customers-summary`)
      if (res.ok) setCustomers((await res.json()).filter(c => c.IsActive))
    } catch {}
  }

  async function pickCust(id) {
    setCustId(String(id)); setMsg(''); setErrMsg('')
    if (!id) return setBal({ opening: 0, milk: 0, butter: 0, total: 0 })
    const cObj = customer || customers.find(c => String(c.CustomerID) === String(id))
    const rate = Number(cObj?.VennaPusaRate || 1000)
    setVpForm(v => ({ ...v, amount: Math.round(Number(v.qtyKg || 0) * rate) }))
    try {
      const r = await fetch(`${API_URL}/customers/${id}/ledger`)
      if (r.ok) setBal(parseLedgerBalances(await r.json()))
    } catch {}
  }

  useEffect(() => { loadAll() }, [])
  useEffect(() => { if (customer?.CustomerID) pickCust(customer.CustomerID) }, [customer?.CustomerID])

  const allocated = Number(form.opening || 0) + Number(form.milk || 0) + Number(form.butter || 0)
  const selectedCust = customer || customers.find(c => String(c.CustomerID) === String(custId))
  const vpRate = Number(selectedCust?.VennaPusaRate || 1000)

  async function handleUnifiedSubmit(e) {
    e.preventDefault()
    setMsg(''); setErrMsg('')
    if (!custId) { setErrMsg('Please select a customer first.'); return }
    setSaving(true)
    try {
      if (entryMode === 'PAYMENT') {
        const check = validateWithSchema(paymentSchema, {
          CustomerID: Number(custId || 0), PaymentDate: form.date,
          OpeningBalanceAmount: Number(form.opening || 0), MilkAmount: Number(form.milk || 0), VeenaPusaAmount: Number(form.butter || 0)
        })
        if (!check.success) throw new Error(check.firstError)
        const res = await fetch(`${API_URL}/payments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), PaymentDate: form.date, PaymentMode: form.mode, OpeningBalanceAmount: Number(form.opening || 0), MilkAmount: Number(form.milk || 0), VeenaPusaAmount: Number(form.butter || 0), TotalAmount: allocated, Notes: form.notes })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(typeof err.detail === 'string' ? err.detail : 'Payment save failed') }
        setMsg(`Saved ₹${allocated.toFixed(2)} payment for ${selectedCust?.CustomerName || 'Customer'}.`)
        setForm(f => ({ ...f, opening: 0, milk: 0, butter: 0, notes: '' }))
      } else if (entryMode === 'OLD_DUE') {
        if (Number(dueForm.amount || 0) <= 0) throw new Error('Enter a due amount greater than ₹0.')
        const res = await fetch(`${API_URL}/addons/old-due`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), EntryDate: form.date, AccountType: dueForm.account, Amount: Number(dueForm.amount || 0), Notes: form.notes })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Due save failed') }
        setMsg(`Added ₹${dueForm.amount} due to ${selectedCust?.CustomerName || 'Customer'}.`)
        setDueForm(d => ({ ...d, amount: '' })); setForm(f => ({ ...f, notes: '' }))
      } else if (entryMode === 'VEENA_PUSA') {
        if (Number(vpForm.amount || 0) <= 0) throw new Error('Enter a Veena Pusa amount greater than ₹0.')
        const res = await fetch(`${API_URL}/addons/veenapusa`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), EntryDate: form.date, QuantityKg: Number(vpForm.qtyKg || 0), Amount: Number(vpForm.amount || 0), Notes: form.notes })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Veena Pusa save failed') }
        setMsg(`Added ₹${vpForm.amount} Veena Pusa bill to ${selectedCust?.CustomerName || 'Customer'}.`)
        setForm(f => ({ ...f, notes: '' }))
      }
      await pickCust(custId)
      if (onPaymentSaved) onPaymentSaved()
    } catch (err) { setErrMsg(err.message) } finally { setSaving(false) }
  }
  const inp = { width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff' }

  return (
    <div style={{ background: '#fff', padding: '22px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <h2 style={{ margin: 0 }}>Customer Payments &amp; Account Entry</h2>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', background: '#f1f5f9', padding: '4px', borderRadius: '10px' }}>
          <button type="button" onClick={() => { setEntryMode('PAYMENT'); setErrMsg(''); setMsg('') }} style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', fontWeight: 700, cursor: 'pointer', background: entryMode === 'PAYMENT' ? '#0f766e' : 'transparent', color: entryMode === 'PAYMENT' ? '#fff' : '#334155' }}>
            &#x1F4B3; Payment Received
          </button>
          <button type="button" onClick={() => { setEntryMode('OLD_DUE'); setErrMsg(''); setMsg('') }} style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', fontWeight: 700, cursor: 'pointer', background: entryMode === 'OLD_DUE' ? '#dc2626' : 'transparent', color: entryMode === 'OLD_DUE' ? '#fff' : '#334155' }}>
            &#x1F4CC; Add Old Due
          </button>
          <button type="button" onClick={() => { setEntryMode('VEENA_PUSA'); setErrMsg(''); setMsg('') }} style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', fontWeight: 700, cursor: 'pointer', background: entryMode === 'VEENA_PUSA' ? '#d97706' : 'transparent', color: entryMode === 'VEENA_PUSA' ? '#fff' : '#334155' }}>
            &#x1F9C8; Add Veena Pusa
          </button>
        </div>
      </div>

      {msg && <div style={{ padding: '10px 14px', background: '#dcfce7', color: '#15803d', borderRadius: '8px', marginBottom: '12px', fontWeight: 700 }}>{msg}</div>}
      {errMsg && <div style={{ padding: '10px 14px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', borderRadius: '8px', marginBottom: '12px', fontWeight: 700 }}>{errMsg}</div>}

      <form onSubmit={handleUnifiedSubmit} style={{ display: 'grid', gap: '14px' }}>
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
          {entryMode === 'PAYMENT' && (
            <div>
              <label style={{ fontWeight: 700 }}>Payment Mode</label>
              <select value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })} style={inp}>
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>
          )}
        </div>

        {custId && (
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', padding: '10px 14px', background: '#fef3c7', borderRadius: '8px', fontSize: '13.5px' }}>
            <span><strong>Opening Due:</strong> &#8377;{bal.opening}</span>
            <span><strong>Milk Due:</strong> &#8377;{bal.milk}</span>
            <span><strong>Veena Pusa Due:</strong> &#8377;{bal.butter}</span>
            <strong style={{ color: '#b45309' }}>Total: &#8377;{bal.total}</strong>
          </div>
        )}

        {entryMode === 'PAYMENT' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <div><label style={{ fontWeight: 600 }}>Opening Paid (&#8377;)</label><input type="number" min="0" step="0.01" value={form.opening} onChange={e => setForm({ ...form, opening: e.target.value })} style={inp} /></div>
            <div><label style={{ fontWeight: 600 }}>Milk Paid (&#8377;)</label><input type="number" min="0" step="0.01" value={form.milk} onChange={e => setForm({ ...form, milk: e.target.value })} style={inp} /></div>
            <div><label style={{ fontWeight: 600 }}>Veena Pusa Paid (&#8377;)</label><input type="number" min="0" step="0.01" value={form.butter} onChange={e => setForm({ ...form, butter: e.target.value })} style={inp} /></div>
          </div>
        )}

        {entryMode === 'OLD_DUE' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ fontWeight: 600 }}>Due Account</label>
              <select value={dueForm.account} onChange={e => setDueForm({ ...dueForm, account: e.target.value })} style={inp}>
                <option value="OpeningBalance">Old / Opening Due</option>
                <option value="Milk">Missed Milk Due</option>
              </select>
            </div>
            <div><label style={{ fontWeight: 600 }}>Due Amount (&#8377;) *</label><input type="number" min="1" step="0.01" placeholder="e.g. 100" value={dueForm.amount} onChange={e => setDueForm({ ...dueForm, amount: e.target.value })} style={inp} /></div>
          </div>
        )}

        {entryMode === 'VEENA_PUSA' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
            <div><label style={{ fontWeight: 600 }}>Quantity (KG)</label><input type="number" min="0" step="0.25" value={vpForm.qtyKg} onChange={e => { const q = Number(e.target.value || 0); setVpForm({ qtyKg: q, amount: Math.round(q * vpRate) }) }} style={inp} /></div>
            <div><label style={{ fontWeight: 600 }}>Veena Pusa Amount (&#8377;) *</label><input type="number" min="1" step="0.01" value={vpForm.amount} onChange={e => setVpForm({ ...vpForm, amount: e.target.value })} style={inp} /></div>
          </div>
        )}

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="text" placeholder="Optional notes..." value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} style={{ ...inp, flex: 1, minWidth: '180px' }} />
          {entryMode === 'PAYMENT' && <strong>Total: &#8377;{allocated.toFixed(2)}</strong>}
          <button type="submit" disabled={saving} style={{ padding: '10px 22px', background: entryMode === 'PAYMENT' ? '#0f766e' : entryMode === 'OLD_DUE' ? '#dc2626' : '#d97706', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Saving...' : entryMode === 'PAYMENT' ? 'Save Payment' : entryMode === 'OLD_DUE' ? '+ Add Due Amount' : '+ Add Veena Pusa Bill'}
          </button>
        </div>
      </form>
    </div>
  )
}
