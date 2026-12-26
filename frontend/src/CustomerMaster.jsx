import { API_URL, safeStorage, openWhatsAppMessage } from './utils/dairyShared'
import { CardGridSkeleton } from './components/LoadingSkeleton'
import { customerSchema, validateWithSchema } from './validation/schemas'
import { useEffect, useState, useMemo, useCallback } from 'react'
import DeliveryHistory from './DeliveryHistory'
import { createTeluguMonthlyReportPreview } from './BillImageGenerator'
import CustomerPayments from './CustomerPayments'
import CustomerLedger from './CustomerLedger'
import './CustomerMaster.css'



function CustomerMaster() {
  const [customers, setCustomers] = useState([])
  const [selectedCustomer, setSelectedCustomer] = useState(null)

  const [showProfile, setShowProfile] = useState(false)
  const [showForm, setShowForm] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState(null)

  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('Active')
  const [activeTab, setActiveTab] = useState('details')

  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // CUSTOMER CARD BALANCE STATES
  const [cardBalances, setCardBalances] = useState({})
  const [balanceLoading, setBalanceLoading] = useState(false)

  // MONTHLY BILL STATES
  const [billHistory, setBillHistory] = useState([])
  const [billLoading, setBillLoading] = useState(false)
  const [billError, setBillError] = useState('')
  const [selectedBill, setSelectedBill] = useState(null)
  const [billImageUrl, setBillImageUrl] = useState('')
  const [billImageLoading, setBillImageLoading] = useState(false)
  const [billDetailLoading, setBillDetailLoading] = useState(false)

  // EMPTY CUSTOMER FORM
  const emptyForm = {
    CustomerCode: '',
    CustomerName: '',
    ReferenceName: '',
    MobileNumber: '',
    Address: '',
    MilkRate: 100,
    VennaPusaRate: 1000,
    MorningDelivery: false,
    EveningDelivery: false,
    WhatsAppAvailable: false,
    DefaultMilkQuantity: '',
    IsActive: true
  }

  const [formData, setFormData] = useState({ ...emptyForm })

  // LOAD ALL CUSTOMER CARD BALANCES
  async function loadCustomerCardBalances(customerList = customers) {
    if (!customerList.length) {
      setCardBalances({})
      return
    }

    setBalanceLoading(true)

    try {
      const results = await Promise.all(
        customerList.map(async customer => {
          try {
            const response = await fetch(
              `${API_URL}/customers/${customer.CustomerID}/card-balance`
            )

            if (!response.ok) {
              throw new Error('Balance load failed')
            }

            const data = await response.json()

            return [customer.CustomerID, data]
          } catch (err) {
            console.error(
              `Balance failed for Customer ${customer.CustomerID}:`,
              err
            )

            return [customer.CustomerID, null]
          }
        })
      )

      setCardBalances(Object.fromEntries(results))
    } finally {
      setBalanceLoading(false)
    }
  }

  // LOAD CUSTOMERS (SINGLE FAST QUERY WITH BALANCES)
  async function loadCustomers() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${API_URL}/customers-summary`)
      if (!response.ok) {
        throw new Error('Customers load cheyyadam fail ayyindi')
      }
      const data = await response.json()
      const customerList = Array.isArray(data) ? data : []
      setCustomers(customerList)
      setCardBalances(Object.fromEntries(customerList.map(c => [c.CustomerID, c])))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowForm(false)
        setShowProfile(false)
        setSelectedCustomer(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    loadCustomers()
  }, [])

  // REFRESH CUSTOMER BALANCE
  async function refreshCustomerBalance(customerId) {
    try {
      const response = await fetch(
        `${API_URL}/customers/${customerId}/card-balance`
      )

      if (!response.ok) {
        throw new Error('Customer balance refresh failed')
      }

      const data = await response.json()

      setCardBalances(previous => ({
        ...previous,
        [customerId]: data
      }))
    } catch (err) {
      console.error('Balance refresh failed:', err)
    }
  }

  // LOAD CUSTOMER BILL HISTORY
  async function loadBillHistory(customerId) {
    setBillLoading(true)
    setBillError('')
    setBillHistory([])
    setSelectedBill(null)

    try {
      const response = await fetch(
        `${API_URL}/customers/${customerId}/bills`
      )

      if (!response.ok) {
        const message = await response.text()
        throw new Error(message || 'Bill history load failed')
      }

      const data = await response.json()

      setBillHistory(
        Array.isArray(data.Bills) ? data.Bills : []
      )
    } catch (err) {
      setBillError(err.message)
    } finally {
      setBillLoading(false)
    }
  }

  // LOAD INDIVIDUAL BILL + GENERATE TELUGU CALENDAR BILL IMAGE
  async function loadBillDetails(billId) {
    setBillDetailLoading(true)
    setBillError('')
    setSelectedBill(null)
    setBillImageUrl('')

    try {
      let found = billHistory.find(b => Number(b.BillID) === Number(billId))
      if (!found) {
        const response = await fetch(`${API_URL}/customers/${selectedCustomer.CustomerID}/bills`)
        if (!response.ok) throw new Error('Bill details load failed')
        const data = await response.json()
        const list = Array.isArray(data.Bills) ? data.Bills : []
        found = list.find(b => Number(b.BillID) === Number(billId)) || list[0]
      }
      if (!found) throw new Error('Bill record not found')
      setSelectedBill(found)

      setBillImageLoading(true)
      try {
        const preview = await createTeluguMonthlyReportPreview({
          customerId: selectedCustomer.CustomerID,
          customerName: selectedCustomer.CustomerName,
          year: Number(found.BillYear),
          month: Number(found.BillMonth),
          milkRate: Number(selectedCustomer.MilkRate || 100),
          milkQuantity: Number(found.MilkQuantity || 0),
          milkAmount: Number(found.MilkTotal || 0),
          veenaPusaQuantity: Number(found.VeenaPusaQuantity || 0),
          veenaPusaAmount: Number(found.VeenaPusaTotal || 0),
          previousOpeningBalance: Number(found.PreviousOpeningBalance || 0),
          previousMilkBalance: Number(found.PreviousMilkBalance || 0),
          previousVeenaPusaBalance: Number(found.PreviousVeenaPusaBalance || 0),
          totalAmountDue: Number(found.TotalAmountDue || 0)
        })
        if (preview?.dataUrl) setBillImageUrl(preview.dataUrl)
      } catch (imgErr) {
        console.error('Telugu bill image preview error:', imgErr)
      } finally {
        setBillImageLoading(false)
      }
    } catch (err) {
      setBillError(err.message)
    } finally {
      setBillDetailLoading(false)
    }
  }

  // OPEN CUSTOMER PROFILE
  function openProfile(customer) {
    setSelectedCustomer(customer)
    setActiveTab('details')
    setShowProfile(true)

    setBillHistory([])
    setSelectedBill(null)
    setBillError('')
  }

  // PROFILE TAB CHANGE
  function handleProfileTabChange(tab) {
    setActiveTab(tab)
    setSelectedBill(null)
    setBillError('')

    if (tab === 'bills' && selectedCustomer) {
      loadBillHistory(selectedCustomer.CustomerID)
    }

    if (tab === 'payments' && selectedCustomer) {
      refreshCustomerBalance(selectedCustomer.CustomerID)
    }
  }

  // OPEN ADD FORM
  function openAddForm() {
    setEditingCustomer(null)
    setFormData({ ...emptyForm })
    setError('')
    setSuccess('')
    setShowForm(true)
  }

  // OPEN EDIT FORM
  function openEditForm(customer) {
    setEditingCustomer(customer)

    setFormData({
      CustomerCode: customer.CustomerCode || '',
      CustomerName: customer.CustomerName || '',
      ReferenceName: customer.ReferenceName || '',
      MobileNumber: customer.MobileNumber || '',
      Address: customer.Address || '',
      MilkRate: customer.MilkRate ?? 100,
      VennaPusaRate: customer.VennaPusaRate ?? 1000,
      MorningDelivery: Boolean(customer.MorningDelivery),
      EveningDelivery: Boolean(customer.EveningDelivery),
      WhatsAppAvailable: Boolean(customer.WhatsAppAvailable),
      DefaultMilkQuantity: customer.DefaultMilkQuantity ?? '',
      IsActive: Boolean(customer.IsActive)
    })

    setError('')
    setSuccess('')
    setShowForm(true)
  }

  // FORM INPUT HANDLER
  function handleChange(event) {
    const { name, value, type, checked } = event.target

    setFormData(previous => ({
      ...previous,
      [name]: type === 'checkbox' ? checked : value
    }))
  }

  // SAVE CUSTOMER
  async function saveCustomer(event) {
    event.preventDefault()

    setError('')
    setSuccess('')

    if (!formData.MorningDelivery && !formData.EveningDelivery) {
      setError('At least one delivery session select cheyyali.')
      return
    }

    if (Number(formData.MilkRate) < 0) {
      setError('Milk Rate cannot be negative.')
      return
    }

    if (Number(formData.VennaPusaRate) < 0) {
      setError('Veena Pusa Rate cannot be negative.')
      return
    }

    if (
      formData.DefaultMilkQuantity !== '' &&
      Number(formData.DefaultMilkQuantity) < 0
    ) {
      setError('Default Milk Quantity cannot be negative.')
      return
    }

    const payload = {
      ...formData,
      MilkRate: Number(formData.MilkRate),
      VennaPusaRate: Number(formData.VennaPusaRate),
      DefaultMilkQuantity:
        formData.DefaultMilkQuantity === ''
          ? null
          : Number(formData.DefaultMilkQuantity)
    }

    try {
      setSaving(true)

      const wasEditing = Boolean(editingCustomer)

      const url = wasEditing
        ? `${API_URL}/customers/${editingCustomer.CustomerID}`
        : `${API_URL}/customers`

      const response = await fetch(url, {
        method: wasEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      })

      if (!response.ok) {
        const message = await response.text()
        throw new Error(message || 'Customer save failed')
      }

      setShowForm(false)
      setEditingCustomer(null)
      setFormData({ ...emptyForm })

      await loadCustomers()

      setSuccess(
        wasEditing
          ? 'Customer updated successfully.'
          : 'Customer added successfully.'
      )
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  // SEARCH AND FILTER
  const filteredCustomers = useMemo(() => customers.filter(customer => {
    const searchText = search.toLowerCase().trim()

    const matchesSearch =
      (customer.CustomerName || '').toLowerCase().includes(searchText) ||
      (customer.CustomerCode || '').toLowerCase().includes(searchText) ||
      (customer.ReferenceName || '').toLowerCase().includes(searchText) ||
      (customer.MobileNumber || '').toLowerCase().includes(searchText)

    let matchesFilter = true

    if (filter === 'Active') {
      matchesFilter = customer.IsActive === true
    } else if (filter === 'Inactive') {
      matchesFilter = customer.IsActive === false
    } else if (filter === 'Morning') {
      matchesFilter = customer.MorningDelivery === true
    } else if (filter === 'Evening') {
      matchesFilter = customer.EveningDelivery === true
    } else if (filter === 'Due') {
      const st = String(cardBalances[customer.CustomerID]?.PaymentStatus || '').toUpperCase()
      matchesFilter = st === 'DUE' || st === 'PARTIAL'
    }

    return matchesSearch && matchesFilter
  }), [customers, search, filter, cardBalances])

  // CUSTOMER COUNTS
  const activeCount = customers.filter(
    customer => customer.IsActive
  ).length

  const inactiveCount = customers.filter(
    customer => !customer.IsActive
  ).length

  const morningCount = customers.filter(
    customer => customer.MorningDelivery
  ).length

  const eveningCount = customers.filter(
    customer => customer.EveningDelivery
  ).length

  // FORMAT CURRENCY
  function formatCurrency(amount) {
    return Number(amount || 0).toLocaleString('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2
    })
  }

  // FORMAT BILL MONTH
  function formatBillMonth(year, month) {
    return new Date(year, month - 1).toLocaleDateString(
      'en-IN',
      {
        month: 'long',
        year: 'numeric'
      }
    )
  }

  // RENDER CARD PAYMENT STATUS
  function renderCardPaymentStatus(customer) {
    const balance = cardBalances[customer.CustomerID]

    if (!balance) {
      return (
        <span className="card-payment-status unavailable">
          {balanceLoading ? 'Loading...' : 'Balance unavailable'}
        </span>
      )
    }

    const status = String(balance.PaymentStatus || '').toUpperCase()
    const amount = Number(balance.StatusAmount || 0)

    let statusClass = 'unavailable'
    let statusText = 'Balance unavailable'

    if (status === 'DUE') {
      statusClass = 'due'
      statusText = `${formatCurrency(amount)} DUE`
    } else if (status === 'PARTIAL') {
      statusClass = 'partial'
      statusText = `${formatCurrency(amount)} PARTIAL`
    } else if (status === 'NO DUE') {
      statusClass = 'no-due'
      statusText = 'NO DUE'
    } else if (status === 'ADVANCE') {
      statusClass = 'advance'
      statusText = `${formatCurrency(amount)} ADVANCE`
    }

    return (
      <span className={`card-payment-status ${statusClass}`}>
        {statusText}
      </span>
    )
  }

  // CUSTOMER CARD
  function renderCustomerCard(customer) {
    return (
      <div
        className={`customer-card ${!customer.IsActive ? "inactive-card" : ""}`}
        key={customer.CustomerID}
        onClick={() => openProfile(customer)}
      >
        <div className="customer-card-header">
          <h3>{customer.CustomerName || 'Unnamed Customer'}</h3>

          {renderCardPaymentStatus(customer)}
        </div>

        <p>
          <strong>Customer ID:</strong>{' '}
          {customer.CustomerCode || '-'}
        </p>

        <p>
          <strong>Reference:</strong>{' '}
          {customer.ReferenceName || '-'}
        </p>

        <p>
          <strong>Mobile:</strong>{' '}
          {customer.MobileNumber ? (
            <a
              href={`tel:${customer.MobileNumber}`}
              onClick={event => event.stopPropagation()}
            >
              {customer.MobileNumber}
            </a>
          ) : '-'}
        </p>

        <div className="customer-shifts">
          {customer.MorningDelivery && (
            <span className="shift-badge morning">Morning</span>
          )}

          {customer.EveningDelivery && (
            <span className="shift-badge evening">Evening</span>
          )}

          {!customer.MorningDelivery &&
            !customer.EveningDelivery && (
              <span className="shift-badge">No Delivery</span>
            )}
        </div>

        <div className="customer-card-footer">
          <span
            className={
              customer.IsActive
                ? 'customer-status active'
                : 'customer-status inactive'
            }
          >
            {customer.IsActive ? 'Active' : 'Inactive'}
          </span>
        </div>

        <div className="customer-card-actions">
          <button
            type="button"
            onClick={event => {
              event.stopPropagation()
              openEditForm(customer)
            }}
          >
            Edit
          </button>

          <span>View Profile →</span>
        </div>
      </div>
    )
  }

  // ADD / EDIT CUSTOMER FORM
  function renderCustomerForm() {
    return (
      <div
        style={{ zIndex: 9999 }} style={{ zIndex: 9999 }} className="customer-modal-overlay"
        onClick={() => {
          if (!saving) setShowForm(false)
        }}
      >
        <div
          className="customer-modal"
          onClick={event => event.stopPropagation()}
        >
          <div className="customer-modal-header">
            <h2>
              {editingCustomer ? 'Edit Customer' : 'Add New Customer'}
            </h2>

            <button
              type="button"
              onClick={() => setShowForm(false)}
              disabled={saving}
            >
              ✕
            </button>
          </div>

          <form onSubmit={saveCustomer}>
            <div className="customer-form-grid">

              <div className="form-group">
                <label>Customer Code *</label>
                <input
                  name="CustomerCode"
                  value={formData.CustomerCode}
                  onChange={handleChange}
                  required
                  disabled={Boolean(editingCustomer)}
                />
              </div>

              <div className="form-group">
                <label>Customer Name *</label>
                <input
                  name="CustomerName"
                  value={formData.CustomerName}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label>Reference Name</label>
                <input
                  name="ReferenceName"
                  value={formData.ReferenceName}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group">
                <label>Mobile Number</label>
                <input
                  type="tel"
                  name="MobileNumber"
                  value={formData.MobileNumber}
                  onChange={handleChange}
                />
              </div>

              <div className="form-group full-width">
                <label>Address</label>
                <textarea
                  name="Address"
                  value={formData.Address}
                  onChange={handleChange}
                  rows="2"
                />
              </div>

              <div className="form-group">
                <label>Milk Rate (₹ / Litre) *</label>
                <input
                  type="number"
                  name="MilkRate"
                  value={formData.MilkRate}
                  onChange={handleChange}
                  min="0"
                  step="0.01"
                  required
                />
              </div>

              <div className="form-group">
                <label>Veena Pusa Rate (₹ / KG) *</label>
                <input
                  type="number"
                  name="VennaPusaRate"
                  value={formData.VennaPusaRate}
                  onChange={handleChange}
                  min="0"
                  step="0.01"
                  required
                />
              </div>

              <div className="form-group">
                <label>Default Milk Quantity (L)</label>
                <input
                  type="number"
                  name="DefaultMilkQuantity"
                  value={formData.DefaultMilkQuantity}
                  onChange={handleChange}
                  min="0"
                  step="0.25"
                />
              </div>

            </div>

            <div className="customer-form-section">
              <h4>Delivery Sessions</h4>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  name="MorningDelivery"
                  checked={formData.MorningDelivery}
                  onChange={handleChange}
                />
                Morning Delivery
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  name="EveningDelivery"
                  checked={formData.EveningDelivery}
                  onChange={handleChange}
                />
                Evening Delivery
              </label>
            </div>

            <div className="customer-form-section">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  name="WhatsAppAvailable"
                  checked={formData.WhatsAppAvailable}
                  onChange={handleChange}
                />
                WhatsApp Available
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  name="IsActive"
                  checked={formData.IsActive}
                  onChange={handleChange}
                />
                Active Customer
              </label>
            </div>

            {error && (
              <div className="customer-error">{error}</div>
            )}

            <div className="customer-form-actions">
              <button
                type="submit"
                className="save-btn"
                disabled={saving}
              >
                {saving
                  ? 'Saving...'
                  : editingCustomer
                    ? 'Update Customer'
                    : 'Save Customer'}
              </button>

              <button
                type="button"
                className="cancel-btn"
                onClick={() => setShowForm(false)}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    )
  }

  // HELPER: COMPUTE REAL-TIME BILL PAYMENT STATUS (Rs. 1 THRESHOLD)
  function getBillPaymentBadge(bill, index = 0) {
    const billAmt = Number(bill?.TotalAmountDue || 0)
    const custSummary = cardBalances[selectedCustomer?.CustomerID]
    const custOverallDue = custSummary ? Number(custSummary.TotalDue || 0) : billAmt

    if (custOverallDue < 1) {
      return {
        label: 'PAID',
        remDue: 0,
        style: { background: '#dcfce7', color: '#15803d', border: '1px solid #86efac', fontWeight: 800 }
      }
    }

    if (index === 0) {
      if (billAmt >= 1 && custOverallDue <= billAmt - 1) {
        return {
          label: `PARTIAL PAID (${formatCurrency(custOverallDue)} DUE)`,
          remDue: custOverallDue,
          style: { background: '#fef3c7', color: '#b45309', border: '1px solid #fcd34d', fontWeight: 800 }
        }
      }
      return {
        label: 'UNPAID / DUE',
        remDue: custOverallDue,
        style: { background: '#fee2e2', color: '#b91c1c', border: '1px solid #fca5a5', fontWeight: 800 }
      }
    }

    return {
      label: bill?.BillStatus === 'Finalized' ? 'CARRIED FORWARD' : 'GENERATED',
      remDue: Math.min(billAmt, custOverallDue),
      style: { background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', fontWeight: 700 }
    }
  }
  // BILL DETAILS VIEW
  function renderBillDetails() {
    if (billDetailLoading) return <p>Loading bill details...</p>
    if (billError) return <div className="customer-error">{billError}</div>
    if (!selectedBill) return null

    const billIdx = Math.max(0, billHistory.findIndex(b => Number(b.BillID) === Number(selectedBill.BillID)))
    const badge = getBillPaymentBadge(selectedBill, billIdx)
    const isPaid = badge.label === 'PAID'

    return (
      <div className="bill-detail-view">
        <button type="button" className="cancel-btn" onClick={() => setSelectedBill(null)}>
          &larr; Back to Bill History
        </button>

        <div className="bill-detail-header">
          <div>
            <h3>{formatBillMonth(selectedBill.BillYear, selectedBill.BillMonth)}</h3>
            <p>Bill ID: {selectedBill.BillID}</p>
          </div>
          <span className="bill-status" style={badge.style}>{badge.label}</span>
        </div>

        <div style={{ margin: '12px 0 0 0', padding: '14px', background: '#f0fdf4', borderRadius: '12px', border: '1.5px solid #86efac' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
            <strong style={{ color: '#14532d', fontSize: '14px' }}>
              తెలుగు నెలవారీ పాల బిల్లు రిసీప్ట్
            </strong>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {billImageUrl && (
                <a
                  href={billImageUrl}
                  download={`${selectedCustomer.CustomerName}_${selectedBill.BillYear}_${selectedBill.BillMonth}_Bill.png`}
                  style={{ textDecoration: 'none', padding: '7px 14px', borderRadius: '8px', background: '#0f766e', color: '#fff', fontWeight: 700, fontSize: '12.5px' }}
                >
                  Download Bill Image
                </a>
              )}
              {selectedCustomer?.MobileNumber && (
                <button
                  type="button"
                  onClick={() => {
                    const clean = sanitizePhone(selectedCustomer.MobileNumber)
                    const mNames = [
                      'జనవరి', 'ఫిబ్రవరి', 'మార్చి',
                      'ఏప్రిల్', 'మే', 'జూన్',
                      'జూలై', 'ఆగస్టు', 'సెప్టెంబర్',
                      'అక్టోబర్', 'నవంబర్', 'డిసెంబర్'
                    ]
                    const teMonth = `${mNames[(Number(selectedBill.BillMonth) || 1) - 1]} ${selectedBill.BillYear}`
                    const vpLine = Number(selectedBill.VeenaPusaTotal || 0) >= 1
                      ? `\nవెన్నపూస: Rs.${Number(selectedBill.VeenaPusaTotal).toFixed(2)}`
                      : ''
                    const prevTot = Number(selectedBill.PreviousOpeningBalance || 0) + Number(selectedBill.PreviousMilkBalance || 0) + Number(selectedBill.PreviousVeenaPusaBalance || 0)
                    const prevLine = prevTot >= 1 ? `\nపాత బకాయి: Rs.${prevTot.toFixed(2)}` : ''
                    const billTotalNum = Number(selectedBill.TotalAmountDue || 0)
                    const paidPart = Math.max(0, billTotalNum - badge.remDue)
                    const paidLine = paidPart >= 1
                      ? `\nఇప్పటివరకు చెల్లించినది: *Rs.${paidPart.toFixed(2)}*`
                      : ''
                    const txt = isPaid
                      ? `నమస్తే *${selectedCustomer.CustomerName}* గారు\n${teMonth} మీ పాల బిల్లు *Rs.${Number(selectedBill.MilkTotal || 0).toFixed(2)}* పూర్తిగా చెల్లించబడింది (PAID).\nబకాయి మొత్తం: *Rs.0.00*\nధన్యవాదాలు!`
                      : `నమస్తే *${selectedCustomer.CustomerName}* గారు\n*పాల బిల్లు చెల్లింపు రిమైండర్*\n\nనెల: *${teMonth}*\nఈ నెల పాల బిల్లు: *Rs.${Number(selectedBill.MilkTotal || 0).toFixed(2)}*${vpLine}${prevLine}${paidLine}\n*చెల్లించవలసిన బకాయి: Rs.${badge.remDue.toFixed(2)}*\n\nదయచేసి బిల్లును త్వరగా చెల్లించగలరు. ధన్యవాదాలు!`
                    openWhatsAppMessage(clean, txt)
                  }}
                  style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: '12.5px', cursor: 'pointer' }}
                >
                  Share on WhatsApp
                </button>
              )}
            </div>
          </div>

          {billImageLoading ? (
            <p style={{ textAlign: 'center', padding: '18px', color: '#166534', fontWeight: 700 }}>
              Generating Telugu Calendar Bill Card...
            </p>
          ) : billImageUrl ? (
            <img src={billImageUrl} alt="Telugu Monthly Milk Bill" style={{ width: '100%', borderRadius: '10px', border: '1px solid #bbf7d0', display: 'block' }} />
          ) : null}
        </div>
      </div>
    )
  }
  // MONTHLY BILL HISTORY
  function renderMonthlyBills() {
    return (
      <div className="monthly-bills-section">
        <div className="section-heading">
          <div>
            <h3>Monthly Bill History</h3>
            <p>{selectedCustomer.CustomerName} &mdash; {selectedCustomer.CustomerCode}</p>
          </div>
          <button type="button" className="cancel-btn" onClick={() => loadBillHistory(selectedCustomer.CustomerID)}>
            Refresh
          </button>
        </div>

        {billLoading ? (
          <p>Loading monthly bills...</p>
        ) : billError ? (
          <div className="customer-error">{billError}</div>
        ) : selectedBill ? (
          renderBillDetails()
        ) : billHistory.length === 0 ? (
          <div className="profile-placeholder">
            <h3>No Monthly Bills</h3>
            <p>No generated bills found for this customer.</p>
          </div>
        ) : (
          <>
            <p className="bill-count">Total Bills: {billHistory.length}</p>
            <div className="bill-history-list">
              {billHistory.map((bill, idx) => {
                const badge = getBillPaymentBadge(bill, idx)
                return (
                  <div className="bill-history-card" key={bill.BillID}>
                    <div className="bill-history-main">
                      <div>
                        <h4>{formatBillMonth(bill.BillYear, bill.BillMonth)}</h4>
                        <span>Bill ID: {bill.BillID}</span>
                      </div>
                      <span className="bill-status" style={badge.style}>{badge.label}</span>
                    </div>

                    <div className="bill-history-amounts">
                      <div>
                        <span>Milk</span>
                        <strong>{formatCurrency(bill.MilkTotal)}</strong>
                      </div>
                      <div>
                        <span>Bill Total</span>
                        <strong>{formatCurrency(bill.TotalAmountDue)}</strong>
                      </div>
                      <div>
                        <span>Balance Due</span>
                        <strong style={{ color: badge.remDue < 1 ? '#15803d' : '#b91c1c' }}>
                          {formatCurrency(badge.remDue)}
                        </strong>
                      </div>
                    </div>

                    <button type="button" className="view-bill-btn" onClick={() => loadBillDetails(bill.BillID)}>
                      View Bill Details
                    </button>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    )
  }

  // CUSTOMER PROFILE
  function renderCustomerProfile() {
    if (!selectedCustomer) return null

    return (
      <div
        style={{ zIndex: 9999 }} style={{ zIndex: 9999 }} className="customer-modal-overlay"
        onClick={() => setShowProfile(false)}
      >
        <div
          className="customer-profile-modal"
          onClick={event => event.stopPropagation()}
        >
          <div
            className="px-5 py-3.5 text-white flex items-center justify-between border-b-4 shrink-0"
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)',
              borderBottomColor: '#f2c811',
            }}
          >
            <div className="flex items-center gap-3">
              <span className="px-2.5 py-1 rounded-lg bg-[#f2c811] text-slate-950 font-mono text-xs font-extrabold">
                {selectedCustomer.CustomerCode}
              </span>
              <div>
                <div className="text-[10px] font-bold text-sky-200 uppercase tracking-wider">
                  Customer 360&deg; Profile
                </div>
                <h2 style={{ color: '#ffffff', margin: 0 }} className="text-base sm:text-lg font-extrabold leading-tight">
                  {selectedCustomer.CustomerName}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowProfile(false)}
              className="px-3 py-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-800 border border-white/15 text-white font-bold text-xs cursor-pointer transition flex items-center gap-1.5"
            >
              <span>Close</span>
              <span className="text-[#f2c811]">&#x2715;</span>
            </button>
          </div>

          <div className="customer-profile-tabs">
            <button
              className={activeTab === 'details' ? 'active' : ''}
              onClick={() => handleProfileTabChange('details')}
            >
              Customer Details
            </button>

            <button
              className={activeTab === 'delivery' ? 'active' : ''}
              onClick={() => handleProfileTabChange('delivery')}
            >
              Delivery History
            </button>

            <button
              className={activeTab === 'bills' ? 'active' : ''}
              onClick={() => handleProfileTabChange('bills')}
            >
              Monthly Bills
            </button>

            <button
              className={activeTab === 'payments' ? 'active' : ''}
              onClick={() => handleProfileTabChange('payments')}
            >
              Payments
            </button>

            <button
              className={activeTab === 'ledger' ? 'active' : ''}
              onClick={() => handleProfileTabChange('ledger')}
            >
              Customer Ledger
            </button>
          </div>

          <div className="customer-profile-content">

            {activeTab === 'details' && (
              <div className="profile-details">

                <div className="profile-detail-row">
                  <span>Customer Name</span>
                  <strong>{selectedCustomer.CustomerName || '-'}</strong>
                </div>

                <div className="profile-detail-row">
                  <span>Customer Code</span>
                  <strong>{selectedCustomer.CustomerCode || '-'}</strong>
                </div>

                <div className="profile-detail-row">
                  <span>Reference Name</span>
                  <strong>{selectedCustomer.ReferenceName || '-'}</strong>
                </div>

                <div className="profile-detail-row">
                  <span>Mobile Number</span>
                  <strong>
                    {selectedCustomer.MobileNumber ? (
                      <a href={`tel:${selectedCustomer.MobileNumber}`}>
                        {selectedCustomer.MobileNumber}
                      </a>
                    ) : '-'}
                  </strong>
                </div>

                <div className="profile-detail-row">
                  <span>Address</span>
                  <strong>{selectedCustomer.Address || '-'}</strong>
                </div>

                <div className="profile-detail-row">
                  <span>Milk Rate</span>
                  <strong>{formatCurrency(selectedCustomer.MilkRate)}</strong>
                </div>

                <div className="profile-detail-row">
                  <span>Veena Pusa Rate</span>
                  <strong>{formatCurrency(selectedCustomer.VennaPusaRate)}</strong>
                </div>

                <div className="profile-detail-row">
                  <span>Default Milk Quantity</span>
                  <strong>
                    {selectedCustomer.DefaultMilkQuantity ?? '-'} L
                  </strong>
                </div>

                <div className="profile-detail-row">
                  <span>Delivery Sessions</span>
                  <strong>
                    {[
                      selectedCustomer.MorningDelivery && 'Morning',
                      selectedCustomer.EveningDelivery && 'Evening'
                    ].filter(Boolean).join(', ') || '-'}
                  </strong>
                </div>

                <div className="profile-detail-row">
                  <span>WhatsApp Available</span>
                  <strong>
                    {selectedCustomer.WhatsAppAvailable ? 'Yes' : 'No'}
                  </strong>
                </div>

                <div className="profile-detail-row">
                  <span>Status</span>
                  <strong>
                    {selectedCustomer.IsActive ? 'Active' : 'Inactive'}
                  </strong>
                </div>

                <button
                  className="save-btn"
                  onClick={() => {
                    setShowProfile(false)
                    openEditForm(selectedCustomer)
                  }}
                >
                  Edit Customer Details
                </button>
              </div>
            )}

            {activeTab === 'delivery' && (
              <DeliveryHistory customer={selectedCustomer} />
            )}

            {activeTab === 'bills' && renderMonthlyBills()}

            {activeTab === 'payments' && (
              <CustomerPayments
                customer={selectedCustomer}
                onPaymentSaved={() =>
                  refreshCustomerBalance(selectedCustomer.CustomerID)
                }
              />
            )}

            {activeTab === 'ledger' && (
              <CustomerLedger customer={selectedCustomer} />
            )}

          </div>
        </div>
      </div>
    )
  }

  // MAIN CUSTOMER MASTER UI
  return (
    <div className="customer-master max-w-7xl mx-auto px-2 sm:px-4 pt-2 pb-24 space-y-4">

      {/* Executive Dark Navy + Gold Header */}
      <div
        className="rounded-xl shadow-md px-5 py-4 text-white border-b-4 flex flex-wrap items-center justify-between gap-3"
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)',
          borderBottomColor: '#f2c811',
        }}
      >
        <div>
          <div className="text-xs font-medium text-sky-200">Directory, Subscriptions &amp; Account Profiles</div>
          <h2 style={{ color: '#ffffff', margin: '2px 0 0' }} className="text-lg sm:text-xl font-bold tracking-tight">
            Customer Master ({customers.length})
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            placeholder="Search name, code, reference or mobile..."
            value={search}
            onChange={event => setSearch(event.target.value)}
            className="bg-slate-900/75 border border-white/15 text-white placeholder-slate-400 text-xs font-medium rounded-lg px-3 py-2 w-52 sm:w-64 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
          />

          <select
            value={filter}
            onChange={event => setFilter(event.target.value)}
            className="bg-slate-900/75 border border-white/15 text-white text-xs font-semibold rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#f2c811]"
          >
            <option value="All">All Customers</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Morning">Morning</option>
            <option value="Evening">Evening</option>
            <option value="Due">Pending Dues Only</option>
          </select>

          <button
            type="button"
            onClick={openAddForm}
            className="px-4 py-2 rounded-lg bg-[#f2c811] hover:bg-amber-300 text-slate-950 font-extrabold text-xs shadow-sm cursor-pointer transition"
          >
            + Add Customer
          </button>
        </div>
      </div>

      {/* 5 Executive KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Customers</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{customers.length}</div>
          <div className="text-[11px] font-medium text-slate-500 mt-0.5">Registered accounts</div>
        </div>

        <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Active Customers</div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1">{activeCount}</div>
          <div className="text-[11px] font-medium text-emerald-700 mt-0.5">Currently subscribed</div>
        </div>

        <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Inactive Customers</div>
          <div className="text-2xl font-extrabold text-rose-600 mt-1">{inactiveCount}</div>
          <div className="text-[11px] font-medium text-rose-600 mt-0.5">Paused / Closed</div>
        </div>

        <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Morning Shift</div>
          <div className="text-2xl font-extrabold text-sky-700 mt-1">{morningCount}</div>
          <div className="text-[11px] font-medium text-sky-700 mt-0.5">Morning deliveries</div>
        </div>

        <div className="bg-white rounded-xl p-3.5 shadow-xs border border-slate-200/80 col-span-2 sm:col-span-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Evening Shift</div>
          <div className="text-2xl font-extrabold text-violet-700 mt-1">{eveningCount}</div>
          <div className="text-[11px] font-medium text-violet-700 mt-0.5">Evening deliveries</div>
        </div>
      </div>

      {success && (
        <div className="customer-success">
          {success}
        </div>
      )}

      {error && (
        <div className="customer-error">
          {error}
        </div>
      )}

      {loading ? (
        <CardGridSkeleton count={6} />
      ) : filteredCustomers.length === 0 ? (
        <p className="no-customers">No customers found.</p>
      ) : (
        <div className="customer-grid">
          {filteredCustomers.map(renderCustomerCard)}
        </div>
      )}

      {showForm && renderCustomerForm()}

      {showProfile && renderCustomerProfile()}

    </div>
  )
}

export default CustomerMaster
