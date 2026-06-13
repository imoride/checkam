import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useNotifications } from '../context/NotificationContext.jsx'

export default function NotificationBell() {
  const { notifications, unread, markAllRead, dismiss } = useNotifications()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const nav = useNavigate()

  useEffect(() => {
    function close(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-lg hover:bg-surface-hover transition-colors duration-200 border border-transparent hover:border-edge-soft"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-ghost hover:text-bone transition-colors">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {unread > 0 && (
          <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-accent-red animate-pulse-dot shadow-[0_0_6px_rgba(248,113,113,0.6)]" />
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-12 w-80 rounded-xl border border-edge bg-surface shadow-2xl z-50 animate-fade-in overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-edge-soft">
            <span className="text-sm font-medium text-bone">Notifications</span>
            {unread > 0 && (
              <button onClick={markAllRead} className="text-[11px] text-accent-blue hover:text-accent-cyan transition-colors">
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="py-8 text-center text-sm text-ghost">No notifications yet</div>
            ) : (
              notifications.slice(0, 15).map((n) => (
                <button
                  key={n.id}
                  onClick={() => { if (n.route) nav(n.route); setOpen(false) }}
                  className={`w-full text-left px-4 py-3 border-b border-edge-soft/50 hover:bg-surface-hover transition-colors duration-150 ${!n.read ? 'bg-accent-blue/[0.03]' : ''}`}
                >
                  <div className="flex items-start gap-2">
                    {!n.read && <span className="mt-1.5 w-2 h-2 rounded-full bg-accent-blue shrink-0" />}
                    <div className={!n.read ? '' : 'pl-4'}>
                      <div className="text-sm text-bone">{n.title}</div>
                      <div className="text-xs text-ghost mt-0.5">{n.detail}</div>
                      <div className="text-[10px] text-ghost-soft mt-1">{timeAgo(n.time)}</div>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function timeAgo(iso) {
  if (!iso) return ''
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}
