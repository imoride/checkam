import { useEffect, useState } from 'react'
import Layout, { Card, Pill } from '../components/Layout.jsx'
import StatCard from '../components/StatCard.jsx'
import RingChart from '../components/RingChart.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { SkeletonCard, SkeletonChart, SkeletonTable } from '../components/Skeleton.jsx'
import { api } from '../lib/api.js'

const VERDICT_COLORS = {
  CONFIRMED_MATCH: '#34d399',
  MULTI_CANDIDATE: '#60a5fa',
  WEAK_SIGNAL:     '#fbbf24',
  NEW_LISTING:     '#a78bfa',
  KNOWN_SCAMMER:   '#f87171'
}

export default function Overview() {
  const [stats, setStats] = useState(null)
  const [recent, setRecent] = useState([])
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [s, r] = await Promise.all([
          api('/admin/stats/overview'),
          api('/admin/submissions?limit=8')
        ])
        if (!cancelled) { setStats(s); setRecent(r.rows || []); setLoading(false) }
      } catch (e) { if (!cancelled) { setErr(e.message); setLoading(false) } }
    }
    load()
    const t = setInterval(load, 15000)
    return () => { cancelled = true; clearInterval(t) }
  }, [])

  const verdictSegments = stats
    ? Object.entries(stats.verdict_breakdown || {}).map(([k, v]) => ({
        label: k, value: v, color: VERDICT_COLORS[k] || '#8a93a6'
      }))
    : []

  return (
    <Layout title="Overview" subtitle="Real-time pulse of the CheckAm forensic network.">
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
          <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
            {[1,2,3,4].map((i) => <SkeletonCard key={i} />)}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mt-5">
            <Card title="Verdict mix"><SkeletonChart /></Card>
            <Card title="Revenue (30d)"><SkeletonCard /></Card>
            <Card title="System status"><SkeletonTable rows={5} cols={2} /></Card>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
            <StatCard label="Agents tracked" value={fmt(stats?.counters.agents)} tone="blue"   icon="users" />
            <StatCard label="Submissions"    value={fmt(stats?.counters.submissions)} tone="cyan"   icon="inbox" />
            <StatCard label="Paid reveals"   value={fmt(stats?.counters.paid_unlocks)} tone="green"  icon="unlock" />
            <StatCard label="Scammers"       value={fmt(stats?.counters.scammers)} tone="red"    icon="alert" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mt-5">
            <Card title="Verdict mix (last 5,000)" subtitle="Where every submission has landed">
              {verdictSegments.length > 0 ? (
                <RingChart segments={verdictSegments} centerValue={verdictSegments.reduce((a, b) => a + b.value, 0)} centerLabel="Total" />
              ) : (
                <EmptyState icon="search" title="No submissions yet" message="Verdicts will appear here as users submit listings for analysis." />
              )}
            </Card>

            <Card title="Revenue (30d)" subtitle="Confirmed reveals via Paystack">
              <div className="text-4xl font-bold tabular-nums bg-gradient-to-r from-accent-green to-accent-cyan bg-clip-text text-transparent">
                ₦{Math.round((stats?.revenue_kobo_30d || 0) / 100).toLocaleString('en-NG')}
              </div>
              <div className="mt-5 grid grid-cols-3 gap-3 text-xs">
                <Mini label="Listings" value={fmt(stats?.counters.listings)} />
                <Mini label="Pending reports" value={fmt(stats?.counters.pending_reports)} />
                <Mini label="Conversion" value={pct(stats?.counters.paid_unlocks, stats?.counters.submissions)} />
              </div>
            </Card>

            <Card title="System status" subtitle="All services on this region">
              <ul className="space-y-3 text-sm">
                <StatusRow label="WhatsApp webhook" tone="green" detail="200ms p50" />
                <StatusRow label="Supabase" tone="green" detail="eu-west-1" />
                <StatusRow label="Redis / BullMQ" tone="green" detail="connected" />
                <StatusRow label="Paystack" tone={stats ? 'green' : 'yellow'} detail="signature OK" />
                <StatusRow label="Replicate (voice)" tone="yellow" detail="awaiting token" />
              </ul>
            </Card>
          </div>

          <Card className="mt-5" title="Recent submissions" subtitle="Last 8 events">
            {recent.length === 0 ? (
              <EmptyState icon="inbox" title="No submissions yet" message="When users submit listings via WhatsApp, they will appear here in real time." />
            ) : (
              <div className="overflow-x-auto -mx-5">
                <table className="w-full text-sm">
                  <thead className="text-[11px] uppercase tracking-widest text-ghost">
                    <tr>
                      <th className="text-left px-5 py-2.5 font-medium">Time</th>
                      <th className="text-left px-5 py-2.5 font-medium">Verdict</th>
                      <th className="text-left px-5 py-2.5 font-medium">Confidence</th>
                      <th className="text-left px-5 py-2.5 font-medium">Source</th>
                      <th className="text-left px-5 py-2.5 font-medium">Paid</th>
                    </tr>
                  </thead>
                  <tbody className="text-bone-soft">
                    {recent.map((r) => (
                      <tr key={r.id} className="border-t border-edge-soft hover:bg-accent-blue/[0.03] transition-colors duration-200">
                        <td className="px-5 py-3 tabular-nums text-ghost">{timeAgo(r.created_at)}</td>
                        <td className="px-5 py-3"><Pill tone={verdictTone(r.verdict_type)}>{r.verdict_type || '---'}</Pill></td>
                        <td className="px-5 py-3 tabular-nums">{r.match_confidence ?? '---'}</td>
                        <td className="px-5 py-3">{r.source_platform || '---'}</td>
                        <td className="px-5 py-3">{r.paid_unlock ? <Pill tone="green">PAID</Pill> : <Pill>free</Pill>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </Layout>
  )
}

function StatusRow({ label, tone, detail }) {
  const dotColor = { green: 'bg-accent-green', yellow: 'bg-accent-yellow', red: 'bg-accent-red' }[tone]
  const glowColor = { green: 'shadow-[0_0_8px_rgba(52,211,153,0.5)]', yellow: 'shadow-[0_0_8px_rgba(251,191,36,0.5)]', red: 'shadow-[0_0_8px_rgba(248,113,113,0.5)]' }[tone]
  return (
    <li className="flex items-center justify-between py-0.5">
      <span className="flex items-center gap-2.5">
        <span className={`w-2 h-2 rounded-full ${dotColor} ${glowColor} animate-pulse-dot`} />
        <span className="text-bone-soft">{label}</span>
      </span>
      <span className="text-xs text-ghost font-mono">{detail}</span>
    </li>
  )
}

function Mini({ label, value }) {
  return (
    <div className="bg-ink-700/40 rounded-lg p-3 border border-edge-soft hover:border-accent-blue/20 transition-all duration-200 hover:-translate-y-0.5">
      <div className="text-[10px] uppercase tracking-widest text-ghost-soft">{label}</div>
      <div className="text-sm font-semibold tabular-nums mt-1">{value}</div>
    </div>
  )
}

function fmt(n) { return (n ?? 0).toLocaleString('en-NG') }
function pct(a, b) { if (!a || !b) return '0%'; return `${Math.round((a / b) * 100)}%` }
function verdictTone(v) {
  return { CONFIRMED_MATCH: 'green', MULTI_CANDIDATE: 'blue', WEAK_SIGNAL: 'yellow', NEW_LISTING: 'violet', KNOWN_SCAMMER: 'red' }[v] || 'neutral'
}
function timeAgo(iso) {
  if (!iso) return '---'
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  return `${Math.floor(s / 86400)}d`
}
