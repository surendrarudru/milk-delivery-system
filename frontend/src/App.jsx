import './liquid-glass.css'
import { safeStorage } from './utils/dairyShared'
import ErrorBoundary from './components/ErrorBoundary'
import { useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import CustomerMaster from './CustomerMaster'
import RouteManager from './RouteManager'
import DeliveryEntry from './DeliveryEntry'
import MonthlyBilling from './MonthlyBilling'
import Reports from './Reports'
import MarketingAds from './MarketingAds'
import AuditLog from './AuditLog'
import PartnerPortal from './PartnerPortal'
import './App.css'
import CustomerPayments, { parseLedgerBalances } from './CustomerPayments'

const isLocal = window.location.hostname === 'localhost' || window.location.hostname.startsWith('192.168.')
const API_URL = import.meta.env.VITE_API_URL || (isLocal ? 'http://' + window.location.hostname + ':8000' : 'https://' + 'milk-delivery-api-bn26' + '.onrender.com')

const NAV_SVGS = {
  dashboard: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <rect x="3" y="3" width="8" height="10" rx="2.5" fill="#dbeafe" stroke="#1565c0" strokeWidth="1.9"/>
      <rect x="13" y="3" width="8" height="6" rx="2.5" fill="#bfdbfe" stroke="#1565c0" strokeWidth="1.9"/>
      <rect x="13" y="11" width="8" height="10" rx="2.5" fill="#dbeafe" stroke="#1565c0" strokeWidth="1.9"/>
      <rect x="3" y="15" width="8" height="6" rx="2.5" fill="#93c5fd" stroke="#1565c0" strokeWidth="1.9"/>
    </svg>
  ),
  customers: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <circle cx="9" cy="7.5" r="3.8" fill="#bfdbfe" stroke="#1565c0" strokeWidth="1.9"/>
      <path d="M2.5 20.5c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" fill="#dbeafe" stroke="#1565c0" strokeWidth="1.9" strokeLinecap="round"/>
      <circle cx="17" cy="8.5" r="2.8" fill="#fde68a" stroke="#d97706" strokeWidth="1.8"/>
      <path d="M16.5 14.8c2.6.4 4.8 2.3 5 5.2" stroke="#d97706" strokeWidth="1.8" strokeLinecap="round"/>
    </svg>
  ),
  morningRoute: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="13" r="4.5" fill="#fde68a" stroke="#d97706" strokeWidth="1.9"/>
      <path d="M12 3v2.5M5.6 6.6l1.8 1.8M18.4 6.6l-1.8 1.8M3 13h2.5M18.5 13H21" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round"/>
      <path d="M3 17.5h18M6 20.5h12" stroke="#1565c0" strokeWidth="1.9" strokeLinecap="round"/>
    </svg>
  ),
  eveningRoute: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M14.5 3.5a7.5 7.5 0 1 0 6 12 6.5 6.5 0 0 1-6-12Z" fill="#c7d2fe" stroke="#3730a3" strokeWidth="1.9" strokeLinejoin="round"/>
      <circle cx="18.5" cy="6.5" r="1.2" fill="#f59e0b"/>
      <circle cx="16" cy="9.5" r="0.9" fill="#f59e0b"/>
    </svg>
  ),
  dailyDelivery: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M2 7a2 2 0 0 1 2-2h10v11H2V7Z" fill="#dbeafe" stroke="#1565c0" strokeWidth="1.9" strokeLinejoin="round"/>
      <path d="M14 9h4.2l3.8 4v3h-8V9Z" fill="#bfdbfe" stroke="#1565c0" strokeWidth="1.9" strokeLinejoin="round"/>
      <circle cx="6.5" cy="17.5" r="2.3" fill="#ffffff" stroke="#0f172a" strokeWidth="1.9"/>
      <circle cx="17.5" cy="17.5" r="2.3" fill="#ffffff" stroke="#0f172a" strokeWidth="1.9"/>
      <path d="M8 8.2l1.8 1.8a2.5 2.5 0 1 1-3.6 0L8 8.2Z" fill="#38bdf8"/>
    </svg>
  ),
  monthlyBills: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3Z" fill="#ecfdf5" stroke="#0d9488" strokeWidth="1.9" strokeLinejoin="round"/>
      <path d="M8.5 8h7M8.5 11.5h7M8.5 15h4.5" stroke="#0f766e" strokeWidth="1.9" strokeLinecap="round"/>
    </svg>
  ),
  payments: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <rect x="2.5" y="5" width="19" height="14" rx="3" fill="#dcfce7" stroke="#15803d" strokeWidth="1.9"/>
      <path d="M2.5 9.5h19" stroke="#15803d" strokeWidth="2.1"/>
      <rect x="14.5" y="12.5" width="4.5" height="3" rx="1" fill="#86efac" stroke="#15803d" strokeWidth="1.5"/>
    </svg>
  ),
  marketingAds: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M4 10v4h3.5l6.5 4V6l-6.5 4H4Z" fill="#fef3c7" stroke="#d97706" strokeWidth="1.9" strokeLinejoin="round"/>
      <path d="M17.5 8.5a4.5 4.5 0 0 1 0 7" stroke="#f59e0b" strokeWidth="1.9" strokeLinecap="round"/>
      <path d="M7.5 14l1.2 4.2" stroke="#d97706" strokeWidth="1.9" strokeLinecap="round"/>
    </svg>
  ),
  auditLog: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M12 2.5 4.5 5.8v5.7c0 4.9 3.2 9.4 7.5 10.5 4.3-1.1 7.5-5.6 7.5-10.5V5.8L12 2.5Z" fill="#e0e7ff" stroke="#1d4ed8" strokeWidth="1.9" strokeLinejoin="round"/>
      <path d="m9 12 2 2 4-4" stroke="#15803d" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  ),
  coOwnerView: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <rect x="9" y="2.5" width="6" height="11" rx="3" fill="#f3e8ff" stroke="#7e22ce" strokeWidth="1.9"/>
      <path d="M5.5 10.5a6.5 6.5 0 0 0 13 0M12 17v4M8.5 21h7" stroke="#7e22ce" strokeWidth="1.9" strokeLinecap="round"/>
    </svg>
  ),
  more: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <rect x="3" y="3" width="7.5" height="7.5" rx="2" fill="#dbeafe" stroke="#1565c0" strokeWidth="1.9"/>
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="2" fill="#fde68a" stroke="#d97706" strokeWidth="1.9"/>
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2" fill="#dcfce7" stroke="#15803d" strokeWidth="1.9"/>
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" fill="#f3e8ff" stroke="#7e22ce" strokeWidth="1.9"/>
    </svg>
  )
}

const ALL_MENU = [
  ['dashboard', 'Dashboard', '📊', ['Admin', 'User']],
  ['customers', 'Customer Master', '👥', ['Admin', 'User']],
  ['morningRoute', 'Morning Route', '🌅', ['Admin', 'User']],
  ['eveningRoute', 'Evening Route', '🌆', ['Admin', 'User']],
  ['dailyDelivery', 'Daily Delivery', '🚚', ['Admin', 'User']],
  ['monthlyBills', 'Monthly Bills', '🧾', ['Admin']],
  ['payments', 'Payments', '💳', ['Admin', 'User']],
  ['marketingAds', 'Veenapusa Ads', '🧈', ['Admin']],
  ['auditLog', 'Audit Log', '🛡️', ['Admin']],
  ['coOwnerView', 'Co-Owner Telugu View', '🎙️', ['Admin']]
]

const CARDS = [
  ['customers', '👥', 'Customer Master', 'Manage customer rates & details', ['Admin', 'User']],
  ['dailyDelivery', '🚚', 'Daily Delivery', 'Morning & Evening milk entries', ['Admin', 'User']],
  ['monthlyBills', '🧾', 'Monthly Bills', 'Telugu calendar bill & finalize', ['Admin']],
  ['morningRoute', '🌅', 'Morning Route', 'Morning delivery sequence', ['Admin', 'User']],
  ['eveningRoute', '🌆', 'Evening Route', 'Evening delivery sequence', ['Admin', 'User']],
  ['payments', '💳', 'Customer Payments', 'Record payments & receipts', ['Admin', 'User']],
  ['auditLog', '🛡️', 'Security Audit Log', 'Track who updated what & when', ['Admin']]
]

const TAB_TO_PATH = {
  dashboard: '/',
  customers: '/customers',
  morningRoute: '/morning-route',
  eveningRoute: '/evening-route',
  dailyDelivery: '/delivery',
  monthlyBills: '/billing',
  payments: '/payments',
  
  marketingAds: '/ads',
  auditLog: '/audit',
  coOwnerView: '/co-owner',
}
const PATH_TO_TAB = { ...Object.fromEntries(Object.entries(TAB_TO_PATH).map(([k, v]) => [v, k])), '/reports': 'dashboard' }

export default function App() {
  try {
    localStorage.setItem("milk_auto_admin", "true");
    localStorage.setItem("role", "Admin");
  } catch (e) {}

  
  const [adminAuth, setAdminAuth] = useState(() => {
    try { return JSON.parse(safeStorage.get('mm_admin_auth') || 'null') } catch { return null }
  })
  const [showLoginModal, setShowLoginModal] = useState(false)
  const [loginForm, setLoginForm] = useState({ username: 'staff', pin: '' })
  const [loginError, setLoginError] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)

  const location = useLocation()
  const navigate = useNavigate()
  const tab = PATH_TO_TAB[location.pathname] || 'dashboard'
  const setTab = (nextTab) => {
    const targetPath = TAB_TO_PATH[nextTab] || '/'
    if (location.pathname !== targetPath) navigate(targetPath)
  }
  const [drawer, setDrawer] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [online, setOnline] = useState(true)
  const [stats, setStats] = useState({ total: 0, morning: 0, evening: 0, due: 0, pendingCount: 0 })

  useEffect(() => {
    const onAutoLogout = () => setAdminAuth(null)
    window.addEventListener('mm-admin-logout', onAutoLogout)
    return () => window.removeEventListener('mm-admin-logout', onAutoLogout)
  }, [])

  useEffect(() => {
    if (!adminAuth) return
    let active = true
    fetch(`${API_URL}/customers-summary`)
      .then(r => r.json())
      .then(data => {
        if (!active) return
        const activeList = (Array.isArray(data) ? data : []).filter(c => c.IsActive)
        let totalDue = 0
        let pendingCount = 0
        if (adminAuth.role === 'Admin') {
          const dueCustomers = activeList.filter(c => Number(c.TotalDue || 0) > 0.01)
          totalDue = dueCustomers.reduce((sum, c) => sum + Number(c.TotalDue || 0), 0)
          pendingCount = dueCustomers.length
        }
        if (!active) return
        setStats({
          total: activeList.length,
          morning: activeList.filter(c => c.MorningDelivery).length,
          evening: activeList.filter(c => c.EveningDelivery).length,
          due: totalDue,
          pendingCount
        })
        setOnline(true)
      })
      .catch(() => { if (active) setOnline(false) })
    return () => { active = false }
  }, [tab, adminAuth])

  async function handleAdminLogin(e) {
    e.preventDefault()
    setLoggingIn(true); setLoginError('')
    try {
      const res = await fetch(`${API_URL}/auth/admin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginForm)
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'Invalid Username or PIN')
      safeStorage.set('mm_admin_auth', JSON.stringify(data))
      setAdminAuth(data)
      setShowLoginModal(false)
      setTab('dashboard')
      setLoginForm({ username: 'staff', pin: '' })
    } catch (err) {
      setLoginError(err.message)
    } finally {
      setLoggingIn(false)
    }
  }

  function logoutAdmin() {
    safeStorage.remove('mm_admin_auth')
    setAdminAuth(null)
    setTab('dashboard')
  }

  if (!adminAuth) {
    return (
      <div style={{ minHeight: '100vh', background: '#f1f5f9', padding: '14px' }}>
        <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', background: '#fff', padding: '14px 20px', borderRadius: '14px', marginBottom: '16px', border: '1px solid #e2e8f0', boxShadow: '0 2px 8px rgba(15,23,42,0.04)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '26px' }}>🥛</span>
              <div>
                <strong style={{ fontSize: '17px', color: '#0f4c2e', display: 'block' }}>కో-ఓనర్ రిపోర్ట్స్ & తెలుగు వాయిస్ పోర్టల్</strong>
                <span style={{ fontSize: '12px', color: '#64748b' }}>Read-Only Financial & Payment Summary</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => { setLoginError(''); setShowLoginModal(true) }}
              style={{ padding: '9px 16px', borderRadius: '10px', border: 'none', background: 'linear-gradient(135deg, #0f172a 0%, #0b4a8c 100%)', borderBottom: '3px solid #f2c811', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
            >
              🔐 Admin / User Login
            </button>
          </div>

          <PartnerPortal />
        </div>

        {showLoginModal && (
          <div onClick={() => setShowLoginModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 9999 }}>
            <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '390px', background: '#fff', borderRadius: '20px', padding: '26px 22px', boxShadow: '0 24px 60px rgba(0,0,0,0.3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                <h3 style={{ margin: 0, color: '#0f172a' }}>🛡️ Admin / User Access</h3>
                <button type="button" onClick={() => setShowLoginModal(false)} style={{ background: '#f1f5f9', border: 'none', width: '32px', height: '32px', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}>✕</button>
              </div>
              {loginError && <div style={{ padding: '10px', background: '#fee2e2', color: '#b91c1c', borderRadius: '8px', fontSize: '13px', fontWeight: 600, marginBottom: '12px' }}>{loginError}</div>}
              <form onSubmit={handleAdminLogin} style={{ display: 'grid', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>Select Role *</label>
                  <select value={loginForm.username} onChange={e => setLoginForm({ ...loginForm, username: e.target.value })} style={{ width: '100%', padding: '11px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontWeight: 700 }}>
                    <option value="staff">User</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '5px' }}>Security PIN *</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginTop: '4px' }}>
                    {[0, 1, 2, 3].map(idx => (
                      <input
                        key={idx}
                        id={`pin-cube-${idx}`}
                        type="password"
                        inputMode="numeric"
                        maxLength={1}
                        required
                        autoFocus={idx === 0}
                        value={(loginForm.pin || '')[idx] || ''}
                        onChange={e => {
                          const digit = e.target.value.replace(/\D/g, '').slice(-1)
                          const arr = [0, 1, 2, 3].map(i => (loginForm.pin || '')[i] || '')
                          arr[idx] = digit
                          setLoginForm({ ...loginForm, pin: arr.join('') })
                          if (digit && idx < 3) {
                            const nextEl = document.getElementById(`pin-cube-${idx + 1}`)
                            if (nextEl) nextEl.focus()
                          }
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Backspace' && !((loginForm.pin || '')[idx]) && idx > 0) {
                            const prevEl = document.getElementById(`pin-cube-${idx - 1}`)
                            if (prevEl) prevEl.focus()
                          }
                        }}
                        onPaste={e => {
                          e.preventDefault()
                          const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4)
                          if (pasted) {
                            setLoginForm({ ...loginForm, pin: pasted })
                            const targetEl = document.getElementById(`pin-cube-${Math.min(pasted.length, 3)}`)
                            if (targetEl) targetEl.focus()
                          }
                        }}
                        style={{
                          width: '100%',
                          height: '56px',
                          textAlign: 'center',
                          fontSize: '24px',
                          fontWeight: 900,
                          borderRadius: '14px',
                          border: (loginForm.pin || '')[idx] ? '2px solid #0b4a8c' : '2px solid #cbd5e1',
                          background: (loginForm.pin || '')[idx] ? '#eff6ff' : '#f8fafc',
                          color: '#0f172a',
                          outline: 'none',
                          boxShadow: '0 2px 6px rgba(15, 23, 42, 0.06)'
                        }}
                      />
                    ))}
                  </div>
                </div>
                <button type="submit" disabled={loggingIn} style={{ marginTop: '4px', padding: '12px', background: '#0f766e', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 800, fontSize: '14.5px', cursor: 'pointer' }}>
                  {loggingIn ? 'Verifying...' : 'Unlock Workspace →'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    )
  }
  const role = adminAuth.role || 'User'
  const visibleMenu = ALL_MENU.filter(item => item[3].includes(role))
  const visibleCards = CARDS.filter(item => item[4].includes(role))
  const bottomTabs = role === 'Admin'
    ? [['dashboard', 'Home', '📊'], ['dailyDelivery', 'Delivery', '🚚'], ['monthlyBills', 'Bills', '🧾'], ['payments', 'Pay', '💳'], ['auditLog', 'Audit', '🛡️']]
    : [['dashboard', 'Home', '📊'], ['dailyDelivery', 'Delivery', '🚚'], ['morningRoute', 'Morning', '🌅'], ['eveningRoute', 'Evening', '🌆'], ['payments', 'Pay', '💳']]

  const go = id => { setTab(id); setDrawer(false) }
  const activeMenu = visibleMenu.find(item => item[0] === tab)
  const currentTitle = activeMenu ? activeMenu[1] : 'Dashboard'

  return (
    <div className="app-shell">

      <div className="app-main-wrapper">
        <header className="app-topbar">
          <div className="topbar-left">
            <div className="topbar-brand-pill" onClick={() => go('dashboard')} style={{ cursor: 'pointer' }}>
              <span className="topbar-brand-icon"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg></span>
              <span className="topbar-brand-name">Milk Manager</span>
            </div>
            <span className="topbar-divider">/</span>
            <h1 className="topbar-title">{currentTitle}</h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className={`topbar-conn-pill ${online ? "online" : "offline"}`}><span className="status-dot" />{online ? "Connected" : "Offline"}</span><span className="admin-badge">{role === 'Admin' ? '🛡️ Admin' : '👤 User'}</span>
            <button type="button" onClick={logoutAdmin} style={{ padding: '6px 12px', borderRadius: '20px', border: '1px solid #cbd5e1', background: '#fff', color: '#b91c1c', fontWeight: 700, fontSize: '12px', cursor: 'pointer' }}>
              Exit to Co-Owner View
            </button>
          </div>
        </header>

        <main className="app-content"><ErrorBoundary key={location.pathname} sectionName={location.pathname}>
          {!online && <div className="offline-banner">Backend offline on port 8000.</div>}
          {tab === 'dashboard' && <Reports onNavigate={go} />}
          {tab === 'customers' && <CustomerMaster />}
          {tab === 'morningRoute' && <RouteManager key="Morning" session="Morning" />}
          {tab === 'eveningRoute' && <RouteManager key="Evening" session="Evening" />}
          {tab === 'dailyDelivery' && <DeliveryEntry />}
          {tab === 'monthlyBills' && role === 'Admin' && <MonthlyBilling />}
          {tab === 'payments' && <CustomerPayments />}
          {tab === 'marketingAds' && role === 'Admin' && <MarketingAds />}
          {tab === 'auditLog' && role === 'Admin' && <AuditLog currentUser={adminAuth} />}
          {tab === 'coOwnerView' && role === 'Admin' && <PartnerPortal />}
        </ErrorBoundary></main>
      </div>

      {moreOpen && (
        <div className="more-sheet-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="more-sheet-card" onClick={e => e.stopPropagation()}>
            <div className="more-sheet-header">
              <strong>More Sections</strong>
              <button type="button" className="more-sheet-close" onClick={() => setMoreOpen(false)}>X</button>
            </div>
            <div className="more-sheet-grid">
              {visibleMenu
                .filter(([id]) => !['dashboard', 'dailyDelivery', 'payments', 'customers'].includes(id))
                .map(([id, label, icon]) => (
                  <button
                    key={id}
                    type="button"
                    className={`more-sheet-item ${tab === id ? 'active' : ''}`}
                    onClick={() => { setMoreOpen(false); go(id) }}
                  >
                    <span className="more-sheet-icon">{NAV_SVGS[id] || icon}</span>
                    <span>{label}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      <nav className="mobile-bottom-nav" aria-label="Primary 5-Tab Navigation" style={{ overflow: 'visible' }}>
        {[
          ['dashboard', 'Dashboard'],
          ['payments', 'Payments']
        ].map(([id, shortLabel]) => {
          const item = visibleMenu.find(([mId]) => mId === id)
          if (!item) return null
          return (
            <button
              key={id}
              type="button"
              className={`bottom-nav-btn ${tab === id ? 'active' : ''}`}
              onClick={() => { setMoreOpen(false); go(id) }}
            >
              <span className="bottom-nav-icon">{NAV_SVGS[id]}</span>
              <span className="bottom-nav-text">{shortLabel}</span>
            </button>
          )
        })}

        {visibleMenu.find(([mId]) => mId === 'dailyDelivery') && (
          <button
            type="button"
            onClick={() => { setMoreOpen(false); go('dailyDelivery') }}
            style={{
              position: 'relative',
              top: '-10px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '3px',
              padding: '8px 10px',
              borderRadius: '18px',
              background: 'linear-gradient(135deg, #db2777 0%, #0b4a8c 100%)',
              border: '2.5px solid #f2c811',
              boxShadow: tab === 'dailyDelivery'
                ? '0 10px 24px rgba(219, 39, 119, 0.45), 0 0 0 3px rgba(242, 200, 17, 0.35)'
                : '0 8px 18px rgba(11, 74, 140, 0.32)',
              color: '#ffffff',
              cursor: 'pointer',
              transform: tab === 'dailyDelivery' ? 'scale(1.06)' : 'scale(1)',
              transition: 'all 0.2s ease'
            }}
          >
            <span
              style={{
                background: '#ffffff',
                borderRadius: '10px',
                padding: '3px 6px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {NAV_SVGS.dailyDelivery}
            </span>
            <span style={{ fontSize: '10.5px', fontWeight: 900, color: '#f2c811', letterSpacing: '0.2px', lineHeight: 1.1 }}>
              Daily Delivery
            </span>
          </button>
        )}

        {visibleMenu.find(([mId]) => mId === 'customers') && (
          <button
            type="button"
            className={`bottom-nav-btn ${tab === 'customers' ? 'active' : ''}`}
            onClick={() => { setMoreOpen(false); go('customers') }}
          >
            <span className="bottom-nav-icon">{NAV_SVGS.customers}</span>
            <span className="bottom-nav-text">Customers</span>
          </button>
        )}

        <button
          type="button"
          className={`bottom-nav-btn ${moreOpen || !['dashboard', 'dailyDelivery', 'payments', 'customers'].includes(tab) ? 'active' : ''}`}
          onClick={() => setMoreOpen(v => !v)}
        >
          <span className="bottom-nav-icon">{NAV_SVGS.more}</span>
          <span className="bottom-nav-text">More &#9662;</span>
        </button>
      </nav>
</div>
  )
}
