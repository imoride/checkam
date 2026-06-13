import { useEffect, useRef, useState } from 'react'

const ICONS = {
  users: <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" strokeLinecap="round" strokeLinejoin="round" />,
  inbox: <><polyline points="22 12 16 12 14 15 10 15 8 12 2 12" strokeLinecap="round" strokeLinejoin="round" /><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" strokeLinecap="round" strokeLinejoin="round" /></>,
  unlock: <><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" strokeLinecap="round" strokeLinejoin="round" /></>,
  alert: <><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></>
}

export default function StatCard({ label, value, delta, tone = 'blue', icon }) {
  const glowRgba = {
    blue: 'rgba(96,165,250,0.35)', green: 'rgba(52,211,153,0.35)', red: 'rgba(248,113,113,0.35)',
    yellow: 'rgba(251,191,36,0.35)', cyan: 'rgba(34,211,238,0.35)', violet: 'rgba(167,139,250,0.35)'
  }
  const borderGlow = {
    blue: 'hover:border-accent-blue/40', green: 'hover:border-accent-green/40', red: 'hover:border-accent-red/40',
    yellow: 'hover:border-accent-yellow/40', cyan: 'hover:border-accent-cyan/40', violet: 'hover:border-accent-violet/40'
  }
  const iconColor = {
    blue: 'text-accent-blue', green: 'text-accent-green', red: 'text-accent-red',
    yellow: 'text-accent-yellow', cyan: 'text-accent-cyan', violet: 'text-accent-violet'
  }

  return (
    <div
      className={`group relative bg-surface border border-edge rounded-xl p-5 overflow-hidden shadow-panel transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${borderGlow[tone]} animate-fade-in`}
      style={{ '--glow': glowRgba[tone] }}
    >
      <div className="absolute -top-16 -right-16 w-44 h-44 rounded-full opacity-30 blur-3xl pointer-events-none transition-opacity duration-500 group-hover:opacity-60"
        style={{ background: `radial-gradient(circle, ${glowRgba[tone]}, transparent 70%)` }} />
      <div className="flex items-center justify-between text-ghost text-xs uppercase tracking-widest mb-3">
        <span className="font-medium">{label}</span>
        {icon && ICONS[icon] && (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={`${iconColor[tone]} drop-shadow-sm opacity-70`}>
            {ICONS[icon]}
          </svg>
        )}
      </div>
      <div className="flex items-baseline gap-2">
        <AnimatedNumber value={value} className="text-3xl font-bold tracking-tight tabular-nums text-bone" />
        {delta != null && (
          <span className={`text-xs font-medium ${delta >= 0 ? 'text-accent-green' : 'text-accent-red'}`}>
            {delta >= 0 ? '+' : ''}{Math.abs(delta)}%
          </span>
        )}
      </div>
    </div>
  )
}

function AnimatedNumber({ value, className }) {
  const [display, setDisplay] = useState(value)
  const prev = useRef(value)
  useEffect(() => {
    const from = typeof prev.current === 'number' ? prev.current : parseNum(prev.current)
    const to = typeof value === 'number' ? value : parseNum(value)
    prev.current = value
    if (isNaN(from) || isNaN(to) || from === to) { setDisplay(value); return }
    let start
    const duration = 1000
    function tick(ts) {
      if (!start) start = ts
      const p = Math.min((ts - start) / duration, 1)
      const eased = 1 - Math.pow(1 - p, 3)
      setDisplay(Math.round(from + (to - from) * eased).toLocaleString('en-NG'))
      if (p < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, [value])
  return <span className={className}>{display}</span>
}

function parseNum(v) {
  if (v == null) return 0
  return Number(String(v).replace(/[^0-9.-]/g, '')) || 0
}
