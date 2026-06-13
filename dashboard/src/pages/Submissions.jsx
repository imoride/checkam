import { useEffect, useState } from 'react'
import Layout, { Card, Pill } from '../components/Layout.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { SkeletonTable } from '../components/Skeleton.jsx'
import { api } from '../lib/api.js'

export default function Submissions() {
  const [rows, setRows] = useState([])
  const [verdict, setVerdict] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      const q = new URLSearchParams({ page, limit: 25 })
      if (verdict) q.set('verdict', verdict)
      try {
        const r = await api(`/admin/submissions?${q}`)
        if (!cancelled) { setRows(r.rows); setTotal(r.total); setLoading(false) }
      } catch { if (!cancelled) setLoading(false) }
    }
    load()
    return () => { cancelled = true }
  }, [verdict, page])

  return (
    <Layout
      title="Submissions"
      subtitle={`${total.toLocaleString('en-NG')} total events`}
      actions={
        <select
          value={verdict}
          onChange={(e) => { setPage(1); setVerdict(e.target.value) }}
          className="bg-surface border border-edge-soft rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent-blue transition-colors"
        >
          <option value="">All verdicts</option>
          <option>CONFIRMED_MATCH</option>
          <option>MULTI_CANDIDATE</option>
          <option>WEAK_SIGNAL</option>
          <option>NEW_LISTING</option>
          <option>KNOWN_SCAMMER</option>
        </select>
      }
    >
      <Card>
        {loading ? (
          <SkeletonTable rows={8} cols={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon="inbox"
            title="No submissions yet"
            message="Send a listing through WhatsApp to see it analysed here. Each submission runs through 10 forensic extractors."
          />
        ) : (
          <>
            <div className="overflow-x-auto -mx-5">
              <table className="w-full text-sm">
                <thead className="text-[11px] uppercase tracking-widest text-ghost">
                  <tr>
                    <th className="text-left px-5 py-2.5 font-medium">Time</th>
                    <th className="text-left px-5 py-2.5 font-medium">Verdict</th>
                    <th className="text-left px-5 py-2.5 font-medium">Confidence</th>
                    <th className="text-left px-5 py-2.5 font-medium">Type</th>
                    <th className="text-left px-5 py-2.5 font-medium">Platform</th>
                    <th className="text-left px-5 py-2.5 font-medium">Paid</th>
                  </tr>
                </thead>
                <tbody className="text-bone-soft">
                  {rows.map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => setSelected(r.id)}
                      className="border-t border-edge-soft hover:bg-surface-hover cursor-pointer transition-colors duration-150"
                    >
                      <td className="px-5 py-3 text-ghost tabular-nums">{new Date(r.created_at).toLocaleString('en-NG')}</td>
                      <td className="px-5 py-3"><Pill tone={verdictTone(r.verdict_type)}>{r.verdict_type || '---'}</Pill></td>
                      <td className="px-5 py-3 tabular-nums">{r.match_confidence ?? '---'}</td>
                      <td className="px-5 py-3">{r.message_type}</td>
                      <td className="px-5 py-3">{r.source_platform || '---'}</td>
                      <td className="px-5 py-3">{r.paid_unlock ? <Pill tone="green">PAID</Pill> : <Pill>free</Pill>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between mt-5 pt-3 border-t border-edge-soft text-xs text-ghost">
              <span className="font-medium">Page {page}</span>
              <div className="space-x-2">
                <button onClick={() => setPage((p) => Math.max(1, p - 1))} className="px-4 py-2 bg-ink-700 border border-edge-soft rounded-lg hover:bg-ink-600 transition-all duration-200">prev</button>
                <button onClick={() => setPage((p) => p + 1)} className="px-4 py-2 bg-ink-700 border border-edge-soft rounded-lg hover:bg-ink-600 transition-all duration-200">next</button>
              </div>
            </div>
          </>
        )}
      </Card>

      {selected && <DetailDrawer id={selected} onClose={() => setSelected(null)} />}
    </Layout>
  )
}

function DetailDrawer({ id, onClose }) {
  const [data, setData] = useState(null)
  useEffect(() => { api(`/admin/submissions/${id}`).then(setData).catch(() => setData({ error: true })) }, [id])
  return (
    <div className="fixed inset-0 z-30 flex">
      <div onClick={onClose} className="flex-1 bg-ink-950/60 backdrop-blur-sm" />
      <aside className="w-[480px] max-w-full bg-surface border-l border-edge p-6 overflow-y-auto animate-slide-in">
        <div className="flex items-center justify-between mb-6">
          <h3 className="font-semibold text-bone">Submission detail</h3>
          <button onClick={onClose} className="text-ghost hover:text-bone transition-colors p-1">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        {!data ? <div className="text-sm text-ghost">Loading...</div> : data.error ? <div className="text-sm text-accent-red">Failed to load.</div> : (
          <div className="space-y-5 text-sm">
            <Section title="Submission">
              <KV k="ID" v={data.submission.id} mono />
              <KV k="Verdict" v={data.submission.verdict_type} />
              <KV k="Confidence" v={data.submission.match_confidence ?? '---'} />
              <KV k="Platform" v={data.submission.source_platform || '---'} />
              <KV k="Paid" v={data.submission.paid_unlock ? 'yes' : 'no'} />
              <KV k="Created" v={new Date(data.submission.created_at).toLocaleString('en-NG')} />
            </Section>
            <Section title={`Forensic signals (${data.forensic_signals.length})`}>
              {data.forensic_signals.map((s) => (
                <KV key={s.id} k={s.signal_type} v={`conf ${s.confidence ?? '?'}`} />
              ))}
            </Section>
            <Section title={`Image fingerprints (${data.image_fingerprints.length})`}>
              {data.image_fingerprints.map((f) => <KV key={f.id} k="phash" v={f.phash} mono />)}
            </Section>
            <Section title={`Voice embeddings (${data.voice_embeddings.length})`}>
              {data.voice_embeddings.map((v) => <KV key={v.id} k={`${v.duration_seconds ?? '?'}s`} v={`SNR ${v.snr ?? '?'}`} />)}
            </Section>
          </div>
        )}
      </aside>
    </div>
  )
}

function Section({ title, children }) {
  return (
    <div>
      <h4 className="text-[11px] uppercase tracking-widest text-ghost-soft mb-2 font-medium">{title}</h4>
      <div className="bg-ink-700/40 border border-edge-soft rounded-lg p-3.5 space-y-1.5">{children}</div>
    </div>
  )
}
function KV({ k, v, mono }) {
  return (
    <div className="flex items-start justify-between gap-3 text-xs">
      <span className="text-ghost">{k}</span>
      <span className={mono ? 'font-mono text-bone break-all text-right' : 'text-bone text-right'}>{v}</span>
    </div>
  )
}
function verdictTone(v) {
  return { CONFIRMED_MATCH: 'green', MULTI_CANDIDATE: 'blue', WEAK_SIGNAL: 'yellow', NEW_LISTING: 'violet', KNOWN_SCAMMER: 'red' }[v] || 'neutral'
}
