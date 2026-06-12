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
    <aside className="w-60 shrink-0 bg-ink-950/60 border-r border-edge h-screen sticky top-0 flex flex-col">
      <div className="px-5 py-5 flex items-center gap-2 border-b border-edge">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-blue to-accent-violet grid place-items-center shadow-glow">
          <span className="text-ink-900 font-bold">C</span>
        </div>
        <div>
          <div className="text-bone font-semibold tracking-tight">CheckAm</div>
          <div className="text-[11px] uppercase text-ghost-soft tracking-widest">Admin Console</div>
        </div>
      </div>

      <nav className="px-2 py-3 flex-1 space-y-0.5">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2 rounded-md text-sm transition
               ${isActive
                 ? 'bg-surface text-bone border border-edge-soft shadow-panel'
                 : 'text-ghost hover:text-bone hover:bg-surface/40 border border-transparent'}`
            }
          >
            <span className="text-base w-5 text-center">{n.icon}</span>
            <span className="flex-1">{n.label}</span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-ink-700 text-ghost-soft border border-edge-soft">{n.shortcut}</kbd>
          </NavLink>
        ))}
      </nav>

      <div className="px-3 py-3 border-t border-edge">
        <div className="text-xs text-ghost mb-1">Signed in</div>
        <div className="text-sm text-bone truncate">{user?.email || '—'}</div>
        <div className="text-[11px] uppercase tracking-widest text-ghost-soft">{user?.role || ''}</div>
        <button onClick={logout} className="mt-3 w-full text-xs px-2 py-1.5 rounded bg-ink-700 hover:bg-ink-600 text-bone-soft border border-edge-soft transition">
          Sign out
        </button>
      </div>
    </aside>
  )
}
