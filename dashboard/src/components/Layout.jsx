import Sidebar from './Sidebar.jsx'
import NotificationBell from './NotificationBell.jsx'
import { useTheme } from '../context/ThemeContext.jsx'

export default function Layout({ children, title, subtitle, actions }) {
  const { theme, toggle } = useTheme()

  return (
    <div className="min-h-screen flex noise-overlay">
      <Sidebar />
      <main className="flex-1 px-8 py-6 relative z-10">
        <header className="flex items-end justify-between mb-8">
          <div className="animate-fade-in">
            <h1 className="text-2xl font-bold tracking-tight text-bone">{title}</h1>
            {subtitle && <p className="text-sm text-ghost mt-1">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-2">
            {actions && <div className="flex items-center gap-2">{actions}</div>}
            <NotificationBell />
            <button
              onClick={toggle}
              className="p-2 rounded-lg hover:bg-surface-hover transition-colors duration-200 border border-transparent hover:border-edge-soft"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-ghost hover:text-accent-yellow transition-colors">
                  <circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-ghost hover:text-accent-blue transition-colors">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>
          </div>
        </header>
        <div className="page-enter">{children}</div>
      </main>
    </div>
  )
}

export function Card({ children, className = '', title, subtitle, action }) {
  return (
    <section className={`group bg-surface border border-edge rounded-xl shadow-panel transition-all duration-300 hover:border-edge-soft hover:shadow-xl hover:-translate-y-0.5 ${className}`}>
      {(title || action) && (
        <header className="px-5 py-3.5 border-b border-edge-soft flex items-center justify-between">
          <div>
            {title && <h3 className="text-sm font-semibold text-bone">{title}</h3>}
            {subtitle && <p className="text-xs text-ghost mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  )
}

export function Pill({ tone = 'neutral', children }) {
  const tones = {
    neutral: 'bg-ink-700 text-bone-soft border-edge-soft',
    green:   'bg-accent-green/10 text-accent-green border-accent-green/30 shadow-[0_0_8px_-2px_rgba(52,211,153,0.3)]',
    red:     'bg-accent-red/10 text-accent-red border-accent-red/30 shadow-[0_0_8px_-2px_rgba(248,113,113,0.3)]',
    yellow:  'bg-accent-yellow/10 text-accent-yellow border-accent-yellow/30 shadow-[0_0_8px_-2px_rgba(251,191,36,0.3)]',
    cyan:    'bg-accent-cyan/10 text-accent-cyan border-accent-cyan/30 shadow-[0_0_8px_-2px_rgba(34,211,238,0.3)]',
    violet:  'bg-accent-violet/10 text-accent-violet border-accent-violet/30 shadow-[0_0_8px_-2px_rgba(167,139,250,0.3)]',
    blue:    'bg-accent-blue/10 text-accent-blue border-accent-blue/30 shadow-[0_0_8px_-2px_rgba(96,165,250,0.3)]'
  }
  return <span className={`inline-flex items-center text-[11px] uppercase tracking-wider px-2.5 py-0.5 rounded-md border font-medium ${tones[tone] || tones.neutral}`}>{children}</span>
}
