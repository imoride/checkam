const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:3000'

const TOKENS = {
  get access() { return localStorage.getItem('checkam_access') },
  set access(v) { v ? localStorage.setItem('checkam_access', v) : localStorage.removeItem('checkam_access') },
  get refresh() { return localStorage.getItem('checkam_refresh') },
  set refresh(v) { v ? localStorage.setItem('checkam_refresh', v) : localStorage.removeItem('checkam_refresh') },
  clear() { localStorage.removeItem('checkam_access'); localStorage.removeItem('checkam_refresh'); localStorage.removeItem('checkam_user') }
}

async function refresh() {
  if (!TOKENS.refresh) throw new Error('no_refresh')
  const res = await fetch(`${API_BASE}/admin/auth/refresh`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: TOKENS.refresh })
  })
  if (!res.ok) { TOKENS.clear(); throw new Error('refresh_failed') }
  const json = await res.json()
  TOKENS.access = json.access_token
  TOKENS.refresh = json.refresh_token
  return json.access_token
}

export async function api(path, { method = 'GET', body, _retried } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (TOKENS.access) headers.Authorization = `Bearer ${TOKENS.access}`
  const res = await fetch(`${API_BASE}${path}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined
  })
  if (res.status === 401 && !_retried && TOKENS.refresh) {
    try { await refresh(); return api(path, { method, body, _retried: true }) } catch { /* fall through */ }
  }
  if (!res.ok) {
    let detail
    try { detail = await res.json() } catch { detail = { error: res.statusText } }
    const err = new Error(detail.error || `http_${res.status}`)
    err.status = res.status; err.detail = detail
    throw err
  }
  return res.json()
}

export const auth = {
  async login(email, password) {
    return api('/admin/auth/login', { method: 'POST', body: { email, password } })
  },
  async verifyTotp(challenge, totp_code) {
    return api('/admin/auth/verify-2fa', { method: 'POST', body: { challenge, totp_code } })
  },
  setSession(payload) {
    if (payload.access_token) TOKENS.access = payload.access_token
    if (payload.refresh_token) TOKENS.refresh = payload.refresh_token
    if (payload.user) localStorage.setItem('checkam_user', JSON.stringify(payload.user))
  },
  user() { try { return JSON.parse(localStorage.getItem('checkam_user') || 'null') } catch { return null } },
  isAuthed() { return !!TOKENS.access },
  logout() { TOKENS.clear() }
}

export { API_BASE, TOKENS }
