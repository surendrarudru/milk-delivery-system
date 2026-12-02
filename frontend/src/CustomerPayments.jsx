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
  const [bal, setBal] = useState({ opening: 0, milk: 0, butter: 0, total: 0 })
  const [form, setForm] = useState({
    date: todayStr, mode: 'Cash',
    openingPaid: '', milkPaid: '', vpPaid: '',
    addOldDue: '', addVpBill: '', notes: ''
  })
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
    try {
      const r = await fetch(`${API_URL}/customers/${id}/ledger`)
      if (r.ok) setBal(parseLedgerBalances(await r.json()))
    } catch {}
  }

  useEffect(() => { loadAll() }, [])
  useEffect(() => { if (customer?.CustomerID) pickCust(customer.CustomerID) }, [customer?.CustomerID])

  const selectedCust = customer || customers.find(c => String(c.CustomerID) === String(custId))
  const totalPaid = Number(form.openingPaid || 0) + Number(form.milkPaid || 0) + Number(form.vpPaid || 0)
  const totalAdded = Number(form.addOldDue || 0) + Number(form.addVpBill || 0)

  async function handleSave(e) {
    e.preventDefault()
    setMsg(''); setErrMsg('')
    if (!custId) return setErrMsg('Please select a customer first.')
    if (totalPaid <= 0 && totalAdded <= 0) return setErrMsg('Enter at least one Paid or Add Due / Veena Pusa amount.')

    setSaving(true)
    const actions = []
    try {
      if (totalPaid > 0) {
        const res = await fetch(`${API_URL}/payments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            CustomerID: Number(custId), PaymentDate: form.date, PaymentMode: form.mode,
            OpeningBalanceAmount: Number(form.openingPaid || 0),
            MilkAmount: Number(form.milkPaid || 0),
            VeenaPusaAmount: Number(form.vpPaid || 0),
            TotalAmount: totalPaid, Notes: form.notes
          })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Payment save failed') }
        actions.push(`Paid ₹${totalPaid.toFixed(2)}`)
      }
      if (Number(form.addOldDue || 0) > 0) {
        const res = await fetch(`${API_URL}/addons/old-due`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), EntryDate: form.date, AccountType: 'OpeningBalance', Amount: Number(form.addOldDue), Notes: form.notes })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Old due save failed') }
        actions.push(`Added Old Due ₹${Number(form.addOldDue).toFixed(2)}`)
      }
      if (Number(form.addVpBill || 0) > 0) {
        const res = await fetch(`${API_URL}/addons/veenapusa`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ CustomerID: Number(custId), EntryDate: form.date, QuantityKg: 0, Amount: Number(form.addVpBill), Notes: form.notes })
        })
        if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.detail || 'Veena Pusa save failed') }
        actions.push(`Added Veena Pusa ₹${Number(form.addVpBill).toFixed(2)}`)
      }
      setMsg(`Saved for ${selectedCust?.CustomerName || 'Customer'}: ${actions.join(' | ')}`)
      setForm(f => ({ ...f, openingPaid: '', milkPaid: '', vpPaid: '', addOldDue: '', addVpBill: '', notes: '' }))
      await pickCust(custId)
      if (onPaymentSaved) onPaymentSaved()
    } catch (err) { setErrMsg(err.message) } finally { setSaving(false) }
  }
  const inp = { width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff' }

  return (
    <div style={{ background: '#fff', padding: '22px', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
      <h2 style={{ marginTop: 0, marginBottom: '14px' }}>Customer Payments &amp; Due Entry</h2>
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
            <span><strong>Opening Due:</strong> &#8377;{bal.opening}</span>
            <span><strong>Milk Due:</strong> &#8377;{bal.milk}</span>
            <span><strong>Veena Pusa Due:</strong> &#8377;{bal.butter}</span>
            <strong style={{ color: '#b45309' }}>Total: &#8377;{bal.total}</strong>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '12px' }}>
          <div><label style={{ fontWeight: 600, color: '#15803d' }}>Opening Paid (&#8377;)</label><input type="number" min="0" step="0.01" placeholder="0" value={form.openingPaid} onChange={e => setForm({ ...form, openingPaid: e.target.value })} style={inp} /></div>
          <div><label style={{ fontWeight: 600, color: '#15803d' }}>Milk Paid (&#8377;)</label><input type="number" min="0" step="0.01" placeholder="0" value={form.milkPaid} onChange={e => setForm({ ...form, milkPaid: e.target.value })} style={inp} /></div>
          <div><label style={{ fontWeight: 600, color: '#15803d' }}>Veena Pusa Paid (&#8377;)</label><input type="number" min="0" step="0.01" placeholder="0" value={form.vpPaid} onChange={e => setForm({ ...form, vpPaid: e.target.value })} style={inp} /></div>
          <div><label style={{ fontWeight: 600, color: '#dc2626' }}>+ Add Old Due (&#8377;)</label><input type="number" min="0" step="0.01" placeholder="0" value={form.addOldDue} onChange={e => setForm({ ...form, addOldDue: e.target.value })} style={{ ...inp, borderColor: '#fca5a5' }} /></div>
          <div><label style={{ fontWeight: 600, color: '#d97706' }}>+ Add Veena Pusa (&#8377;)</label><input type="number" min="0" step="0.01" placeholder="0" value={form.addVpBill} onChange={e => setForm({ ...form, addVpBill: e.target.value })} style={{ ...inp, borderColor: '#fcd34d' }} /></div>
        </div>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="text" placeholder="Optional notes..." value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} style={{ ...inp, flex: 1, minWidth: '180px' }} />
          {totalPaid > 0 && <strong style={{ color: '#15803d' }}>Paid: &#8377;{totalPaid.toFixed(2)}</strong>}
          {totalAdded > 0 && <strong style={{ color: '#dc2626' }}>Added Due: &#8377;{totalAdded.toFixed(2)}</strong>}
          <button type="submit" disabled={saving} style={{ padding: '10px 22px', background: '#0f766e', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Saving...' : 'Save Entry'}
          </button>
        </div>
      </form>
    </div>
  )
}
