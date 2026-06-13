import { NavLink, useNavigate } from 'react-router-dom'
import { auth } from '../lib/api.js'

const NAV = [
  { to: '/',            label: 'Overview',    icon: '▦', shortcut: 'O' },
  { to: '/submissions', label: 'Submissions', icon: '📨', shortcut: 'S' },
  { to: '/agents',      label: 'Agents',      icon: '👤', shortcut: 'A' },
  { to: '/scammers',    label: 'Scammers',    icon: '⚠️', shortcut: 'X' },
  { to: '/seeding',     label: 'Seeding',     icon: '🌱', shortcut: 'D' },
  { to: '/health',      label: 'Health',      icon: '❤',  shortcut: 'H' }
]

export default function Sidebar() {
  const nav = useNavigate()
  const user = auth.user()
  function logout() { auth.logout(); nav('/login') }

  return (
    <aside className="w-60 shrink-0 bg-ink-950/80 backdrop-blur-sm border-r border-edge h-screen sticky top-0 flex flex-col">
      <div className="px-5 py-5 flex items-center gap-2 border-b border-edge">
        <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-accent-blue to-accent-violet grid place-items-center shadow-[0_0_20px_-4px_rgba(96,165,250,0.5)]">
          <span className="text-ink-900 font-bold text-sm">C</span>
        </div>
        <div>
          <div className="text-bone font-semibold tracking-tight">CheckAm</div>
          <div className="text-[10px] uppercase text-ghost-soft tracking-widest">Admin Console</div>
        </div>
      </div>

      <nav className="px-2 py-3 flex-1 space-y-0.5">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all duration-200
               ${isActive
                 ? 'bg-gradient-to-r from-accent-blue/10 to-accent-violet/5 text-bone border border-accent-blue/20 shadow-[0_0_12px_-4px_rgba(96,165,250,0.25)]'
                 : 'text-ghost hover:text-bone hover:bg-surface/60 border border-transparent hover:border-edge-soft'}`
            }
          >
            <span className="text-base w-5 text-center">{n.icon}</span>
            <span className="flex-1">{n.label}</span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-ink-700/60 text-ghost-soft border border-edge-soft">{n.shortcut}</kbd>
          </NavLink>
        ))}
      </nav>

      <div className="px-3 py-3 border-t border-edge">
        <div className="text-[10px] uppercase tracking-widest text-ghost-soft mb-1">Signed in</div>
        <div className="text-sm text-bone truncate">{user?.email || '—'}</div>
        <div className="text-[11px] uppercase tracking-widest text-accent-blue/70 font-medium">{user?.role || ''}</div>
        <button onClick={logout} className="mt-3 w-full text-xs px-2 py-1.5 rounded-lg bg-ink-700/50 hover:bg-ink-600 text-bone-soft border border-edge-soft transition-all duration-200 hover:border-accent-red/30 hover:text-accent-red/80">
          Sign out
        </button>
      </div>
    </aside>
  )
}
