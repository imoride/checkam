import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { auth } from '../lib/api.js'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const nav = useNavigate()

  async function submitCredentials(e) {
    e.preventDefault(); setError(''); setLoading(true)
    try {
      const res = await auth.login(email, password)
      if (res.requires_totp) {
        setError('2FA is disabled during build -- contact support.')
        return
      }
      auth.setSession(res)
      nav('/')
    } catch (err) {
      setError(humanError(err.message))
    } finally { setLoading(false) }
  }

  function humanError(code) {
    return {
      invalid_credentials: 'Invalid email or password.',
      locked: 'Too many failed attempts. Try again in 15 minutes.',
      invalid_totp: 'Wrong code. Check your authenticator and try again.',
      invalid_challenge: 'Session expired -- please log in again.'
    }[code] || 'Something went wrong.'
  }

  return (
    <div className="min-h-screen grid place-items-center bg-grid noise-overlay">
      <div className="w-full max-w-sm bg-surface border border-edge rounded-2xl p-8 shadow-panel relative z-10 animate-fade-in">
        <div className="flex items-center gap-3 mb-8">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-accent-blue to-accent-violet grid place-items-center shadow-glow">
            <span className="text-white font-bold">C</span>
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-bone">CheckAm</div>
            <div className="text-[11px] uppercase tracking-widest text-ghost">Admin Console</div>
          </div>
        </div>

        <form onSubmit={submitCredentials} className="space-y-4">
          <Field label="Email">
            <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-ink-800 border border-edge-soft rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-accent-blue transition-colors text-bone placeholder:text-ghost-soft" />
          </Field>
          <Field label="Password">
            <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-ink-800 border border-edge-soft rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-accent-blue transition-colors text-bone" />
          </Field>
          {error && <p className="text-xs text-accent-red animate-fade-in">{error}</p>}
          <button disabled={loading} className="w-full mt-2 px-3 py-2.5 rounded-lg bg-gradient-to-r from-accent-blue to-accent-violet text-white font-semibold text-sm hover:shadow-glow transition-all duration-300 disabled:opacity-50 hover:-translate-y-0.5">
            {loading ? 'Signing in...' : 'Continue'}
          </button>
          <Link to="/forgot-password" className="block text-center text-xs text-ghost hover:text-accent-blue transition-colors">Forgot password?</Link>
        </form>

        <p className="mt-8 text-[11px] uppercase tracking-widest text-ghost-soft text-center">
          CheckAm v0.3 -- Internal use only
        </p>
      </div>
    </div>
  )
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-[11px] uppercase tracking-widest text-ghost mb-1.5 font-medium">{label}</span>
      {children}
    </label>
  )
}
