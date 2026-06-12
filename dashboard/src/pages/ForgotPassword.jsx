import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api.js'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      await api('/admin/auth/forgot-password', { method: 'POST', body: { email } })
      setSent(true)
    } catch (err) {
      setError('Something went wrong — please try again.')
    } finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen grid place-items-center bg-grid">
      <div className="w-full max-w-sm bg-surface border border-edge rounded-2xl p-8 shadow-panel">
        <Logo />
        {sent ? (
          <div className="text-center space-y-3">
            <p className="text-bone">📧 Check your email</p>
            <p className="text-sm text-ghost">If that address is registered we've sent a reset link. It expires in 30 minutes.</p>
            <Link to="/login" className="block mt-4 text-xs text-accent-blue hover:underline">← back to login</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <p className="text-sm text-ghost mb-3">Enter your admin email — we'll send you a reset link.</p>
            <label className="block">
              <span className="block text-[11px] uppercase tracking-widest text-ghost mb-1">Email</span>
              <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-ink-700 border border-edge-soft rounded-md px-3 py-2 text-sm focus:outline-none focus:border-accent-blue" />
            </label>
            {error && <p className="text-xs text-accent-red">{error}</p>}
            <button disabled={busy} className="w-full mt-1 px-3 py-2 rounded-md bg-accent-blue text-ink-900 font-medium text-sm hover:brightness-110 disabled:opacity-50">
              {busy ? 'Sending…' : 'Send reset link'}
            </button>
            <Link to="/login" className="block text-center text-xs text-ghost hover:text-bone">← back to login</Link>
          </form>
        )}
      </div>
    </div>
  )
}

function Logo() {
  return (
    <div className="flex items-center gap-3 mb-7">
      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-accent-blue to-accent-violet grid place-items-center shadow-glow">
        <span className="text-ink-900 font-bold">C</span>
      </div>
      <div>
        <div className="text-lg font-semibold tracking-tight">CheckAm</div>
        <div className="text-[11px] uppercase tracking-widest text-ghost">Reset password</div>
      </div>
    </div>
  )
}
