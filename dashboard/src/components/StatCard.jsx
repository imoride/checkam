import { useEffect, useRef, useState } from 'react'

export default function StatCard({ label, value, delta, tone = 'blue', icon }) {
  const glowColor = {
    blue: 'rgba(96,165,250,0.35)', green: 'rgba(52,211,153,0.35)', red: 'rgba(248,113,113,0.35)',
    yellow: 'rgba(251,191,36,0.35)', cyan: 'rgba(34,211,238,0.35)', violet: 'rgba(167,139,250,0.35)'
  }
  const borderGlow = {
    blue: 'hover:border-accent-blue/40', green: 'hover:border-accent-green/40', red: 'hover:border-accent-red/40',
    yellow: 'hover:border-accent-yellow/40', cyan: 'hover:border-accent-cyan/40', violet: 'hover:border-accent-violet/40'
  }
  const toneText = {
    blue: 'text-accent-blue', green: 'text-accent-green', red: 'text-accent-red',
    yellow: 'text-accent-yellow', cyan: 'text-accent-cyan', violet: 'text-accent-violet'
  }
  return (
    <div
      className={`group relative bg-surface border border-edge rounded-xl p-5 overflow-hidden shadow-panel transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl ${borderGlow[tone]}`}
      style={{ '--glow': glowColor[tone] }}
    >
      <div className="absolute -top-16 -right-16 w-44 h-44 rounded-full opacity-40 blur-3xl pointer-events-none transition-opacity duration-500 group-hover:opacity-70"
        style={{ background: `radial-gradient(circle, ${glowColor[tone]}, transparent 70%)` }} />
      <div className="flex items-center justify-between text-ghost text-xs uppercase tracking-widest">
        <span>{label}</span>
        {icon && <span className={`text-lg ${toneText[tone]} drop-shadow-sm`}>{icon}</span>}
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <AnimatedNumber value={value} className="text-3xl font-semibold tracking-tight tabular-nums" />
        {delta != null && (
          <span className={`text-xs font-medium ${delta >= 0 ? 'text-accent-green' : 'text-accent-red'}`}>
            {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}%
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
    const duration = 600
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
