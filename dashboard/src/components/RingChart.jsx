// Donut ring chart, pure SVG, no chart lib.
// Pass segments = [{ label, value, color }]. Center shows total or a custom label.
export default function RingChart({ segments = [], size = 180, stroke = 18, centerLabel, centerValue }) {
  const total = segments.reduce((s, x) => s + (x.value || 0), 0) || 1
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  let offset = 0

  return (
    <div className="flex items-center gap-6">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="rotate-[-90deg]">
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
            />
          )
          offset += len
          return el
        })}
        <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central"
          className="rotate-90 origin-center fill-bone font-semibold" style={{ transform: 'rotate(90deg)', transformOrigin: 'center' }}>
        </text>
      </svg>
      <div className="space-y-2">
        <div className="text-3xl font-semibold tabular-nums">{centerValue ?? total}</div>
        <div className="text-xs uppercase tracking-widest text-ghost">{centerLabel || 'Total'}</div>
        <ul className="space-y-1 mt-3">
          {segments.map((s, i) => (
            <li key={i} className="flex items-center gap-2 text-xs">
              <span className="inline-block w-2 h-2 rounded-sm" style={{ background: s.color }} />
              <span className="text-bone-soft flex-1">{s.label}</span>
              <span className="tabular-nums text-ghost">{s.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
