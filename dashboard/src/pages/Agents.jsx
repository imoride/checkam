import { useEffect, useState } from 'react'
import Layout, { Card, Pill } from '../components/Layout.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { SkeletonTable } from '../components/Skeleton.jsx'
import { api } from '../lib/api.js'

export default function Agents() {
  const [rows, setRows] = useState([])
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const t = setTimeout(async () => {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      if (status) params.set('status', status)
      try {
        const r = await api(`/admin/agents?${params}`)
        if (!cancelled) { setRows(r.rows); setTotal(r.total); setLoading(false) }
      } catch { if (!cancelled) setLoading(false) }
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
            placeholder="Search name or handle..."
            className="bg-surface border border-edge-soft rounded-lg px-3 py-2 text-sm w-56 focus:outline-none focus:border-accent-blue transition-colors text-bone placeholder:text-ghost-soft"
          />
          <select value={status} onChange={(e) => setStatus(e.target.value)}
            className="bg-surface border border-edge-soft rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent-blue transition-colors">
            <option value="">All statuses</option>
            <option>unverified</option><option>verified</option><option>flagged</option><option>scammer</option>
          </select>
        </>
      }
    >
      <Card>
        {loading ? (
          <SkeletonTable rows={8} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon="users"
            title="No agents match"
            message="Agents are property listers tracked by CheckAm's forensic network. They appear here as submissions are analysed."
          />
        ) : (
          <div className="overflow-x-auto -mx-5">
            <table className="w-full text-sm">
              <thead className="text-[11px] uppercase tracking-widest text-ghost">
                <tr>
                  <th className="text-left px-5 py-2.5 font-medium">Name</th>
                  <th className="text-left px-5 py-2.5 font-medium">Handle</th>
                  <th className="text-left px-5 py-2.5 font-medium">Platform</th>
                  <th className="text-left px-5 py-2.5 font-medium">Trust</th>
                  <th className="text-left px-5 py-2.5 font-medium">Status</th>
                  <th className="text-left px-5 py-2.5 font-medium">First seen</th>
                </tr>
              </thead>
              <tbody className="text-bone-soft">
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-edge-soft hover:bg-surface-hover transition-colors duration-150">
                    <td className="px-5 py-3">{r.display_name || '---'}</td>
                    <td className="px-5 py-3 text-ghost">{r.primary_handle || '---'}</td>
                    <td className="px-5 py-3">{r.primary_platform || '---'}</td>
                    <td className="px-5 py-3 tabular-nums">
                      <span className={trustClass(r.trust_score)}>{r.trust_score ?? '---'}</span>
                    </td>
                    <td className="px-5 py-3"><Pill tone={statusTone(r.status)}>{r.status}</Pill></td>
                    <td className="px-5 py-3 text-ghost tabular-nums">
                      {r.first_seen_at ? new Date(r.first_seen_at).toLocaleDateString('en-NG') : '---'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Layout>
  )
}

function trustClass(score) {
  if (score == null) return ''
  if (score >= 80) return 'text-accent-green font-semibold'
  if (score >= 50) return 'text-accent-yellow font-semibold'
  return 'text-accent-red font-semibold'
}
function statusTone(s) {
  return { verified: 'green', unverified: 'neutral', flagged: 'yellow', scammer: 'red' }[s] || 'neutral'
}
