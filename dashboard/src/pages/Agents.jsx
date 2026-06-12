import { useEffect, useState } from 'react'
import Layout, { Card, Pill } from '../components/Layout.jsx'
import { api } from '../lib/api.js'

export default function Agents() {
  const [rows, setRows] = useState([])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [total, setTotal] = useState(0)

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      if (status) params.set('status', status)
      const r = await api(`/admin/agents?${params}`)
      if (!cancelled) { setRows(r.rows); setTotal(r.total) }
    }, 200)
    return () => { cancelled = true; clearTimeout(t) }
  }, [q, status])

  return (
    <Layout
      title="Agents"
      subtitle={`${total.toLocaleString('en-NG')} tracked`}
      actions={
        <>
          <input
            value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Search name or handle…"
            className="bg-ink-700 border border-edge-soft rounded-md px-3 py-1.5 text-sm w-56 focus:outline-none focus:border-accent-blue"
          />
          <select value={status} onChange={(e) => setStatus(e.target.value)}
            className="bg-ink-700 border border-edge-soft rounded-md px-2 py-1.5 text-sm focus:outline-none focus:border-accent-blue">
            <option value="">All statuses</option>
            <option>unverified</option><option>verified</option><option>flagged</option><option>scammer</option>
          </select>
        </>
      }
    >
      <Card>
        <table className="w-full text-sm">
          <thead className="text-[11px] uppercase tracking-widest text-ghost">
            <tr>
              <th className="text-left py-2">Name</th>
              <th className="text-left py-2">Handle</th>
              <th className="text-left py-2">Platform</th>
              <th className="text-left py-2">Trust</th>
              <th className="text-left py-2">Status</th>
              <th className="text-left py-2">First seen</th>
            </tr>
          </thead>
          <tbody className="text-bone-soft">
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-edge-soft hover:bg-surface-hover">
                <td className="py-2">{r.display_name || '—'}</td>
                <td className="py-2 text-ghost">{r.primary_handle || '—'}</td>
                <td className="py-2">{r.primary_platform || '—'}</td>
                <td className="py-2 tabular-nums">
                  <span className={trustClass(r.trust_score)}>{r.trust_score ?? '—'}</span>
                </td>
                <td className="py-2"><Pill tone={statusTone(r.status)}>{r.status}</Pill></td>
                <td className="py-2 text-ghost tabular-nums">
                  {r.first_seen_at ? new Date(r.first_seen_at).toLocaleDateString('en-NG') : '—'}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan="6" className="py-12 text-center text-ghost">No agents match.</td></tr>
            )}
          </tbody>
        </table>
      </Card>
    </Layout>
  )
}

function trustClass(score) {
  if (score == null) return ''
  if (score >= 80) return 'text-accent-green'
  if (score >= 50) return 'text-accent-yellow'
  return 'text-accent-red'
}
function statusTone(s) {
  return { verified: 'green', unverified: 'neutral', flagged: 'yellow', scammer: 'red' }[s] || 'neutral'
}
