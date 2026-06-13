import { useEffect, useState } from 'react'
import Layout, { Card, Pill } from '../components/Layout.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { SkeletonCard, SkeletonTable } from '../components/Skeleton.jsx'
import { api } from '../lib/api.js'

export default function Scammers() {
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    api(`/admin/scammers?page=${page}&limit=25`)
      .then((d) => { setData(d); setLoading(false) })
      .catch((e) => { setErr(e.message); setLoading(false) })
  }, [page])

  return (
    <Layout title="Scammer Registry" subtitle="Voice-fingerprinted scammers reported by CheckAm users.">
      {err && (
        <div className="mb-6 text-sm text-accent-red bg-accent-red/5 border border-accent-red/20 rounded-xl px-5 py-3 animate-fade-in flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0">
            <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          {err}
        </div>
      )}

      {loading ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-5 mb-6">
            {[1,2,3].map((i) => <SkeletonCard key={i} />)}
          </div>
          <Card title="Registry"><SkeletonTable rows={6} cols={5} /></Card>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-5 mb-6">
            <MiniStat label="Total scammers" value={data?.total ?? 0} tone="red" />
            <MiniStat label="Total incidents" value={data?.rows?.reduce((s, r) => s + (r.total_reports || 0), 0) ?? 0} tone="yellow" />
            <MiniStat label="Tracked losses" value={naira(data?.rows?.reduce((s, r) => s + (r.total_losses_naira || 0), 0))} tone="violet" />
          </div>

          <Card title={`Registry (${data?.total ?? 0})`} subtitle="Each entry is a unique voice fingerprint">
            {!data || data.rows.length === 0 ? (
              <EmptyState
                icon="shield"
                title="No scammers reported yet"
                message="When users report a scammer via WhatsApp, their voice fingerprint is stored here. Each entry represents a unique voice that was matched across reports."
              />
            ) : (
              <>
                <div className="overflow-x-auto -mx-5">
                  <table className="w-full text-sm">
                    <thead className="text-[11px] uppercase tracking-widest text-ghost">
                      <tr>
                        <th className="text-left px-5 py-2.5 font-medium">#</th>
                        <th className="text-left px-5 py-2.5 font-medium">First reported</th>
                        <th className="text-left px-5 py-2.5 font-medium">Reports</th>
                        <th className="text-left px-5 py-2.5 font-medium">Losses</th>
                        <th className="text-left px-5 py-2.5 font-medium">Areas</th>
                        <th className="text-left px-5 py-2.5 font-medium">Phones</th>
                      </tr>
                    </thead>
                    <tbody className="text-bone-soft">
                      {data.rows.map((r, i) => (
                        <tr key={r.id} className="border-t border-edge-soft hover:bg-accent-red/[0.03] transition-colors duration-200">
                          <td className="px-5 py-3 tabular-nums text-ghost">{(page - 1) * 25 + i + 1}</td>
                          <td className="px-5 py-3 tabular-nums">{fmtDate(r.created_at)}</td>
                          <td className="px-5 py-3"><Pill tone="red">{r.total_reports || 0}</Pill></td>
                          <td className="px-5 py-3 tabular-nums">{naira(r.total_losses_naira)}</td>
                          <td className="px-5 py-3 text-xs text-ghost">
                            {[...new Set((r.incidents || []).map((inc) => inc.area).filter(Boolean))].join(', ') || '---'}
                          </td>
                          <td className="px-5 py-3 text-xs font-mono text-ghost">
                            {[...new Set((r.incidents || []).map((inc) => inc.reported_phone).filter(Boolean))].slice(0, 2).join(', ') || '---'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data.pages > 1 && (
                  <div className="flex items-center justify-between mt-5 text-xs text-ghost">
                    <button disabled={page <= 1} onClick={() => setPage(page - 1)}
                      className="px-4 py-2 rounded-lg bg-ink-700 border border-edge-soft hover:bg-ink-600 disabled:opacity-30 transition-all duration-200">
                      Prev
                    </button>
                    <span className="font-medium">Page {page} of {data.pages}</span>
                    <button disabled={page >= data.pages} onClick={() => setPage(page + 1)}
                      className="px-4 py-2 rounded-lg bg-ink-700 border border-edge-soft hover:bg-ink-600 disabled:opacity-30 transition-all duration-200">
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </Card>
        </>
      )}
    </Layout>
  )
}

function MiniStat({ label, value, tone }) {
  const border = { red: 'border-accent-red/20', yellow: 'border-accent-yellow/20', violet: 'border-accent-violet/20' }
  const glow = { red: 'rgba(248,113,113,0.25)', yellow: 'rgba(251,191,36,0.25)', violet: 'rgba(167,139,250,0.25)' }
  return (
    <div className={`relative overflow-hidden bg-surface rounded-xl p-5 border ${border[tone] || 'border-edge'} shadow-panel transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl animate-fade-in`}>
      <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full opacity-30 blur-3xl pointer-events-none"
        style={{ background: `radial-gradient(circle, ${glow[tone]}, transparent 70%)` }} />
      <div className="text-[10px] uppercase tracking-widest text-ghost-soft font-medium">{label}</div>
      <div className="text-2xl font-bold tabular-nums mt-1.5 text-bone">{value}</div>
    </div>
  )
}

function naira(n) { return n ? `₦${Math.round(n).toLocaleString('en-NG')}` : '₦0' }
function fmtDate(iso) {
  if (!iso) return '---'
  return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
}
