import { NavLink, useNavigate } from 'react-router-dom'
import { auth } from '../lib/api.js'

const NAV = [
  { to: '/',            label: 'Overview',    icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0h4', shortcut: 'O' },
  { to: '/submissions', label: 'Submissions', icon: 'M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4', shortcut: 'S' },
  { to: '/agents',      label: 'Agents',      icon: 'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z', shortcut: 'A' },
  { to: '/scammers',    label: 'Scammers',    icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z', shortcut: 'X' },
  { to: '/seeding',     label: 'Seeding',     icon: 'M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4', shortcut: 'D' },
  { to: '/health',      label: 'Health',      icon: 'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z', shortcut: 'H' }
]

export default function Sidebar() {
  const nav = useNavigate()
  const user = auth.user()
  function logout() { auth.logout(); nav('/login') }

  return (
    <aside className="w-60 shrink-0 bg-surface/80 backdrop-blur-md border-r border-edge h-screen sticky top-0 flex flex-col transition-colors duration-300">
      <div className="px-5 py-5 flex items-center gap-3 border-b border-edge">
        <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-accent-blue to-accent-violet grid place-items-center shadow-[0_0_20px_-4px_rgba(96,165,250,0.5)]">
          <span className="text-white font-bold text-sm">C</span>
        </div>
        <div>
          <div className="text-bone font-bold tracking-tight">CheckAm</div>
          <div className="text-[10px] uppercase text-ghost-soft tracking-widest">Admin Console</div>
        </div>
      </div>

      <nav className="px-2 py-4 flex-1 space-y-1">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-200
               ${isActive
                 ? 'bg-gradient-to-r from-accent-blue/10 to-accent-violet/5 text-bone border border-accent-blue/20 shadow-[0_0_12px_-4px_rgba(96,165,250,0.3)] font-medium'
                 : 'text-ghost hover:text-bone hover:bg-surface-hover border border-transparent hover:border-edge-soft'}`
            }
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-70">
              <path d={n.icon} />
            </svg>
            <span className="flex-1">{n.label}</span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-ink-700/60 text-ghost-soft border border-edge-soft font-mono">{n.shortcut}</kbd>
          </NavLink>
        ))}
      </nav>

      <div className="px-3 py-4 border-t border-edge">
        <div className="text-[10px] uppercase tracking-widest text-ghost-soft mb-1 font-medium">Signed in</div>
        <div className="text-sm text-bone font-medium truncate">{user?.email || '---'}</div>
        <div className="text-[11px] uppercase tracking-widest text-accent-blue/70 font-semibold mt-0.5">{user?.role || ''}</div>
        <button onClick={logout} className="mt-3 w-full text-xs px-3 py-2 rounded-lg bg-ink-700/50 hover:bg-accent-red/10 text-bone-soft border border-edge-soft transition-all duration-200 hover:border-accent-red/30 hover:text-accent-red">
          Sign out
        </button>
      </div>
    </aside>
  )
}
