'use strict'

require('dotenv').config()
const { z } = require('zod')

const schema = z.object({
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  BASE_URL: z.string().url().default('http://localhost:3000'),
  WEBHOOK_PATH: z.string().default('/webhook/whatsapp'),
  PAYSTACK_WEBHOOK_PATH: z.string().default('/webhook/paystack'),

  WHATSAPP_ACCESS_TOKEN: z.string().min(1),
  WHATSAPP_PHONE_NUMBER_ID: z.string().min(1),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().min(1),
  WHATSAPP_VERIFY_TOKEN: z.string().min(1),
  WHATSAPP_APP_SECRET: z.string().min(1),

  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  ANTHROPIC_API_KEY: z.string().min(1),
  CLAUDE_MODEL: z.string().default('claude-opus-4-7'),

  PAYSTACK_SECRET_KEY: z.string().min(1),
  PAYSTACK_PUBLIC_KEY: z.string().min(1),
  PAYSTACK_WEBHOOK_SECRET: z.string().min(1),

  REDIS_URL: z.string().min(1),

  VOICE_PROVIDER: z.enum(['replicate', 'speechbrain', 'modal']).default('replicate'),
  REPLICATE_API_TOKEN: z.string().optional(),
  REPLICATE_VOICE_MODEL: z.string().optional(),
  REPLICATE_WHISPER_MODEL: z.string().optional(),

  // Base64-encoded Netscape cookies.txt from a logged-in Instagram session.
  // Without this, yt-dlp cannot download Instagram Reels (anonymous downloads blocked).
  // NOTE: large cookie files (>256KB) exceed Render's env var limit — use the
  // bucket-path vars below instead.
  INSTAGRAM_COOKIES_B64: z.string().optional(),
  // Same pattern for TikTok — short URLs often need an authenticated cookie
  // jar to bypass the "captcha required" interstitial.
  TIKTOK_COOKIES_B64: z.string().optional(),

  // Preferred: store cookies.txt in a PRIVATE Supabase Storage bucket and point
  // these at the object path. Avoids the env-var size limit entirely (TikTok
  // cookie jars are ~500KB). The runtime downloads + caches them in /tmp.
  SCRAPER_COOKIES_BUCKET: z.string().default('scraper-cookies'),
  TIKTOK_COOKIES_BUCKET_PATH: z.string().optional(),
  INSTAGRAM_COOKIES_BUCKET_PATH: z.string().optional(),

  // COOKIE-LEAK GUARD: the username(s) of the account(s) the scraper logs in as
  // (e.g. "owerri_declutter1"). A logged-in Instagram page embeds the VIEWER's
  // username in its config JSON, so handle extraction could otherwise return the
  // login account as the "post author". Comma-separated; these are structurally
  // rejected as handles. Set this to every account in the cookie jars.
  SCRAPER_LOGIN_HANDLES: z.string().optional(),

  JWT_SECRET: z.string().min(32),
  ADMIN_PASSWORD_SALT: z.string().min(8),
  ADMIN_EMAIL: z.string().email().default('senator@checkam.ng'),
  ENCRYPTION_KEY: z.string().min(32),
  PHONE_HASH_SALT: z.string().min(8),

  // Shared secret for the public /diagnose/* test endpoints. Without this set,
  // those endpoints refuse to fire — so leaving it unset = safe-by-default.
  DIAGNOSE_TOKEN: z.string().optional(),

  RESEND_API_KEY: z.string().optional(),
  // Allow either bare email or "Name <email@host>" — Resend accepts both.
  ADMIN_RESET_EMAIL_FROM: z.string().min(3).default('CheckAm <no-reply@checkam.ng>'),
  ADMIN_DASHBOARD_URL: z.string().url().default('https://checkam-admin.onrender.com'),

  ENABLE_VOICE_FINGERPRINTING: z.coerce.boolean().default(true),
  ENABLE_VIDEO_DOWNLOAD: z.coerce.boolean().default(true),
  ENABLE_FACEBOOK_FETCH: z.coerce.boolean().default(true),
  ENABLE_ADMIN_DASHBOARD: z.coerce.boolean().default(true),

  UNLOCK_PRICE_KOBO: z.coerce.number().default(100000),
  MULTI_CANDIDATE_UNLOCK_PRICE_KOBO: z.coerce.number().default(100000),
  FIND_AREA_UNLOCK_PRICE_KOBO: z.coerce.number().default(50000),
  BULK_UNLOCK_PRICE_KOBO: z.coerce.number().default(800000),

  RATE_LIMIT_PER_USER_HOUR: z.coerce.number().default(10),
  RATE_LIMIT_PER_IP_MINUTE: z.coerce.number().default(60)
})

let parsed
try {
  parsed = schema.parse(process.env)
} catch (err) {
  // eslint-disable-next-line no-console
  console.error('Environment validation failed:', err.errors)
  process.exit(1)
}

module.exports = parsed
