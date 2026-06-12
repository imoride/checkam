#!/usr/bin/env node
'use strict'

// CLI: node scripts/create-admin.js senator@checkam.ng "strong-password" owner
// Prints the otpauth:// URL (drop into your authenticator app) and the
// one-time backup codes. Run once on first deploy.

const QRCode = require('qrcode')
const adminAuth = require('../src/services/auth/admin-auth')

async function main() {
  const [email, password, role = 'owner'] = process.argv.slice(2)
  if (!email || !password) {
    console.error('Usage: node scripts/create-admin.js <email> <password> [role]')
    process.exit(1)
  }
  if (password.length < 12) {
    console.error('Password must be at least 12 characters.')
    process.exit(1)
  }
  try {
    const { user, otpauth, backup_codes } = await adminAuth.createAdmin({ email, password, role })
    console.log('\n✅ Admin created:', user)
    console.log('\nScan this QR with Google Authenticator / 1Password / Authy:\n')
    console.log(await QRCode.toString(otpauth, { type: 'terminal', small: true }))
    console.log('\nOr enter the otpauth URL manually:')
    console.log(otpauth)
    console.log('\n🔐 BACKUP CODES (each one-use, store in a password manager):')
    backup_codes.forEach((c, i) => console.log(`  ${i + 1}. ${c}`))
    console.log('\nDone. Login at /admin/auth/login.')
    process.exit(0)
  } catch (err) {
    console.error('Failed:', err.message)
    process.exit(1)
  }
}

main()
