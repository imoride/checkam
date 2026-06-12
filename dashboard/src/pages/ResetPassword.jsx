import { useState } from 'react'
import { Link, useSearchParams, useNavigate } from 'react-router-dom'
import { api } from '../lib/api.js'

export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const nav = useNavigate()
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function submit(e) {
    e.preventDefault(); setError('')
    if (pw.length < 12) return setError('Password must be at least 12 characters.')
    if (pw !== confirm) return setError("Passwords don't match.")
    setBusy(true)
    try {
      await api('/admin/auth/reset-password', { method: 'POST', body: { token, new_password: pw } })
      setDone(true)
      setTimeout(() => nav('/login'), 2000)
    } catch (err) {
      setError(humanError(err.message))
    } finally { setBusy(false) }
  }
  function humanError(code) {
    return {
      invalid_token: 'This reset link is invalid.',
      token_used:    'This reset link has already been used.',
      token_expired: 'This reset link expired. Request a new one.',
      invalid_input: 'Password must be at least 12 characters.'
    }[code] || 'Something went wrong.'
  }

  if (!token) {
    return (
      <Shell title="Invalid link">
        <p className="text-sm text-ghost">No reset token in the URL.</p>
        <Link to="/forgot-password" className="block mt-4 text-xs text-accent-blue hover:underline">Request a new reset link →</Link>
      </Shell>
    )
  }

  return (
    <Shell title="Set new password">
      {done ? (
        <div className="text-center">
          <p className="text-accent-green">✅ Password updated.</p>
          <p className="text-xs text-ghost mt-2">Redirecting to login…</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Field label="New password">
            <input type="password" required autoFocus value={pw} onChange={(e) => setPw(e.target.value)} minLength={12}
              className="w-full bg-ink-700 border border-edge-soft rounded-md px-3 py-2 text-sm focus:outline-none focus:border-accent-blue" />
          </Field>
          <Field label="Confirm password">
            <input type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={12}
              className="w-full bg-ink-700 border border-edge-soft rounded-md px-3 py-2 text-sm focus:outline-none focus:border-accent-blue" />
          </Field>
          <p className="text-[11px] text-ghost-soft">Minimum 12 characters. Use a passphrase you can remember.</p>
          {error && <p className="text-xs text-accent-red">{error}</p>}
          <button disabled={busy} className="w-full mt-1 px-3 py-2 rounded-md bg-accent-blue text-ink-900 font-medium text-sm hover:brightness-110 disabled:opacity-50">
            {busy ? 'Updating…' : 'Update password'}
          </button>
        </form>
      )}
    </Shell>
  )
}

function Shell({ title, children }) {
  return (
    <div className="min-h-screen grid place-items-center bg-grid">
      <div className="w-full max-w-sm bg-surface border border-edge rounded-2xl p-8 shadow-panel">
        <div className="flex items-center gap-3 mb-7">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-accent-blue to-accent-violet grid place-items-center shadow-glow">
            <span className="text-ink-900 font-bold">C</span>
          </div>
          <div>
            <div className="text-lg font-semibold tracking-tight">CheckAm</div>
            <div className="text-[11px] uppercase tracking-widest text-ghost">{title}</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}
function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-[11px] uppercase tracking-widest text-ghost mb-1">{label}</span>
      {children}
    </label>
  )
}
