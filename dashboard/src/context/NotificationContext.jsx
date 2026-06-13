import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'

const NotificationContext = createContext({ notifications: [], unread: 0, markAllRead: () => {}, dismiss: () => {} })

export function NotificationProvider({ children }) {
  const [notifications, setNotifications] = useState([])
  const seenRef = useRef(new Set())
  const lastCheckRef = useRef(null)

  const poll = useCallback(async () => {
    try {
      const [subs, stats] = await Promise.all([
        api('/admin/submissions?limit=5'),
        api('/admin/stats/overview')
      ])
      const now = Date.now()
      const newNotifs = []

      for (const s of (subs.rows || [])) {
        const key = `sub-${s.id}`
        const age = now - new Date(s.created_at).getTime()
        if (age < 120_000 && !seenRef.current.has(key)) {
          seenRef.current.add(key)
          newNotifs.push({
            id: key,
            type: 'submission',
            title: 'New submission',
            detail: `${s.verdict_type || 'PENDING'} — ${s.source_platform || 'WhatsApp'}`,
            time: s.created_at,
            read: false,
            route: '/submissions'
          })
        }
      }

      if (newNotifs.length) {
        setNotifications((prev) => [...newNotifs, ...prev].slice(0, 50))
      }
    } catch {}
  }, [])

  useEffect(() => {
    poll()
    const t = setInterval(poll, 30_000)
    return () => clearInterval(t)
  }, [poll])

  const markAllRead = () => setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
  const dismiss = (id) => setNotifications((prev) => prev.filter((n) => n.id !== id))
  const unread = notifications.filter((n) => !n.read).length

  return (
    <NotificationContext.Provider value={{ notifications, unread, markAllRead, dismiss }}>
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  return useContext(NotificationContext)
}
