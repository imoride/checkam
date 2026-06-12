import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { auth } from '../lib/api.js'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [stage, setStage] = useState('credentials')
  const [challenge, setChallenge] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const nav = useNavigate()

  async function submitCredentials(e) {
    e.preventDefault(); setError(''); setLoading(true)
    try {
      const res = await auth.login(email, password)
      if (res.requires_totp) { setChallenge(res.challenge); setStage('totp') }
      else { auth.setSession(res); nav('/') }
    } catch (err) {
      setError(humanError(err.message))
    } finally { setLoading(false) }
  }
  async function submitTotp(e) {
    e.preventDefault(); setError(''); setLoading(true)
    try {
      const res = await auth.verifyTotp(challenge, code)
      auth.setSession(res); nav('/')
    } catch (err) {
      setError(humanError(err.message))
    } finally { setLoading(false) }
  }
  function humanError(code) {
    return {
      invalid_credentials: 'Invalid email or password.',
      locked: 'Too many failed attempts. Try again in 15 minutes.',
      invalid_totp: 'Wrong code. Check your authenticator and try again.',
      invalid_challenge: 'Session expired — please log in again.'
    }[code] || 'Something went wrong.'
  }

  return (
    <div className="min-h-screen grid place-items-center bg-grid">
      <div className="w-full max-w-sm bg-surface border border-edge rounded-2xl p-8 shadow-panel">
        <div className="flex items-center gap-3 mb-7">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-accent-blue to-accent-violet grid place-items-center shadow-glow">
            <span className="text-ink-900 font-bold">C</span>
          </div>
          <div>
            <div className="text-lg font-semibold tracking-tight">CheckAm</div>
            <div className="text-[11px] uppercase tracking-widest text-ghost">Admin Console</div>
          </div>
        </div>

        {stage === 'credentials' ? (
          <form onSubmit={submitCredentials} className="space-y-3">
            <Field label="Email">
              <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-ink-700 border border-edge-soft rounded-md px-3 py-2 text-sm focus:outline-none focus:border-accent-blue" />
            </Field>
            <Field label="Password">
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-ink-700 border border-edge-soft rounded-md px-3 py-2 text-sm focus:outline-none focus:border-accent-blue" />
            </Field>
            {error && <p className="text-xs text-accent-red">{error}</p>}
            <button disabled={loading} className="w-full mt-1 px-3 py-2 rounded-md bg-accent-blue text-ink-900 font-medium text-sm hover:brightness-110 transition disabled:opacity-50">
              {loading ? 'Signing in…' : 'Continue'}
            </button>
            <Link to="/forgot-password" className="block text-center text-xs text-ghost hover:text-bone">Forgot password?</Link>
          </form>
        ) : (
          <form onSubmit={submitTotp} className="space-y-3">
            <p className="text-xs text-ghost">Enter the 6-digit code from your authenticator app, or one of your backup codes.</p>
            <Field label="Code">
              <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} maxLength={16}
                className="w-full bg-ink-700 border border-edge-soft rounded-md px-3 py-2 text-sm font-mono tracking-widest focus:outline-none focus:border-accent-blue" />
            </Field>
            {error && <p className="text-xs text-accent-red">{error}</p>}
            <button disabled={loading} className="w-full px-3 py-2 rounded-md bg-accent-blue text-ink-900 font-medium text-sm hover:brightness-110 transition disabled:opacity-50">
              {loading ? 'Verifying…' : 'Verify'}
            </button>
            <button type="button" onClick={() => setStage('credentials')} className="w-full text-xs text-ghost hover:text-bone">
              ← back
            </button>
          </form>
        )}

        <p className="mt-6 text-[11px] uppercase tracking-widest text-ghost-soft text-center">
          CheckAm v0.3 — Internal use only
        </p>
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
