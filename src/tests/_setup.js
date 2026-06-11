'use strict'

// Test bootstrap. Injects safe defaults BEFORE any module loads env.js.
// Required by node --test via the --require flag; see package.json test script.

const defaults = {
  NODE_ENV: 'development',
  PORT: '3000',
  BASE_URL: 'http://localhost:3000',
  WHATSAPP_ACCESS_TOKEN: 'test',
  WHATSAPP_PHONE_NUMBER_ID: 'test',
  WHATSAPP_BUSINESS_ACCOUNT_ID: 'test',
  WHATSAPP_VERIFY_TOKEN: 'test',
  WHATSAPP_APP_SECRET: 'test',
  SUPABASE_URL: 'http://localhost:54321',
  SUPABASE_ANON_KEY: 'test',
  SUPABASE_SERVICE_ROLE_KEY: 'test',
  ANTHROPIC_API_KEY: 'test',
  PAYSTACK_SECRET_KEY: 'test',
  PAYSTACK_PUBLIC_KEY: 'test',
  PAYSTACK_WEBHOOK_SECRET: 'test',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'x'.repeat(40),
  ADMIN_PASSWORD_SALT: 'x'.repeat(16),
  ENCRYPTION_KEY: 'x'.repeat(40),
  PHONE_HASH_SALT: 'test-salt'
}
for (const [k, v] of Object.entries(defaults)) {
  if (process.env[k] === undefined) process.env[k] = v
}
