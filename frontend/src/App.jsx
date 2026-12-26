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
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>
    </svg>
  ),
  customers: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
    </svg>
  ),
  morningRoute: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M2 12h2"/><path d="M16 12a4 4 0 0 0-8 0"/><path d="M2 16h20"/><path d="M5 20h14"/>
    </svg>
  ),
  eveningRoute: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/><path d="M19 3v4"/><path d="M21 5h-4"/>
    </svg>
  ),
  dailyDelivery: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>
    </svg>
  ),
  monthlyBills: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M8 7h8"/><path d="M8 11h8"/><path d="M8 15h5"/>
    </svg>
  ),
  payments: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="10" y2="15"/>
    </svg>
  ),
  marketingAds: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>
    </svg>
  ),
  auditLog: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>
    </svg>
  ),
  coOwnerView: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>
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
              style={{ padding: '9px 16px', borderRadius: '10px', border: 'none', background: '#0f4c2e', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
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
                <h3 style={{ margin: 0, color: '#0f3d28' }}>🛡️ Admin / User Access</h3>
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
                  <input required type="password" inputMode="numeric" placeholder="Enter PIN" value={loginForm.pin} onChange={e => setLoginForm({ ...loginForm, pin: e.target.value })} style={{ width: '100%', padding: '12px', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '16px', letterSpacing: '3px' }} />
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
          {tab === 'dashboard' && (
            <div className="dashboard-container">
              <div className="welcome-hero-card">
                <div>
                  <h2>Milk Delivery Management</h2>
                  <p>Signed in as <strong>{role}</strong> • All updates are recorded with timestamp.</p>
                </div>
                <button className="hero-primary-btn" onClick={() => go('dailyDelivery')}>{NAV_SVGS.dailyDelivery}<span>Start Daily Delivery</span></button>
              </div>
              <div className="kpi-grid">
                <div className="kpi-card" role="button" tabIndex={0} onClick={() => go('customers')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (() => go('customers'))(); } }}><span className="kpi-label">Active Customers</span><strong className="kpi-value">{stats.total}</strong></div>
                <div className="kpi-card" role="button" tabIndex={0} onClick={() => go('morningRoute')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (() => go('morningRoute'))(); } }}><span className="kpi-label">Morning Route</span><strong className="kpi-value">{stats.morning}</strong></div>
                <div className="kpi-card" role="button" tabIndex={0} onClick={() => go('eveningRoute')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (() => go('eveningRoute'))(); } }}><span className="kpi-label">Evening Route</span><strong className="kpi-value">{stats.evening}</strong></div>
                {role === 'Admin' && (
                  <div className="kpi-card highlight" role="button" tabIndex={0} onClick={() => go('payments')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (() => go('payments'))(); } }}>
                    <span className="kpi-label">Outstanding ({stats.pendingCount} Customers)</span>
                    <strong className="kpi-value">₹{stats.due.toLocaleString('en-IN')}</strong>
                  </div>
                )}
              </div>
              <Reports />
            </div>
          )}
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

      <nav className="mobile-bottom-nav" aria-label="Primary Tab Navigation">
        {visibleMenu.map(([id, label, icon]) => (
          <button key={id} type="button" className={`bottom-nav-btn ${tab === id ? 'active' : ''}`} onClick={() => go(id)}>
            <span className="bottom-nav-icon">{NAV_SVGS[id] || icon}</span>
            <span className="bottom-nav-text">{label}</span>
          </button>
        ))}
      </nav>
</div>
  )
}
