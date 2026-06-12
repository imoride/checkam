import { useEffect, useState } from 'react'
import Layout, { Card, Pill } from '../components/Layout.jsx'
import { api } from '../lib/api.js'

export default function Health() {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      try { const r = await api('/admin/health'); if (!cancelled) setData(r) }
      catch (e) { if (!cancelled) setErr(e.message) }
    }
    load()
    const t = setInterval(load, 8000)
    return () => { cancelled = true; clearInterval(t) }
  }, [])

  if (err) return <Layout title="Health"><div className="text-sm text-accent-red">{err}</div></Layout>

  return (
    <Layout title="Health" subtitle={data ? `Last check ${new Date(data.timestamp).toLocaleTimeString('en-NG')}` : 'Checking…'}>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card title="Supabase">
          <ServiceRow ok={data?.checks?.supabase?.ok} detail={`${data?.checks?.supabase?.latency_ms ?? '?'} ms`} />
        </Card>
        <Card title="Redis">
          <ServiceRow ok={data?.checks?.redis?.ok} detail={`${data?.checks?.redis?.latency_ms ?? '?'} ms`} />
        </Card>
        <Card title="WhatsApp webhook">
          <ServiceRow ok={true} detail="receiving" />
        </Card>
      </div>

      <Card className="mt-4" title="BullMQ queues">
        <table className="w-full text-sm">
          <thead className="text-[11px] uppercase tracking-widest text-ghost">
            <tr><th className="text-left py-2">Queue</th><th>Waiting</th><th>Active</th><th>Delayed</th><th>Failed</th></tr>
          </thead>
          <tbody className="text-bone-soft">
            {Object.entries(data?.checks?.queues || {}).map(([name, q]) => (
              <tr key={name} className="border-t border-edge-soft">
                <td className="py-2">{name}</td>
                <td className="py-2 tabular-nums text-center">{q.waiting}</td>
                <td className="py-2 tabular-nums text-center">{q.active}</td>
                <td className="py-2 tabular-nums text-center">{q.delayed}</td>
                <td className={`py-2 tabular-nums text-center ${q.failed ? 'text-accent-red' : ''}`}>{q.failed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </Layout>
  )
}
function ServiceRow({ ok, detail }) {
  return (
    <div className="flex items-center justify-between">
      <Pill tone={ok ? 'green' : 'red'}>{ok ? 'HEALTHY' : 'DOWN'}</Pill>
      <span className="text-xs text-ghost">{detail}</span>
    </div>
  )
}
