import { useState } from 'react'
import Layout, { Card } from '../components/Layout.jsx'
import { api } from '../lib/api.js'

export default function Seeding() {
  return (
    <Layout title="Seeding" subtitle="Add the first 50 Owerri agents manually, or upload a CSV.">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SingleSeed />
        <BulkSeed />
      </div>
    </Layout>
  )
}

function SingleSeed() {
  const [form, setForm] = useState({ display_name: '', primary_handle: '', primary_platform: 'facebook', city: 'Owerri', area: '', phones: '', notes: '' })
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault(); setBusy(true); setMsg('')
    try {
      const body = { ...form, phones: form.phones.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean) }
      const r = await api('/admin/seed/single', { method: 'POST', body })
      setMsg(`✓ Seeded ${form.display_name} (${r.agent_id.slice(0, 8)}…)`)
      setForm({ ...form, display_name: '', primary_handle: '', phones: '', notes: '' })
    } catch (err) { setMsg(`✗ ${err.message}`) } finally { setBusy(false) }
  }

  return (
    <Card title="Add single agent" subtitle="Use this while you onboard a new Owerri agent">
      <form onSubmit={submit} className="space-y-3">
        <Input label="Display name *" value={form.display_name} onChange={(v) => setForm({ ...form, display_name: v })} required />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Handle" value={form.primary_handle} onChange={(v) => setForm({ ...form, primary_handle: v })} placeholder="@chibuzo_realty" />
          <Select label="Platform" value={form.primary_platform} onChange={(v) => setForm({ ...form, primary_platform: v })}
            options={['facebook', 'instagram', 'tiktok', 'twitter', 'whatsapp', 'other']} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label="City" value={form.city} onChange={(v) => setForm({ ...form, city: v })} />
          <Input label="Area" value={form.area} onChange={(v) => setForm({ ...form, area: v })} placeholder="MCC, Wetheral…" />
        </div>
        <Input label="Phones (comma or newline)" value={form.phones} onChange={(v) => setForm({ ...form, phones: v })} placeholder="0803… , 0805…" />
        <Input label="Notes" value={form.notes} onChange={(v) => setForm({ ...form, notes: v })} />
        <button disabled={busy} className="w-full px-3 py-2 rounded-md bg-accent-blue text-ink-900 font-medium text-sm hover:brightness-110 transition disabled:opacity-50">
          {busy ? 'Seeding…' : 'Add agent'}
        </button>
        {msg && <p className="text-xs text-ghost">{msg}</p>}
      </form>
    </Card>
  )
}

function BulkSeed() {
  const [csv, setCsv] = useState('display_name,primary_handle,primary_platform,phones,notes\nChibuzo Realty,@chibuzo_realty,facebook,"0803XXXXXXX;0805YYYYYYY",MCC Owerri\n')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault(); setBusy(true)
    try { setResult(await api('/admin/seed/bulk', { method: 'POST', body: { csv } })) }
    catch (err) { setResult({ error: err.message }) }
    finally { setBusy(false) }
  }

  return (
    <Card title="Bulk CSV upload" subtitle="Header row required. Multiple phones separated by ; or ,">
      <form onSubmit={submit} className="space-y-3">
        <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={10}
          className="w-full font-mono text-xs bg-ink-700 border border-edge-soft rounded-md p-3 focus:outline-none focus:border-accent-blue" />
        <button disabled={busy} className="px-3 py-2 rounded-md bg-accent-blue text-ink-900 font-medium text-sm hover:brightness-110 disabled:opacity-50">
          {busy ? 'Uploading…' : 'Upload CSV'}
        </button>
        {result && (
          <div className="text-xs text-ghost border border-edge-soft rounded-md p-3 bg-ink-700/30">
            {result.error ? (
              <span className="text-accent-red">✗ {result.error}</span>
            ) : (
              <>✓ Inserted <span className="text-bone">{result.inserted}</span>. Errored <span className="text-accent-red">{result.errored}</span>.</>
            )}
          </div>
        )}
      </form>
    </Card>
  )
}

function Input({ label, value, onChange, required, placeholder }) {
  return (
    <label className="block">
      <span className="block text-[11px] uppercase tracking-widest text-ghost mb-1">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} required={required} placeholder={placeholder}
        className="w-full bg-ink-700 border border-edge-soft rounded-md px-3 py-2 text-sm focus:outline-none focus:border-accent-blue" />
    </label>
  )
}
function Select({ label, value, onChange, options }) {
  return (
    <label className="block">
      <span className="block text-[11px] uppercase tracking-widest text-ghost mb-1">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="w-full bg-ink-700 border border-edge-soft rounded-md px-3 py-2 text-sm focus:outline-none focus:border-accent-blue">
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  )
}
