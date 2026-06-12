export default function StatCard({ label, value, delta, tone = 'blue', icon }) {
  const toneRing = {
    blue:   'from-accent-blue/30 to-transparent',
    green:  'from-accent-green/30 to-transparent',
    red:    'from-accent-red/30 to-transparent',
    yellow: 'from-accent-yellow/30 to-transparent',
    cyan:   'from-accent-cyan/30 to-transparent',
    violet: 'from-accent-violet/30 to-transparent'
  }
  const toneText = {
    blue: 'text-accent-blue', green: 'text-accent-green', red: 'text-accent-red',
    yellow: 'text-accent-yellow', cyan: 'text-accent-cyan', violet: 'text-accent-violet'
  }
  return (
    <div className="relative bg-surface border border-edge rounded-xl p-5 overflow-hidden shadow-panel">
      <div className={`absolute -top-12 -right-12 w-40 h-40 rounded-full bg-gradient-radial ${toneRing[tone]} blur-2xl opacity-60 pointer-events-none`} />
      <div className="flex items-center justify-between text-ghost text-xs uppercase tracking-widest">
        <span>{label}</span>
        {icon && <span className={`text-base ${toneText[tone]}`}>{icon}</span>}
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-3xl font-semibold tracking-tight tabular-nums">{value}</span>
        {delta != null && (
          <span className={`text-xs ${delta >= 0 ? 'text-accent-green' : 'text-accent-red'}`}>
            {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}%
          </span>
        )}
      </div>
    </div>
  )
}
