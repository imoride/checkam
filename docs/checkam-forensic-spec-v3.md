# CheckAm v3 — Final Build Specification
## Three Products in One Platform

**Founder:** Senator Kalu Emmanuel Nwankwo
**Version:** 3.0 — Production Ready
**Build with:** Claude Code (Opus 4.7)
**Companion files:** api-flows.md, security-checklist.md

---

## CHANGES FROM v2 → v3 (Senator's Final Additions)

CheckAm is now THREE products in one platform:

1. **CheckAm Detect** — Verify any property listing (original v2 feature)
2. **CheckAm Report** — Community scammer database with voice flagging (NEW)
3. **CheckAm Find** — Discover trusted agents by area (NEW)

Plus: **Rental Status Tracking** — Mark listings as rented out (NEW)

---

## 1. THE THREE PRODUCTS — UNIFIED VISION

### Product 1: CheckAm Detect
*"Is this listing safe?"*

User pastes a link or forwards an image. Bot extracts forensic DNA, matches against database, returns verdict with confidence + multi-candidate options.

**Pricing:** ₦1,000 per unlock

### Product 2: CheckAm Report  
*"This person scammed me."*

User forwards a scammer's voice note, message, or screenshot. Bot extracts voice fingerprint and other DNA, permanently tags this person as a known scammer. Future submissions matching this DNA get a STRONG WARNING.

**Pricing:** FREE (community service that strengthens database)

### Product 3: CheckAm Find
*"I need a house in MCC, Owerri. Who can help?"*

User tells bot their target area. Bot returns ranked list of agents who specialize in that area based on our forensic database — trust score, listing count, scam reports.

**Pricing:** ₦500 per area search

---

## 2. RENTAL STATUS TRACKING (NEW)

### The Problem
User pays ₦1,000 to unlock a contact. They travel to inspect. House is already rented out. They lose time and inspection fees.

### The Solution
Every property in our database has a status field:
- **AVAILABLE** (default) — listing appears active
- **RENTED_REPORTED** — a CheckAm user reported it as rented out
- **RENTED_CONFIRMED** — multiple users reported it OR agent updated status
- **SUSPICIOUS** — patterns suggest the listing is fake/bait

### How It Works

**Path 1: User Self-Report**
After paying for an unlock and inspecting, the bot follows up:
```
Bot (24 hours after unlock):
"Hi! Yesterday you unlocked a listing for [property]. 
How did the inspection go?

1️⃣ Got the house ✓
2️⃣ Still considering
3️⃣ House already rented out 🚫
4️⃣ It was a scam ⚠️"
```

If user replies 3 → mark listing as RENTED_REPORTED
If user replies 4 → trigger scammer flagging flow

**Path 2: Anyone Submitting Same Property Later**
When new user submits a property already marked rented:
```
⚠️ STATUS WARNING

This property was reported as rented out on 
[date] by another CheckAm user.

Last verified inspection: [date]
[Number] users have reported this status.

Before paying ₦1,000 to unlock the contact:
✓ Ask the agent if THIS specific unit is available
✓ Request a fresh video tour with today's date visible
✓ Do not pay inspection fee until availability confirmed
```

### Database Schema Addition

```sql
-- Add to listings table
ALTER TABLE listings ADD COLUMN rental_status TEXT DEFAULT 'available';
ALTER TABLE listings ADD COLUMN status_updated_at TIMESTAMPTZ;
ALTER TABLE listings ADD COLUMN status_reports_count INTEGER DEFAULT 0;

-- New table: status reports
CREATE TABLE listing_status_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID REFERENCES listings(id),
  reporter_phone_hash TEXT,
  reported_status TEXT, -- rented, scam, available, suspicious
  inspection_date DATE,
  notes TEXT,
  evidence_urls TEXT[],
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 3. SCAMMER VOICE FORWARDING (NEW)

### The Power Of This Feature

When a Nigerian agent scams someone, they usually:
1. Send voice notes (asking for inspection fees, transport money, "cab man")
2. Use the same voice across multiple scams
3. Change names/phone numbers when caught
4. Cannot easily change their voice

By capturing their voice fingerprint when victims report them, we build a permanent voice-based scammer registry. They cannot escape it by changing names.

### The Flow

**Step 1: User Reports Scam**
```
User: "Someone scammed me, here's their voice note"
       [forwards voice note]

Bot: "I am so sorry this happened to you. 
     Let me record this for protection of other Nigerians.
     
     Please tell me:
     1️⃣ How much did you lose? (₦)
     2️⃣ Their phone number (if you have it)
     3️⃣ The area/property they claimed
     4️⃣ Brief description of what happened"
```

**Step 2: Forensic Extraction**
- Extract voice embedding from the voice note
- Store in `scammer_voice_embeddings` table
- Extract any phone numbers mentioned
- Save all evidence

**Step 3: Database Cross-Check**
- Compare voice against all known agents in database
- If match found → flag that agent profile as SCAMMER
- If no match → create new "scammer-only" profile

**Step 4: Future Protection**
When ANY future submission's voice matches:
```
🚨 EXTREME WARNING — KNOWN SCAMMER

The voice in this video matches a person 
reported for scamming on [date].

Previous victim lost: ₦[amount]
Reports against this voice: [count]

DO NOT ENGAGE.

If you have already paid, contact:
EFCC Hotline: 0809 326 3322
Nigerian Police Force: 112

Reply REPORT_NEW if you were also affected.
```

### Database Schema Addition

```sql
-- New table: scammer voice fingerprints
CREATE TABLE scammer_voice_embeddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  embedding vector(192),
  linked_agent_id UUID REFERENCES agents(id), -- if matched to known agent
  total_reports INTEGER DEFAULT 1,
  total_losses_naira BIGINT DEFAULT 0,
  first_reported TIMESTAMPTZ DEFAULT NOW(),
  last_reported TIMESTAMPTZ DEFAULT NOW(),
  audio_evidence_urls TEXT[],
  status TEXT DEFAULT 'active' -- active, investigating, resolved
);

-- New table: scam incident reports
CREATE TABLE scam_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_phone_hash TEXT,
  scammer_voice_id UUID REFERENCES scammer_voice_embeddings(id),
  scammer_phone TEXT,
  scammer_name_used TEXT,
  amount_lost_naira BIGINT,
  property_claimed TEXT,
  area TEXT,
  incident_date DATE,
  description TEXT,
  voice_evidence_url TEXT,
  screenshot_evidence_urls TEXT[],
  status TEXT DEFAULT 'pending', -- pending, verified, escalated
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Voice Matching Logic Addition

In the matching engine, add scammer check FIRST:

```javascript
// services/matching/scammer-check.js

async function checkScammerDatabase(voiceEmbedding) {
  if (!voiceEmbedding) return null
  
  const matches = await db.query(
    `SELECT sve.*, 
            1 - (sve.embedding <=> $1::vector) as similarity
     FROM scammer_voice_embeddings sve
     WHERE 1 - (sve.embedding <=> $1::vector) > 0.80
     ORDER BY similarity DESC
     LIMIT 1`,
    [voiceEmbedding]
  )
  
  if (matches.length > 0 && matches[0].similarity > 0.85) {
    return {
      is_scammer: true,
      confidence: matches[0].similarity,
      total_reports: matches[0].total_reports,
      total_losses: matches[0].total_losses_naira,
      first_reported: matches[0].first_reported
    }
  }
  
  return null
}

// In main matching pipeline:
async function matchSubmission(signals) {
  // CHECK SCAMMER DATABASE FIRST
  if (signals.voice?.value) {
    const scammerMatch = await checkScammerDatabase(signals.voice.value)
    if (scammerMatch) {
      return {
        verdict_type: 'KNOWN_SCAMMER',
        ...scammerMatch
      }
    }
  }
  
  // Continue with normal matching
  return findRegularMatches(signals)
}
```

---

## 4. AGENT DISCOVERY BY AREA (NEW)

### The Vision
Tenants come to CheckAm BEFORE they find a suspicious listing. They tell us where they want to live. We tell them which agents to trust in that area.

This makes CheckAm the **entry point** to renting in Nigeria.

### The Flow

**Step 1: User Initiates Search**
```
User: FIND

Bot: "I'll help you find trusted agents.
     
     Where do you want to rent?
     Please send: City, Area (e.g., 'Owerri, MCC')"

User: "Owerri, MCC"

Bot: "What kind of property?
     1️⃣ Self-contain
     2️⃣ 1-bedroom flat
     3️⃣ 2-bedroom flat
     4️⃣ 3-bedroom flat
     5️⃣ Anything"

User: "2"

Bot: "Budget range?
     1️⃣ Below ₦300,000
     2️⃣ ₦300,000 - ₦500,000
     3️⃣ ₦500,000 - ₦800,000
     4️⃣ Above ₦800,000
     5️⃣ Open to any"

User: "2"
```

**Step 2: Search Database**
Query agents who:
- Have posted listings in target area
- Match property type
- Match budget range
- Have not been flagged as scammers
- Sorted by trust score and area match percentage

**Step 3: Free Preview**
```
Bot: "I found 8 agents who specialize in MCC, Owerri 
     for 2-bedroom flats in ₦300-500k range.

     🥇 Agent A — 94% area expertise
        ✓ 23 listings in MCC last 6 months
        ✓ Trust score: 87/100
        ✓ No scam reports

     🥈 Agent B — 82% area expertise  
        ✓ 17 listings in MCC last 6 months
        ✓ Trust score: 79/100
        ✓ No scam reports
        
     🥉 Agent C — 71% area expertise
        ✓ 12 listings in MCC last 6 months
        ✓ Trust score: 73/100
        ⚠️ 1 minor complaint resolved

     [+5 more agents]

     🔓 Pay ₦500 to unlock contact details 
        of all 8 agents."
```

**Step 4: After Payment**
```
Bot: "Here are your 8 verified agents for MCC, Owerri:

     1. Agent A
        📞 0803-XXX-1234
        📱 WhatsApp: same
        📍 Operates: MCC, Wetheral, World Bank
        🏠 Recent listings: 2-bed at ₦450k, 2-bed at ₦380k
        
     2. Agent B
        📞 0805-XXX-5678
        ...
     
     [Continue for all 8]

     ⚠️ SAFETY REMINDERS:
     ✓ Verify before paying inspection fees
     ✓ Inspect in person, in daylight
     ✓ Confirm specific unit is available
     ✓ Report any scammer to CheckAm immediately
     
     We track your inspection outcomes to keep 
     this database safe for future Nigerians."
```

### How "Area Expertise" Is Calculated

```javascript
function calculateAreaExpertise(agent, target_area) {
  const all_listings = agent.listings
  const area_listings = all_listings.filter(l => 
    l.location.includes(target_area)
  )
  
  // Base score: percentage of listings in target area
  const concentration = area_listings.length / all_listings.length
  
  // Recency bonus: prefer agents active in last 90 days
  const recent_in_area = area_listings.filter(l => 
    daysSince(l.created_at) < 90
  ).length
  const recency_bonus = Math.min(20, recent_in_area * 2)
  
  // Volume requirement: minimum 5 listings to qualify
  if (area_listings.length < 5) return 0
  
  // Final score (0-100)
  return Math.min(100, (concentration * 80) + recency_bonus)
}
```

### Database Schema Addition

```sql
-- Add to listings table
ALTER TABLE listings ADD COLUMN area_normalized TEXT;
ALTER TABLE listings ADD COLUMN city TEXT;
ALTER TABLE listings ADD COLUMN property_size TEXT; -- self-con, 1-bed, etc

-- New table: agent specialization (computed periodically)
CREATE TABLE agent_specializations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID REFERENCES agents(id),
  city TEXT,
  area TEXT,
  listings_count INTEGER,
  recent_listings_90d INTEGER,
  avg_price_naira BIGINT,
  expertise_score INTEGER, -- 0-100
  property_types JSONB,
  last_calculated TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_specializations_lookup 
  ON agent_specializations(city, area, expertise_score DESC);

-- New table: area searches (analytics)
CREATE TABLE area_searches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_phone_hash TEXT,
  city TEXT,
  area TEXT,
  property_type TEXT,
  budget_min BIGINT,
  budget_max BIGINT,
  results_returned INTEGER,
  paid_unlock BOOLEAN DEFAULT FALSE,
  paystack_reference TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 5. UPDATED PRICING (v3 FINAL)

| Action | Price |
|---|---|
| Submit listing for verification | FREE |
| Free verification preview | FREE |
| Unlock confirmed contact (single) | ₦1,000 |
| Unlock multi-candidate list (up to 3) | ₦1,000 |
| Report scammer (voice/evidence) | FREE |
| Find agents by area (preview) | FREE |
| Unlock area agent contacts (up to 8) | ₦500 |
| Status update (mark rented/scam) | FREE |
| Monthly unlimited subscription | ₦3,000/month (future) |
| Verified Agent badge subscription | ₦5,000/month (future) |

---

## 6. UPDATED WELCOME MENU

When new user messages bot first time:

```
👋 Welcome to CheckAm

Nigeria's housing trust platform.
We protect you from rental scams.

What do you need?

1️⃣ 🔍 CHECK a listing
   Paste a link or send screenshot
   We verify if it is genuine

2️⃣ 🏠 FIND agents in your area  
   Get list of trusted agents
   for your target location

3️⃣ ⚠️ REPORT a scammer
   Send voice notes/evidence
   Protect other Nigerians

4️⃣ ℹ️ HOW it works
   Learn about CheckAm

5️⃣ 📞 SUPPORT
   Talk to our team

Reply with 1, 2, 3, 4 or 5
```

---

## 7. UPDATED MATCHING PIPELINE WITH ALL THREE FEATURES

```
USER SUBMISSION ARRIVES
        ↓
1. Quick reply: "🔍 Analyzing..."
        ↓
2. Extract all 10 forensic signals
        ↓
3. CHECK SCAMMER DATABASE FIRST (voice)
   ├─ If match → RETURN SCAMMER WARNING ⚠️
   └─ If no match → continue
        ↓
4. CHECK RENTAL STATUS
   ├─ If listing marked rented → ADD WARNING
   └─ If listing marked scam → STRONG WARNING
        ↓
5. RUN STANDARD MATCHING
   ├─ Top match >95% → CONFIRMED MATCH verdict
   ├─ Top match 50-94% → MULTI-CANDIDATE verdict
   ├─ Top match 25-49% → WEAK SIGNAL verdict
   └─ No match → NEW LISTING verdict
        ↓
6. STORE everything in database
   - Submission record
   - Extracted signals
   - Created or updated agent profile
        ↓
7. SEND RESPONSE
   - Free preview
   - Paystack link if applicable
   - Safety guidance always included
        ↓
8. SCHEDULE FOLLOW-UP
   - 24h later: "How did inspection go?"
   - Captures rental status updates
```

---

## 8. UPDATED ADMIN DASHBOARD (v3)

Add to existing dashboard:

**Page 9: Scammer Registry**
- All voice-based scammer profiles
- Total reports per scammer
- Total losses tracked
- Cross-reference with regular agent database
- Mark as resolved when scammer rehabilitates
- Export for law enforcement

**Page 10: Area Heat Map**
- Visual map of Nigeria
- Click any city to see agent count
- See top-searched areas
- Identify market gaps (high search, low agent supply)
- Strategic expansion planning

**Page 11: Listing Status Tracker**
- All listings marked rented/scam
- Status update history
- Pattern detection (suspicious clusters)
- Follow-up success rates

**Page 12: Search Analytics**
- Most-searched areas
- Most-searched property types
- Conversion rates (search → unlock)
- Reveals where to focus database growth

---

## 9. THE COMPLETE PRODUCT VISION

CheckAm is now the trust layer for Nigerian property:

**Day 1 of any rental search:**
Tenant opens WhatsApp → messages CheckAm → asks for agents in their area → gets trusted list with safety scores.

**Day 5 (after inspection):**
Tenant returns to CheckAm → confirms house was real → bot rewards their helpfulness → database gets stronger.

**When fraud happens:**
Victim forwards voice note → CheckAm permanently marks the scammer → next victim is warned automatically.

**For legitimate agents:**
They see CheckAm sending them qualified leads. They self-register voluntarily. Verified badge becomes status symbol. Whole market becomes safer.

**For Nigeria:**
EFCC, Nigerian Police Force, state governments use CheckAm data to track property scammers. CheckAm becomes infrastructure.

This is no longer a side project. This is national impact.

---

## 10. UPDATED BUILD ORDER FOR CLAUDE CODE

```
Days 1-2: Core skeleton
- Database schema (all tables)
- WhatsApp webhook
- Welcome menu with 5 options
- Routing to 3 product flows

Days 3-4: Forensic engine
- All 10 signal extractors
- Multi-candidate matching
- Scammer voice check (first priority in match)
- Rental status check

Days 5-6: Three product flows
- CheckAm Detect (existing)
- CheckAm Find (new)
- CheckAm Report (new)
- Paystack integration for all paid flows

Day 7: Admin dashboard
- All 12 pages
- Real-time updates
- Manual seeding interface

Days 8-10: Polish + Security
- Security hardening (per checklist)
- Rate limiting
- Error handling
- Staging environment

Day 11: Testing
- Internal testing with Senator
- 5-friend soft launch
- Bug fixes

Day 12-14: Manual database seeding
- Senator + helpers add first 200 agents
- Cover all Owerri property Facebook groups

Day 15: Public Launch
- Face video announcement
- WhatsApp number shared publicly
```

---

## END OF SPEC v3

This is the complete CheckAm.

Three products. One platform. Built on forensic intelligence.

Save this file as `/docs/forensic-spec-v3.md` alongside the other two specs.

Then open Claude Code.
