import { useEffect, useState } from 'react'
import Layout, { Card, Pill } from '../components/Layout.jsx'
import { api } from '../lib/api.js'

export default function Scammers() {
  const [data, setData] = useState(null)
  const [page, setPage] = useState(1)
  const [err, setErr] = useState('')

  useEffect(() => {
    api(`/admin/scammers?page=${page}&limit=25`)
      .then(setData)
      .catch((e) => setErr(e.message))
  }, [page])

  return (
    <Layout title="Scammer Registry" subtitle="Voice-fingerprinted scammers reported by CheckAm users.">
      {err && <div className="mb-4 text-sm text-accent-red bg-accent-red/5 border border-accent-red/20 rounded-lg px-4 py-2">⚠ {err}</div>}

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-6">
        <MiniStat label="Total scammers" value={data?.total ?? '—'} tone="red" />
        <MiniStat label="Total incidents" value={data?.rows?.reduce((s, r) => s + (r.total_reports || 0), 0) ?? '—'} tone="yellow" />
        <MiniStat label="Tracked losses" value={naira(data?.rows?.reduce((s, r) => s + (r.total_losses || 0), 0))} tone="violet" />
      </div>

      <Card title={`Registry (${data?.total ?? 0})`} subtitle="Each entry is a unique voice fingerprint">
        {!data || data.rows.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <div className="overflow-x-auto -mx-5">
              <table className="w-full text-sm">
                <thead className="text-[11px] uppercase tracking-widest text-ghost">
                  <tr>
                    <th className="text-left px-5 py-2 font-medium">#</th>
                    <th className="text-left px-5 py-2 font-medium">First reported</th>
                    <th className="text-left px-5 py-2 font-medium">Reports</th>
                    <th className="text-left px-5 py-2 font-medium">Losses</th>
                    <th className="text-left px-5 py-2 font-medium">Areas</th>
                    <th className="text-left px-5 py-2 font-medium">Phones</th>
                  </tr>
                </thead>
                <tbody className="text-bone-soft">
                  {data.rows.map((r, i) => (
                    <tr key={r.id} className="border-t border-edge-soft hover:bg-accent-red/[0.03] transition-colors duration-200">
                      <td className="px-5 py-2.5 tabular-nums text-ghost">{(page - 1) * 25 + i + 1}</td>
                      <td className="px-5 py-2.5 tabular-nums">{fmtDate(r.first_reported_at || r.created_at)}</td>
                      <td className="px-5 py-2.5"><Pill tone="red">{r.total_reports || 0}</Pill></td>
                      <td className="px-5 py-2.5 tabular-nums">{naira(r.total_losses)}</td>
                      <td className="px-5 py-2.5 text-xs text-ghost">
                        {[...new Set((r.incidents || []).map((inc) => inc.area).filter(Boolean))].join(', ') || '—'}
                      </td>
                      <td className="px-5 py-2.5 text-xs font-mono text-ghost">
                        {[...new Set((r.incidents || []).map((inc) => inc.reported_phone).filter(Boolean))].slice(0, 2).join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.pages > 1 && (
              <div className="flex items-center justify-between mt-4 text-xs text-ghost">
                <button disabled={page <= 1} onClick={() => setPage(page - 1)}
                  className="px-3 py-1.5 rounded-lg bg-ink-700 border border-edge-soft hover:bg-ink-600 disabled:opacity-30 transition">
                  Prev
                </button>
                <span>Page {page} of {data.pages}</span>
                <button disabled={page >= data.pages} onClick={() => setPage(page + 1)}
                  className="px-3 py-1.5 rounded-lg bg-ink-700 border border-edge-soft hover:bg-ink-600 disabled:opacity-30 transition">
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </Card>
    </Layout>
  )
}

function EmptyState() {
  return (
    <div className="py-12 text-center">
      <div className="text-4xl mb-3 opacity-40">🛡️</div>
      <div className="text-bone font-medium mb-1">No scammers reported yet</div>
      <div className="text-sm text-ghost max-w-sm mx-auto">
        When users report a scammer via WhatsApp, their voice fingerprint is stored here.
        Each entry represents a unique voice that was matched across reports.
      </div>
    </div>
  )
}

function MiniStat({ label, value, tone }) {
  const border = { red: 'border-accent-red/20', yellow: 'border-accent-yellow/20', violet: 'border-accent-violet/20' }
  return (
    <div className={`bg-surface rounded-xl p-4 border ${border[tone] || 'border-edge'} shadow-panel`}>
      <div className="text-[10px] uppercase tracking-widest text-ghost-soft">{label}</div>
      <div className="text-2xl font-semibold tabular-nums mt-1">{value}</div>
    </div>
  )
}

function naira(n) { return n ? `₦${Math.round(n).toLocaleString('en-NG')}` : '₦0' }
function fmtDate(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
}
