# CheckAm — Technical API Flows Specification
## For Claude Code Implementation Reference

**Companion to:** forensic-spec-v2.md
**Version:** 1.0
**Audience:** Claude Code (Opus 4.7) building the system

---

## 1. ENVIRONMENT VARIABLES (.env)

```bash
# WhatsApp Cloud API
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=

# Supabase
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_DB_PASSWORD=

# Anthropic
ANTHROPIC_API_KEY=
CLAUDE_MODEL=claude-opus-4-7

# Paystack
PAYSTACK_SECRET_KEY=
PAYSTACK_PUBLIC_KEY=
PAYSTACK_WEBHOOK_SECRET=

# Redis (Upstash)
REDIS_URL=
REDIS_TOKEN=

# Google Cloud Vision (optional)
GOOGLE_VISION_API_KEY=
GOOGLE_VISION_PROJECT_ID=

# Admin Dashboard
JWT_SECRET=
ADMIN_PASSWORD_SALT=
ADMIN_EMAIL=senator@checkam.ng

# App Config
NODE_ENV=production
PORT=3000
BASE_URL=https://checkam.ng
WEBHOOK_PATH=/webhook/whatsapp
PAYSTACK_WEBHOOK_PATH=/webhook/paystack

# Feature Flags
ENABLE_VOICE_FINGERPRINTING=true
ENABLE_VIDEO_DOWNLOAD=true
ENABLE_FACEBOOK_FETCH=true
ENABLE_ADMIN_DASHBOARD=true

# Pricing (in kobo, 100 kobo = ₦1)
UNLOCK_PRICE_KOBO=100000
BULK_UNLOCK_PRICE_KOBO=800000

# Rate Limits
RATE_LIMIT_PER_USER_HOUR=10
RATE_LIMIT_PER_IP_MINUTE=60
```

---

## 2. PROJECT STRUCTURE

```
checkam/
├── src/
│   ├── server.js                    # Fastify entry point
│   ├── config/
│   │   ├── env.js                   # Env validation
│   │   ├── supabase.js              # Supabase client
│   │   ├── anthropic.js             # Claude client
│   │   ├── paystack.js              # Paystack client
│   │   ├── redis.js                 # Redis/BullMQ client
│   │   └── whatsapp.js              # WhatsApp client
│   │
│   ├── routes/
│   │   ├── webhooks/
│   │   │   ├── whatsapp.js          # WhatsApp webhook
│   │   │   └── paystack.js          # Paystack webhook
│   │   ├── admin/
│   │   │   ├── auth.js              # Admin login + 2FA
│   │   │   ├── stats.js             # Dashboard stats
│   │   │   ├── agents.js            # Agent management
│   │   │   ├── submissions.js       # Submission viewer
│   │   │   ├── reports.js           # Scam reports
│   │   │   └── seeding.js           # Manual seeding endpoints
│   │   └── public/
│   │       ├── verify-payment.js    # Paystack callback
│   │       └── terms-privacy.js     # Legal pages
│   │
│   ├── services/
│   │   ├── forensics/
│   │   │   ├── phone-extractor.js
│   │   │   ├── image-fingerprint.js
│   │   │   ├── voice-fingerprint.js
│   │   │   ├── audio-fingerprint.js
│   │   │   ├── writing-style.js
│   │   │   ├── videographer-style.js
│   │   │   ├── environmental-clues.js
│   │   │   ├── posting-metadata.js
│   │   │   ├── account-metadata.js
│   │   │   └── network-graph.js
│   │   │
│   │   ├── matching/
│   │   │   ├── candidate-finder.js
│   │   │   ├── confidence-scorer.js
│   │   │   └── verdict-generator.js
│   │   │
│   │   ├── platforms/
│   │   │   ├── facebook.js
│   │   │   ├── instagram.js
│   │   │   ├── tiktok.js
│   │   │   ├── twitter.js
│   │   │   └── whatsapp-media.js
│   │   │
│   │   ├── media/
│   │   │   ├── downloader.js        # yt-dlp wrapper
│   │   │   ├── video-processor.js   # FFmpeg
│   │   │   └── image-processor.js
│   │   │
│   │   ├── ai/
│   │   │   ├── vision.js            # Claude Vision wrapper
│   │   │   ├── reasoning.js         # Claude text reasoning
│   │   │   └── prompts/
│   │   │       ├── extract-listing.js
│   │   │       ├── style-analysis.js
│   │   │       └── verdict-writer.js
│   │   │
│   │   ├── payment/
│   │   │   ├── paystack-init.js
│   │   │   ├── paystack-verify.js
│   │   │   └── unlock-handler.js
│   │   │
│   │   └── messaging/
│   │       ├── whatsapp-send.js
│   │       ├── menu-builder.js
│   │       └── response-formatter.js
│   │
│   ├── queues/
│   │   ├── submission-processor.js  # Main job
│   │   ├── voice-extractor.js
│   │   ├── facebook-fetcher.js
│   │   └── analytics-aggregator.js
│   │
│   ├── db/
│   │   ├── migrations/              # SQL migrations
│   │   ├── seeds/                   # Test data
│   │   └── queries/                 # Reusable queries
│   │
│   ├── utils/
│   │   ├── logger.js
│   │   ├── crypto.js
│   │   ├── validators.js
│   │   └── errors.js
│   │
│   └── tests/
│       ├── forensics/
│       ├── matching/
│       └── integration/
│
├── dashboard/                       # React admin app
│   ├── src/
│   │   ├── App.jsx
│   │   ├── pages/
│   │   │   ├── Login.jsx
│   │   │   ├── Dashboard.jsx
│   │   │   ├── Submissions.jsx
│   │   │   ├── Agents.jsx
│   │   │   ├── Revenue.jsx
│   │   │   ├── Reports.jsx
│   │   │   ├── Health.jsx
│   │   │   └── Seeding.jsx
│   │   ├── components/
│   │   ├── hooks/
│   │   └── lib/
│   ├── package.json
│   └── vite.config.js
│
├── docs/
│   ├── forensic-spec-v2.md
│   ├── api-flows.md (this file)
│   ├── security-checklist.md
│   └── deployment-guide.md
│
├── scripts/
│   ├── seed-agents.js
│   ├── backup-db.js
│   └── deploy.sh
│
├── package.json
├── render.yaml                      # Render deployment config
├── .env.example
└── README.md
```

---

## 3. WHATSAPP WEBHOOK FLOW

### Endpoint: `POST /webhook/whatsapp`

**Step-by-step handler logic:**

```
1. Verify HMAC signature using WHATSAPP_APP_SECRET
2. Parse webhook payload
3. Extract message type and content
4. Identify sender (wa_id = sender's WhatsApp number)
5. Check rate limit for this sender (Redis)
6. Quick acknowledgment to WhatsApp (within 5 seconds)
7. Queue job to BullMQ for full processing
8. Return 200 OK immediately

The QUEUED job then handles:
9. Send "Analyzing..." typing indicator
10. Process based on message type
11. Run all forensic extraction
12. Match against database
13. Generate verdict
14. Send WhatsApp response
```

### Message Type Routing

```javascript
// Pseudocode for routing
switch (message.type) {
  case 'text':
    if (isURL(message.text)) {
      return processURL(message)
    } else if (isPhoneNumber(message.text)) {
      return processPhoneQuery(message)
    } else {
      return processMenuCommand(message)
    }
    
  case 'image':
    return processImage(message)
    
  case 'video':
    return processVideo(message)
    
  case 'interactive':
    return processButtonResponse(message)
    
  default:
    return sendUnsupportedTypeReply(message)
}
```

### Welcome Menu (First Contact)

```
Trigger: Any first message from a new user

Bot sends interactive button reply:
{
  type: "button",
  body: "👋 Welcome to CheckAm\n\nNigeria's housing fraud detector.\n\nWhat do you want to do?",
  buttons: [
    { id: "check_listing", title: "🔍 Check a listing" },
    { id: "how_works", title: "ℹ️ How it works" },
    { id: "report_scam", title: "⚠️ Report a scam" }
  ]
}
```

---

## 4. SUBMISSION PROCESSING PIPELINE

The core job that runs for every submission. Implemented as BullMQ job.

```
JOB: submission-processor
INPUT: { user_phone, message_type, content, message_id }

STAGE 1: Quick reply (sync, before queue)
- Send "🔍 Analyzing... 30 seconds" via WhatsApp API
- Mark message as read

STAGE 2: Content acquisition (queued)
- If URL: detect platform, route to appropriate fetcher
- If image: download from WhatsApp media endpoint
- If video: download from WhatsApp, extract frames + audio

STAGE 3: Forensic extraction (parallel)
Run all signal extractors in parallel using Promise.allSettled:
- phone-extractor.extract(content)
- image-fingerprint.compute(images)
- voice-fingerprint.compute(audio)
- audio-fingerprint.compute(audio)
- writing-style.analyze(text)
- videographer-style.analyze(video)
- environmental-clues.extract(images, vision)
- posting-metadata.extract(url, content)
- account-metadata.extract(url)
- network-graph.extract(url)

Each extractor returns: { signal_type, value, confidence, error? }

STAGE 4: Storage (always, even if no match)
- Insert into submissions table
- Insert all extracted signals
- Update agent profile if matched
- Create new agent profile if new

STAGE 5: Matching
- candidate-finder.findMatches(signals)
  Returns: Array<{ agent_id, score, matching_signals }>
- confidence-scorer.rank(candidates)
- Take top 3 candidates

STAGE 6: Verdict generation
- verdict-generator.generate(top_candidates, submission)
  Uses Claude API with structured prompt
  Returns: { verdict_type, confidence, message, candidates_summary }

STAGE 7: Response
- Format message for WhatsApp
- Include Paystack link if matched
- Send via WhatsApp API
- Log response in database

STAGE 8: Analytics
- Update daily_stats
- Trigger any alerts (admin dashboard realtime)
```

---

## 5. FORENSIC SIGNAL EXTRACTORS — IMPLEMENTATION SPECS

### 5.1 Phone Extractor

```javascript
// services/forensics/phone-extractor.js

const PHONE_REGEX = /(\+?234|0)[789][01]\d{8}/g

async function extract(content) {
  const phones = new Set()
  
  // From text
  const textPhones = content.text?.match(PHONE_REGEX) || []
  textPhones.forEach(p => phones.add(normalize(p)))
  
  // From images via OCR
  if (content.images) {
    for (const img of content.images) {
      const ocrText = await claudeVision.extractText(img)
      const imgPhones = ocrText.match(PHONE_REGEX) || []
      imgPhones.forEach(p => phones.add(normalize(p)))
    }
  }
  
  // From video frames
  if (content.video_frames) {
    for (const frame of content.video_frames) {
      const ocrText = await claudeVision.extractText(frame)
      const framePhones = ocrText.match(PHONE_REGEX) || []
      framePhones.forEach(p => phones.add(normalize(p)))
    }
  }
  
  return {
    signal_type: 'phone',
    value: Array.from(phones),
    confidence: phones.size > 0 ? 100 : 0
  }
}

function normalize(phone) {
  // Convert to E.164: +234XXXXXXXXXX
  let cleaned = phone.replace(/\s+/g, '')
  if (cleaned.startsWith('0')) cleaned = '+234' + cleaned.slice(1)
  if (!cleaned.startsWith('+')) cleaned = '+' + cleaned
  return cleaned
}
```

### 5.2 Image Fingerprint

```javascript
// services/forensics/image-fingerprint.js

const sharp = require('sharp')
const phash = require('sharp-phash')

async function compute(images) {
  const fingerprints = []
  
  for (const img of images) {
    try {
      // Compute pHash (64-bit perceptual hash)
      const hash = await phash(img.buffer)
      
      // Compute dHash as secondary
      const dhash = await computeDHash(img.buffer)
      
      fingerprints.push({
        phash: hash,
        dhash: dhash,
        source_url: img.url,
        width: img.width,
        height: img.height
      })
    } catch (err) {
      logger.error('Image fingerprint failed', err)
    }
  }
  
  return {
    signal_type: 'image_fingerprint',
    value: fingerprints,
    confidence: fingerprints.length > 0 ? 100 : 0
  }
}

async function computeDHash(buffer) {
  const resized = await sharp(buffer)
    .resize(9, 8, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer()
  
  let hash = 0n
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const idx = row * 9 + col
      if (resized[idx] > resized[idx + 1]) {
        hash |= (1n << BigInt(row * 8 + col))
      }
    }
  }
  return hash.toString()
}
```

### 5.3 Voice Fingerprint (External Service)

```javascript
// services/forensics/voice-fingerprint.js

// Voice processing is CPU-heavy, run on separate service
// Options:
// 1. Self-hosted SpeechBrain on Render dedicated instance
// 2. Modal.com or RunPod serverless GPU
// 3. Replicate API (pay per use, ~$0.001 per inference)

async function compute(audioBuffer) {
  // Extract audio from video if needed
  // Check if voice present (VAD)
  const hasVoice = await detectVoice(audioBuffer)
  if (!hasVoice) {
    return {
      signal_type: 'voice',
      value: null,
      confidence: 0,
      note: 'No voice detected (music only or silent)'
    }
  }
  
  // Get audio segments with voice
  const voiceSegments = await extractVoiceSegments(audioBuffer)
  if (voiceSegments.totalDuration < 2) {
    return {
      signal_type: 'voice',
      value: null,
      confidence: 0,
      note: 'Voice too short (under 2 seconds)'
    }
  }
  
  // Compute speaker embedding via API
  const embedding = await replicateAPI.run(
    'voice-embedding-model',
    { audio: voiceSegments }
  )
  
  return {
    signal_type: 'voice',
    value: embedding, // 192-dim vector
    confidence: Math.min(100, voiceSegments.totalDuration * 10),
    duration: voiceSegments.totalDuration,
    quality: voiceSegments.snr
  }
}
```

### 5.4 Writing Style

```javascript
// services/forensics/writing-style.js

async function analyze(text) {
  if (!text || text.length < 20) {
    return { signal_type: 'writing_style', value: null, confidence: 0 }
  }
  
  // Use Claude to extract style features
  const prompt = `Analyze this Nigerian property listing text and return JSON with these style features:

Text: "${text}"

Return JSON only:
{
  "pidgin_words": [array of pidgin words used like "oya", "omo", "abeg"],
  "emoji_pattern": [array of emojis with counts],
  "capitalization": "ALL_CAPS" | "lowercase" | "mixed" | "title",
  "urgency_phrases": [array like "urgent", "client traveling"],
  "common_phrases": [array of repeated 2-3 word phrases],
  "punctuation_style": "excessive" | "minimal" | "normal",
  "greeting": string or null,
  "signoff": string or null,
  "estimated_education_level": "informal" | "moderate" | "formal",
  "fingerprint_summary": "one sentence describing the writing style"
}`

  const response = await claude.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 800,
    messages: [{ role: 'user', content: prompt }]
  })
  
  const style = JSON.parse(response.content[0].text)
  
  return {
    signal_type: 'writing_style',
    value: style,
    confidence: 100
  }
}
```

### 5.5 Videographer Style

```javascript
// services/forensics/videographer-style.js

async function analyze(video) {
  // Extract key frames every 2 seconds
  const frames = await ffmpeg.extractFrames(video, { interval: 2 })
  
  // Technical metadata
  const metadata = await ffmpeg.probe(video)
  
  // Use Claude Vision to describe style
  const prompt = `Analyze this property tour video. Look at these frames in order.
Describe the videographer's filming style:

1. Camera movement: steady / shaky / gimbal
2. Panning style: how do they move through rooms?
3. Room sequence: which rooms shown in what order?
4. Average shot length per room: seconds
5. Framing habits: tight shots / wide shots / mixed
6. Distinctive techniques: zoom-ins, slow-mo, transitions
7. Captions or text overlay used?
8. Music or natural audio?

Return JSON.`

  const response = await claude.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 1000,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        ...frames.slice(0, 8).map(f => ({
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: f.base64 }
        }))
      ]
    }]
  })
  
  return {
    signal_type: 'videographer_style',
    value: {
      ai_analysis: response.content[0].text,
      technical_metadata: {
        resolution: `${metadata.width}x${metadata.height}`,
        fps: metadata.fps,
        duration: metadata.duration,
        codec: metadata.codec
      }
    },
    confidence: 90
  }
}
```

---

## 6. MATCHING ENGINE

### 6.1 Candidate Finder

```javascript
// services/matching/candidate-finder.js

async function findMatches(signals) {
  const candidates = new Map() // agent_id → score
  
  // Phone match (50 points)
  if (signals.phone?.value?.length > 0) {
    for (const phone of signals.phone.value) {
      const agents = await db.query(
        `SELECT agent_id FROM agent_phones WHERE phone_e164 = $1`,
        [phone]
      )
      agents.forEach(({ agent_id }) => {
        candidates.set(agent_id, (candidates.get(agent_id) || 0) + 50)
      })
    }
  }
  
  // Image fingerprint match (40 points)
  if (signals.image_fingerprint?.value?.length > 0) {
    for (const fp of signals.image_fingerprint.value) {
      // Hamming distance search via pgvector or custom
      const matches = await db.query(
        `SELECT agent_id, 
                hamming_distance(phash, $1) as dist
         FROM image_fingerprints
         WHERE hamming_distance(phash, $1) < 10
         ORDER BY dist ASC
         LIMIT 20`,
        [fp.phash]
      )
      matches.forEach(({ agent_id, dist }) => {
        const score = Math.round(40 * (1 - dist/10))
        candidates.set(agent_id, (candidates.get(agent_id) || 0) + score)
      })
    }
  }
  
  // Voice embedding match (20 points)
  if (signals.voice?.value) {
    const matches = await db.query(
      `SELECT agent_id, 
              1 - (embedding <=> $1::vector) as similarity
       FROM voice_embeddings
       WHERE 1 - (embedding <=> $1::vector) > 0.75
       ORDER BY similarity DESC
       LIMIT 10`,
      [signals.voice.value]
    )
    matches.forEach(({ agent_id, similarity }) => {
      const score = Math.round(20 * similarity)
      candidates.set(agent_id, (candidates.get(agent_id) || 0) + score)
    })
  }
  
  // Writing style match (10 points)
  if (signals.writing_style?.value) {
    const matches = await findStyleMatches(signals.writing_style.value)
    matches.forEach(({ agent_id, similarity }) => {
      candidates.set(agent_id, (candidates.get(agent_id) || 0) + 10 * similarity)
    })
  }
  
  // Video style match (15 points)
  // Environmental clues (5 points)
  // Posting metadata (5 points)
  // Account metadata (5 points)
  // Network graph (5 points)
  // ... similar logic
  
  // Convert to sorted array
  const sorted = Array.from(candidates.entries())
    .map(([agent_id, score]) => ({ agent_id, score }))
    .sort((a, b) => b.score - a.score)
  
  return sorted.slice(0, 10) // Top 10 candidates
}
```

### 6.2 Verdict Generator

```javascript
// services/matching/verdict-generator.js

async function generate(candidates, submission) {
  if (candidates.length === 0 || candidates[0].score < 25) {
    return generateNoMatchVerdict(submission)
  }
  
  if (candidates[0].score >= 95) {
    return generateStrongMatchVerdict(candidates[0], submission)
  }
  
  if (candidates[0].score >= 50) {
    return generateMultiCandidateVerdict(candidates.slice(0, 3), submission)
  }
  
  return generateWeakSignalVerdict(submission)
}

function generateStrongMatchVerdict(candidate, submission) {
  return {
    verdict_type: 'CONFIRMED_MATCH',
    confidence: candidate.score,
    requires_payment: true,
    message: `🎯 CONFIRMED MATCH (${candidate.score}%)

This property has been posted before.

📅 First seen: ${formatDate(candidate.first_seen)}
📍 Source: ${candidate.first_platform}
💰 Original price: ₦${candidate.original_price}
📊 Submitted price: ₦${submission.price}
📈 Inflation: ₦${submission.price - candidate.original_price}

The signals match strongly:
${formatMatchingSignals(candidate.matching_signals)}

🔓 Pay ₦1,000 to unlock the original poster's full contact details.

⚠️ Even with verified contacts, always inspect in person.`,
    candidates: [candidate]
  }
}

function generateMultiCandidateVerdict(candidates, submission) {
  return {
    verdict_type: 'MULTI_CANDIDATE',
    confidence: candidates[0].score,
    requires_payment: true,
    message: `🔍 POSSIBLE MATCHES FOUND

We could not confirm one single agent, but we found ${candidates.length} possible matches:

${candidates.map((c, i) => 
  `${['🥇', '🥈', '🥉'][i]} ${c.score}% likely
   Signals matching: ${formatMatchingSignals(c.matching_signals)}
   First seen: ${formatDate(c.first_seen)} at ₦${c.original_price}`
).join('\n\n')}

🔓 Pay ₦1,000 to unlock ALL ${candidates.length} candidate contacts.

⚠️ One of these is likely your real source. Calling all options protects you from middlemen.`,
    candidates: candidates
  }
}

function generateNoMatchVerdict(submission) {
  return {
    verdict_type: 'NO_MATCH',
    confidence: 0,
    requires_payment: false,
    message: `🆕 NEW LISTING

We have not seen this property before. This may be:
✓ A genuine first-time posting
✓ A listing that only circulated privately

We have saved its forensic fingerprint. If anyone else posts the same property, we will detect it.

🛡️ SAFETY CHECKLIST:
✓ Inspect in person, in daylight
✓ Bring someone with you
✓ Never pay deposit before meeting landlord
✓ Verify landlord's identity card matches deed
✓ Get receipt for any payment
✓ Take photos of the agent during inspection

Reply REPORT if you confirm this is a scam.
Reply HELP for more guidance.`,
    candidates: []
  }
}
```

---

## 7. PAYSTACK INTEGRATION

### 7.1 Initialize Transaction

```javascript
// services/payment/paystack-init.js

async function initializeUnlock(submission_id, user_phone) {
  const reference = `CHECKAM-${submission_id}-${Date.now()}`
  
  const response = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      email: `${user_phone}@checkam.ng`, // Pseudo-email from phone
      amount: 100000, // ₦1,000 in kobo
      reference: reference,
      callback_url: `${process.env.BASE_URL}/verify-payment`,
      metadata: {
        submission_id,
        user_phone,
        custom_fields: [
          {
            display_name: 'CheckAm Unlock',
            variable_name: 'unlock_type',
            value: 'agent_contact'
          }
        ]
      }
    })
  })
  
  const data = await response.json()
  
  if (!data.status) {
    throw new Error('Paystack init failed')
  }
  
  return {
    payment_url: data.data.authorization_url,
    reference: data.data.reference
  }
}
```

### 7.2 Webhook Handler

```javascript
// routes/webhooks/paystack.js

async function paystackWebhookHandler(req, reply) {
  // Verify webhook signature
  const hash = crypto
    .createHmac('sha512', process.env.PAYSTACK_SECRET_KEY)
    .update(JSON.stringify(req.body))
    .digest('hex')
  
  if (hash !== req.headers['x-paystack-signature']) {
    return reply.code(401).send({ error: 'Invalid signature' })
  }
  
  const event = req.body
  
  if (event.event === 'charge.success') {
    const { reference, metadata } = event.data
    
    // Mark submission as paid
    await db.query(
      `UPDATE submissions 
       SET paid_unlock = true, paystack_reference = $1 
       WHERE id = $2`,
      [reference, metadata.submission_id]
    )
    
    // Get unlock details
    const submission = await getSubmission(metadata.submission_id)
    const unlockMessage = formatUnlockMessage(submission)
    
    // Send unlocked details via WhatsApp
    await whatsapp.sendMessage(
      metadata.user_phone,
      unlockMessage
    )
    
    // Log revenue
    await logRevenue({
      amount: event.data.amount,
      reference,
      submission_id: metadata.submission_id
    })
  }
  
  return reply.code(200).send({ status: 'received' })
}
```

---

## 8. ADMIN DASHBOARD API ENDPOINTS

```
Authentication:
POST   /admin/auth/login              { email, password }
POST   /admin/auth/verify-2fa         { token, totp_code }
POST   /admin/auth/logout
POST   /admin/auth/refresh

Stats:
GET    /admin/stats/overview          → total agents, submissions, revenue
GET    /admin/stats/daily             → last 30 days breakdown
GET    /admin/stats/by-platform       → submissions per platform
GET    /admin/stats/by-location       → submissions per Nigerian state

Submissions:
GET    /admin/submissions             → paginated list with filters
GET    /admin/submissions/:id         → full details
GET    /admin/submissions/:id/replay  → re-run forensic analysis

Agents:
GET    /admin/agents                  → paginated list with filters
GET    /admin/agents/:id              → full DNA profile
PATCH  /admin/agents/:id              → update trust score, flag scammer
DELETE /admin/agents/:id              → delete agent (audit logged)
POST   /admin/agents/manual           → manually create agent
POST   /admin/agents/merge            → merge two agent profiles

Seeding:
POST   /admin/seed/single             → add one agent manually
POST   /admin/seed/bulk               → CSV upload
GET    /admin/seed/progress           → seeding stats

Reports:
GET    /admin/reports                 → pending scam reports
PATCH  /admin/reports/:id/approve     → approve report
PATCH  /admin/reports/:id/reject      → reject report

Users:
GET    /admin/users                   → paginated user list
GET    /admin/users/:phone            → user submission history
POST   /admin/users/:phone/block      → block user from bot

System:
GET    /admin/health                  → all service statuses
GET    /admin/queue/stats             → BullMQ queue depth
GET    /admin/logs                    → recent application logs
GET    /admin/audit                   → admin action audit log
```

---

## 9. REAL-TIME DASHBOARD SUBSCRIPTIONS

Using Supabase Realtime, the React dashboard subscribes to:

```javascript
// dashboard/src/hooks/useRealtimeStats.js

// New submissions stream
supabase
  .channel('submissions')
  .on('postgres_changes', 
    { event: 'INSERT', schema: 'public', table: 'submissions' },
    (payload) => {
      updateActivityFeed(payload.new)
      incrementCounter('total_submissions')
    }
  )
  .subscribe()

// New agents stream
supabase
  .channel('agents')
  .on('postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'agents' },
    (payload) => {
      incrementCounter('total_agents')
    }
  )
  .subscribe()

// Revenue stream (paid unlocks)
supabase
  .channel('revenue')
  .on('postgres_changes',
    { event: 'UPDATE', schema: 'public', table: 'submissions', 
      filter: 'paid_unlock=eq.true' },
    (payload) => {
      addRevenue(1000)
    }
  )
  .subscribe()
```

---

## 10. QUEUE JOB SPECIFICATIONS

```javascript
// All BullMQ jobs

// Job: process-submission
// Priority: HIGH
// Retry: 3 times with exponential backoff
// Timeout: 60 seconds
{
  name: 'process-submission',
  data: { user_phone, message_type, content, message_id },
  opts: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    timeout: 60000,
    removeOnComplete: 100,
    removeOnFail: 1000
  }
}

// Job: voice-fingerprint-extraction
// Priority: MEDIUM
// Retry: 2 times
// Timeout: 30 seconds
{
  name: 'voice-fingerprint',
  data: { audio_url, submission_id },
  opts: {
    attempts: 2,
    timeout: 30000
  }
}

// Job: facebook-profile-fetch
// Priority: LOW
// Retry: 5 times with long backoff
// Timeout: 45 seconds
{
  name: 'facebook-fetch',
  data: { profile_url, agent_id },
  opts: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 5000 },
    timeout: 45000
  }
}

// Job: daily-stats-aggregator
// Schedule: Every day at 00:01 WAT
// Cron: '1 0 * * *'
{
  name: 'daily-stats',
  repeat: { cron: '1 0 * * *', tz: 'Africa/Lagos' }
}
```

---

## 11. ERROR HANDLING STRATEGY

```javascript
// Error categories and responses

class CheckAmError extends Error {
  constructor(code, message, userMessage) {
    super(message)
    this.code = code
    this.userMessage = userMessage
  }
}

// Categories:
// SYSTEM_ERROR     → log, alert admin, send generic message to user
// VALIDATION       → return clear error to user
// RATE_LIMITED     → tell user to wait
// PAYMENT_FAILED   → retry, then refund flow
// PLATFORM_BLOCKED → fallback to alternative platform
// CONTENT_INVALID  → ask user to resend

// Example handler
async function handleSubmissionError(error, user_phone) {
  if (error.code === 'CONTENT_INVALID') {
    await whatsapp.sendMessage(user_phone, 
      "❌ I could not read that. Please send:\n" +
      "• A link from Facebook/IG/TikTok/X, OR\n" +
      "• A clear photo/video of the listing\n\n" +
      "Reply HELP if you need assistance.")
    return
  }
  
  if (error.code === 'RATE_LIMITED') {
    await whatsapp.sendMessage(user_phone,
      "⏸️ You've made many requests today.\n" +
      "Please wait 1 hour or upgrade to Premium.")
    return
  }
  
  // Default: log and apologize
  logger.error('Submission error', { error, user_phone })
  await whatsapp.sendMessage(user_phone,
    "⚠️ Something went wrong on our side.\n" +
    "Please try again in 1 minute.\n\n" +
    "If this keeps happening, reply SUPPORT.")
}
```

---

## 12. DEPLOYMENT (Render)

```yaml
# render.yaml

services:
  - type: web
    name: checkam-api
    env: node
    plan: starter
    buildCommand: npm install && npm run build
    startCommand: npm start
    healthCheckPath: /health
    envVars:
      - key: NODE_ENV
        value: production
      - key: WHATSAPP_ACCESS_TOKEN
        sync: false
      - key: SUPABASE_URL
        sync: false
      # ... other env vars
    
  - type: web
    name: checkam-dashboard
    env: static
    buildCommand: cd dashboard && npm install && npm run build
    staticPublishPath: dashboard/dist
    routes:
      - type: rewrite
        source: /*
        destination: /index.html
    
  - type: worker
    name: checkam-worker
    env: node
    plan: starter
    buildCommand: npm install
    startCommand: npm run worker
    envVars:
      - fromGroup: checkam-shared
```

---

## END OF API FLOWS SPEC

This document tells Claude Code exactly how to implement everything.
Companion files:
- forensic-spec-v2.md (the WHAT)
- api-flows.md (the HOW — this file)
- security-checklist.md (the SAFETY)

Hand all three to Claude Code with the README prompt.
Build begins.
