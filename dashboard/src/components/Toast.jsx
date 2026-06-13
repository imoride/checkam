import { useEffect, useState } from 'react'

const toastQueue = []
let toastListener = null

export function showToast(msg) {
  const t = { id: Date.now(), ...msg }
  if (toastListener) toastListener(t)
}

export default function ToastContainer() {
  const [toasts, setToasts] = useState([])

  useEffect(() => {
    toastListener = (t) => {
      setToasts((prev) => [...prev, t])
      setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== t.id)), 5000)
    }
    return () => { toastListener = null }
  }, [])

  if (!toasts.length) return null

  const toneColors = {
    info: 'border-accent-blue/40 bg-accent-blue/10',
    success: 'border-accent-green/40 bg-accent-green/10',
    warning: 'border-accent-yellow/40 bg-accent-yellow/10',
    error: 'border-accent-red/40 bg-accent-red/10'
  }

  return (
    <div className="toast-container">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`animate-toast-in rounded-xl border px-4 py-3 shadow-lg backdrop-blur-md max-w-sm ${toneColors[t.tone] || toneColors.info}`}
        >
          <div className="text-sm font-medium text-bone">{t.title}</div>
          {t.detail && <div className="text-xs text-bone-soft mt-0.5">{t.detail}</div>}
        </div>
      ))}
    </div>
  )
}
