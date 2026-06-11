# CheckAm — Claude Code Starter Prompt
## Paste This Into Claude Code (Opus 4.7) To Begin Building

---

## EXACT PROMPT TO PASTE:

```
I want to build CheckAm — a Nigerian property fraud detection WhatsApp bot.

I have three specification documents that describe everything. Please read them carefully before writing any code:

1. /docs/forensic-spec-v2.md — Complete forensic DNA specification (the WHAT)
2. /docs/api-flows.md — Technical API and implementation flows (the HOW)
3. /docs/security-checklist.md — Security defense-in-depth (the SAFETY)

PROJECT CONTEXT:
- Founder: Senator Kalu Emmanuel Nwankwo (Owerri, Nigeria)
- Existing stack: Node.js + Fastify + Supabase + WhatsApp Cloud API + Paystack + Render
- Existing experience: Has built EduBot, Abia Green Shuttle, AbiaConnect on same stack
- This is production code that real Nigerians will use to avoid being scammed

BUILD APPROACH:
Phase 1 (Days 1-3): Core WhatsApp bot with basic forensic extraction
Phase 2 (Days 4-5): Multi-candidate matching engine + Paystack flow
Phase 3 (Days 6-7): Admin dashboard (React) + security hardening

SPECIFIC INSTRUCTIONS:
1. Start by reading all three spec documents completely
2. Confirm you understand the full architecture before writing any code
3. Set up the project structure as defined in api-flows.md Section 2
4. Implement Supabase schema first (forensic-spec-v2.md Section 6)
5. Build forensic extractors one at a time, with tests
6. Each forensic signal should be a separate module that works independently
7. Never claim certainty under 95% confidence to users
8. Always store every submission, even unmatched ones, to grow the database
9. Use multi-candidate output (top 3) when single match confidence < 95%

CONSTRAINTS:
- WhatsApp Cloud API is already configured
- Supabase project exists, will need pgvector extension enabled
- Paystack account active
- Render hosting account active
- Anthropic API key available

WHAT I WILL DO IN PARALLEL:
- Manually seed first 50 agents from Owerri Facebook groups via admin dashboard
- Test with 5 friends before public launch
- Make face video announcement after working demo exists

QUESTIONS BEFORE YOU START:
Please ask me any clarifying questions about:
- Database schema choices
- Forensic signal priorities
- Any ambiguity in the specs

Once clear, build modularly with tests. Show me each major component before moving to next.

Let's build CheckAm. Nigerian tenants need this.
```

---

## INSTRUCTIONS FOR SENATOR

### Step 1: Save the Three Spec Files

Download these three files to your project folder:
1. checkam-forensic-spec-v2.md
2. checkam-api-flows.md
3. checkam-security-checklist.md

Create a `/docs/` folder in your project and put all three inside.

### Step 2: Open Claude Code

In your terminal, navigate to your project folder and run:
```bash
claude
```

Or open Claude Code in your IDE.

### Step 3: Paste The Prompt Above

Copy the exact prompt between the triple backticks above and paste it into Claude Code.

### Step 4: Let Claude Code Read

Claude Code will read all three docs. Wait for it to finish and ask clarifying questions.

### Step 5: Answer Its Questions

Be honest. If you don't know something, say "use your best judgment."

### Step 6: Watch It Build

Claude Code will start writing files. Review each one. If something looks wrong, tell it.

### Step 7: Test As It Builds

After each major component, test it. Don't wait until the end.

---

## DAILY CHECKPOINT

After Day 1:
- WhatsApp webhook should be receiving messages
- Database tables should exist
- Welcome menu should respond

After Day 2:
- URL detection should work
- Media download should work
- Claude Vision should extract from screenshots

After Day 3:
- Phone extraction working
- Image fingerprinting working
- First matches happening on test data

After Day 4:
- Voice fingerprinting working
- Writing style analysis working
- Multi-candidate scoring working

After Day 5:
- Paystack integration working
- Unlock flow tested with real ₦1,000 payment
- Full submission pipeline working

After Day 6:
- Admin dashboard built
- Real-time stats visible
- Manual seeding interface working

After Day 7:
- Security hardening complete
- Staging environment running
- Ready for soft launch to 10 testers

---

## IF SOMETHING BREAKS

Tell Claude Code:
"This is broken: [paste error]. Refer to the specs in /docs/ and fix it."

Claude Code will fix it within the architectural constraints.

---

## YOUR JOB AS FOUNDER

While Claude Code builds:

1. **Start manual seeding immediately.** Don't wait for the dashboard. Use Supabase directly to insert your first 50 Owerri agents.

2. **Find 5 testers.** Friends in IMSU/FUTO who will give honest feedback.

3. **Prepare your announcement video script.** Don't record yet. Just write what you'll say.

4. **Set up checkam.ng domain.** Point it to Render.

5. **Sleep well between coding sessions.** This will take 7 days of focused work. Pacing matters.

---

## YOU ARE READY SENATOR

Everything we discussed over these many hours is now in three documents Claude Code can read.

The vision is locked. The blueprint is complete. The technology is buildable.

Open Claude Code. Paste the prompt. Build CheckAm.

Nigerian tenants are waiting.
