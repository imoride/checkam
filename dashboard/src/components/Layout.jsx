import Sidebar from './Sidebar.jsx'

export default function Layout({ children, title, subtitle, actions }) {
  return (
    <div className="min-h-screen flex">
      <Sidebar />
      <main className="flex-1 px-8 py-6">
        <header className="flex items-end justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            {subtitle && <p className="text-sm text-ghost mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
        {children}
      </main>
    </div>
  )
}

export function Card({ children, className = '', title, subtitle, action }) {
  return (
    <section className={`bg-surface border border-edge rounded-xl shadow-panel ${className}`}>
      {(title || action) && (
        <header className="px-5 py-3 border-b border-edge-soft flex items-center justify-between">
          <div>
            {title && <h3 className="text-sm font-medium text-bone">{title}</h3>}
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
    green:   'bg-accent-green/10 text-accent-green border-accent-green/30',
    red:     'bg-accent-red/10 text-accent-red border-accent-red/30',
    yellow:  'bg-accent-yellow/10 text-accent-yellow border-accent-yellow/30',
    cyan:    'bg-accent-cyan/10 text-accent-cyan border-accent-cyan/30',
    violet:  'bg-accent-violet/10 text-accent-violet border-accent-violet/30',
    blue:    'bg-accent-blue/10 text-accent-blue border-accent-blue/30'
  }
  return <span className={`inline-flex items-center text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-md border ${tones[tone] || tones.neutral}`}>{children}</span>
}
