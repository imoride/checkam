# CheckAm Admin Dashboard

Dark-themed Vite + React + Tailwind console for the CheckAm forensic platform.

## Local dev

```bash
cd dashboard
npm install
cp .env.example .env       # set VITE_API_BASE to the Fastify host
npm run dev                # http://localhost:5173
```

Bootstrap the first owner account from the project root:
```bash
node scripts/create-admin.js senator@checkam.ng "<strong-password>" owner
```
Scan the QR with Google Authenticator / 1Password / Authy and store the backup codes in a password manager.

## Render deploy

Static site, root `dashboard/`, build `npm install && npm run build`, publish `dist`. Set `VITE_API_BASE=https://<api-host>.onrender.com` in env vars. Single-page-app rewrite: `/* → /index.html`.

## Pages

- `/login` — email + password → TOTP / backup code
- `/` — Overview (KPI cards, verdict ring chart, recent submissions, status panel)
- `/submissions` — paginated table + filter + detail drawer with raw forensic signals
- `/agents` — searchable directory, trust score colouring, status pills
- `/seeding` — single-agent form + bulk CSV uploader
- `/health` — Supabase / Redis / queue depth, polls every 8 s
- `/scammers` — placeholder (next iteration)
