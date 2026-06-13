export default function RingChart({ segments = [], size = 180, stroke = 18, centerLabel, centerValue }) {
  const total = segments.reduce((s, x) => s + (x.value || 0), 0) || 1
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  let offset = 0

  return (
    <div className="flex items-center gap-6">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="rotate-[-90deg] drop-shadow-[0_0_12px_rgba(96,165,250,0.15)]">
        <defs>
          {segments.map((seg, i) => (
            <filter key={`glow-${i}`} id={`ring-glow-${i}`}>
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          ))}
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#1f2737" strokeWidth={stroke} fill="none" />
        {segments.map((seg, i) => {
          const len = (seg.value / total) * c
          const dash = `${len} ${c - len}`
          const el = (
            <circle
              key={i}
              cx={size / 2} cy={size / 2} r={r}
              stroke={seg.color || '#60a5fa'}
              strokeWidth={stroke}
              strokeDasharray={dash}
              strokeDashoffset={-offset}
              fill="none"
              strokeLinecap="butt"
              filter={`url(#ring-glow-${i})`}
              className="transition-all duration-500"
            />
          )
          offset += len
          return el
        })}
      </svg>
      <div className="space-y-2">
        <div className="text-3xl font-semibold tabular-nums">{centerValue ?? total}</div>
        <div className="text-xs uppercase tracking-widest text-ghost">{centerLabel || 'Total'}</div>
        <ul className="space-y-1.5 mt-3">
          {segments.map((s, i) => (
            <li key={i} className="flex items-center gap-2 text-xs group/legend">
              <span className="inline-block w-2.5 h-2.5 rounded-sm shadow-sm" style={{ background: s.color, boxShadow: `0 0 6px ${s.color}40` }} />
              <span className="text-bone-soft flex-1">{s.label}</span>
              <span className="tabular-nums text-ghost font-medium">{s.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
