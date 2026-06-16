import { useEffect, useRef } from 'react'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import { auth } from '../lib/api.js'

/* Icon set ported from the CheckAm Dashboard design (Lucide-style strokes). */
const I = {
  overview: <><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></>,
  submissions: <><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></>,
  agents: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
  scammers: <><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/></>,
  heatmap: <><path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/></>,
  listings: <><line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></>,
  search: <><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/></>,
  seeding: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></>,
  health: <path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>,
  settings: <><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></>
}

const NAV = [
  { group: 'Monitor', items: [
    { to: '/', label: 'Overview', icon: 'overview' },
    { to: '/submissions', label: 'Submissions', icon: 'submissions', countKey: 'submissions' },
    { to: '/agents', label: 'Agents', icon: 'agents', countKey: 'agents' },
    { to: '/scammers', label: 'Scammer Registry', icon: 'scammers', countKey: 'scammers', alert: true }
  ]},
  { group: 'Intelligence', items: [
    { to: '/heatmap', label: 'Area Heat Map', icon: 'heatmap' },
    { to: '/listings', label: 'Listing Status', icon: 'listings' },
    { to: '/search', label: 'Search Analytics', icon: 'search' }
  ]},
  { group: 'Operate', items: [
    { to: '/seeding', label: 'Seeding', icon: 'seeding' },
    { to: '/health', label: 'Health', icon: 'health' },
    { to: '/settings', label: 'Settings', icon: 'settings' }
  ]}
]

function NavIcon({ name, filled }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      {I[name]}
    </svg>
  )
}

export default function ForensicShell({ title, subtitle, crumb, actions, counts = {}, children }) {
  const navigate = useNavigate()
  const loc = useLocation()
  const user = auth.user()
  const initials = (user?.email || 'SK').slice(0, 2).toUpperCase()

  // ⌘K focuses nothing yet — surfaced as a visual affordance + routes to submissions search.
  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        navigate('/submissions')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  function logout() { auth.logout(); navigate('/login') }

  function fmtCount(v) {
    if (v == null) return null
    return v >= 1000 ? v.toLocaleString('en-NG') : String(v)
  }

  return (
    <div className="fx fx-grain">
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2 4 5v6c0 5 3.4 8.5 8 11 4.6-2.5 8-6 8-11V5z"/><path d="m9 12 2 2 4-4"/></svg>
            </div>
            <div>
              <div className="brand-name">Check<b>Am</b></div>
              <div className="brand-sub">Forensic Intel</div>
            </div>
          </div>

          <nav className="nav">
            {NAV.map((section) => (
              <div key={section.group}>
                <div className="nav-label">{section.group}</div>
                {section.items.map((it) => {
                  const count = it.countKey ? fmtCount(counts[it.countKey]) : null
                  return (
                    <NavLink
                      key={it.to}
                      to={it.to}
                      end={it.to === '/'}
                      className={({ isActive }) => `nav-item${isActive ? ' active' : ''}${it.alert ? ' has-alert' : ''}`}
                    >
                      <NavIcon name={it.icon} />
                      <span>{it.label}</span>
                      {count != null && <span className="nav-count">{count}</span>}
                    </NavLink>
                  )
                })}
              </div>
            ))}
          </nav>

          <div className="sidebar-foot">
            <div className="avatar">{initials}</div>
            <div className="who">
              <b>{user?.email ? user.email.split('@')[0] : 'Admin'}</b>
              <span>{user?.role ? `${user.role} · Admin` : 'Founder · Admin'}</span>
            </div>
            <button className="gear" title="Sign out" onClick={logout}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>
            </button>
          </div>
        </aside>

        <main className="main">
          <div className="topbar">
            <div className="crumb">
              <span>CheckAm</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 18 6-6-6-6"/></svg>
              <b>{crumb || title}</b>
            </div>

            <button className="cmdk" onClick={() => navigate('/submissions')}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <span>Search URL, agent, phone…</span>
              <span className="kbd">⌘K</span>
            </button>

            <div className="live-pill"><span className="live-dot"></span> LIVE</div>

            <button className="topbar-btn" title="Notifications">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/></svg>
              <span className="bell-dot"></span>
            </button>
          </div>

          <div className="content">
            <div className="content-inner">
              <div className="page-head">
                <div>
                  <div className="page-title">{title}</div>
                  {subtitle && <div className="page-sub">{subtitle}</div>}
                </div>
                {actions}
              </div>
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
