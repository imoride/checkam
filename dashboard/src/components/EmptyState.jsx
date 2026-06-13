const ICONS = {
  shield: (
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" className="text-ghost-soft">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  inbox: (
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" className="text-ghost-soft">
      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  users: (
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" className="text-ghost-soft">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="7" r="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  search: (
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" className="text-ghost-soft">
      <circle cx="11" cy="11" r="8" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  seedling: (
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" className="text-ghost-soft">
      <path d="M12 22V8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 12c0-4.4 3.1-8 7-8s7 3.6 7 8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 20c0-3.3 4-6 9-6s9 2.7 9 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function EmptyState({ icon = 'inbox', title, message, cta, onAction }) {
  return (
    <div className="py-16 text-center animate-fade-in">
      <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-ink-700/40 border border-edge-soft mb-5">
        {ICONS[icon] || ICONS.inbox}
      </div>
      <div className="text-bone font-semibold text-lg mb-2">{title}</div>
      <div className="text-sm text-ghost max-w-md mx-auto leading-relaxed">{message}</div>
      {cta && (
        <button
          onClick={onAction}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-accent-blue to-accent-violet text-white text-sm font-medium shadow-glow hover:shadow-[0_0_32px_-6px_rgba(96,165,250,0.6)] transition-all duration-300 hover:-translate-y-0.5"
        >
          {cta}
        </button>
      )}
    </div>
  )
}
