# CheckAm

Nigeria's forensic property fraud detection platform. Three products in one WhatsApp bot:

- **Detect** — verify any listing (URL, image, video, voice) against forensic DNA database
- **Find** — discover trusted agents by city + area + budget
- **Report** — community scammer voice registry (free)

## Stack

Node 20 + Fastify · Supabase Postgres (pgvector + custom pHash Hamming) · WhatsApp Cloud API · Anthropic Claude (Opus 4.7) · Paystack · BullMQ + Redis · Render

## Specs

Authoritative source-of-truth lives in [docs/](./docs/):
- `checkam-forensic-spec-v3.md` — the WHAT
- `checkam-api-flows.md` — the HOW
- `checkam-security-checklist.md` — the SAFETY

## Local setup

```bash
npm install
cp .env.example .env
# Fill in WhatsApp, Paystack, Anthropic, Supabase keys
npm run dev
```

The Supabase project ref is `ytdckthllkquapnchsgu` (eu-west-1).
Schema is managed via MCP migrations — see Supabase Studio → Database → Migrations.

## Phase 1 status

- [x] Project scaffolding + env validation (zod)
- [x] Supabase schema (18 tables, pgvector, `hamming_distance()`)
- [x] RLS enabled on every table, service-role-only
- [x] Fastify server with `/health` + `/webhook/whatsapp` (GET verify + POST HMAC)
- [x] 5-button welcome menu routed to Detect / Find / Report / How / Support
- [x] Session state in Redis (30 min TTL)
- [ ] Phase 2 — forensic signal extractors + matching engine
- [ ] Phase 2 — Paystack init + unlock flow
- [ ] Phase 3 — React admin dashboard

## Pricing config

All prices are kobo (100 kobo = ₦1) and live in `.env`:
- `UNLOCK_PRICE_KOBO=100000` — single Detect unlock
- `MULTI_CANDIDATE_UNLOCK_PRICE_KOBO=100000` — top-3 candidate bundle
- `FIND_AREA_UNLOCK_PRICE_KOBO=50000` — Find area unlock
