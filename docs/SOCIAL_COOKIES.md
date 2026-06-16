# Social Platform Cookies for CheckAm

## Why this is needed

Instagram and TikTok both block anonymous video downloads. Without authenticated
cookies, every Reel / TikTok submission to CheckAm logs `images: 0, frames: 0,
hasAudio: false` because yt-dlp gets a "login required" or "captcha required"
response. That means:

- No phone numbers extracted from video frames
- No image pHash fingerprints
- No voice fingerprints
- No videographer style detection
- No audio chromaprint cross-match

Setting cookies for Instagram and TikTok unblocks the forensic pipeline for both
platforms.

## PREFERRED METHOD — Supabase Storage bucket (handles large cookie jars)

TikTok cookie files are ~500KB, which exceeds Render's environment-variable size
limit ("argument list too long"). Store the file in the private `scraper-cookies`
Supabase Storage bucket instead and point a small env var at its path.

### Step 1 — Export cookies.txt (see per-platform steps below)

### Step 2 — Upload to the `scraper-cookies` bucket

Supabase Dashboard → Storage → `scraper-cookies` bucket → Upload file.
Suggested object paths:
- TikTok: `tiktok/cookies.txt`
- Instagram: `instagram/cookies.txt`

(The bucket is private — only the service-role key can read it, which the bot uses.)

### Step 3 — Set the path env var on Render

Render → `checkam-api` → Environment:
- `TIKTOK_COOKIES_BUCKET_PATH` = `tiktok/cookies.txt`
- `INSTAGRAM_COOKIES_BUCKET_PATH` = `instagram/cookies.txt`
- `SCRAPER_COOKIES_BUCKET` = `scraper-cookies` (already defaulted)

The bot downloads the file from Storage to `/tmp` on first use and caches it.
Startup logs show: `cookies downloaded from Supabase Storage { kind: 'tiktok', bytes: 493000 }`.

### TikTok rate limiting (automatic)

Once cookies work, the bot enforces a minimum 60-second gap between any two
TikTok-bound requests, plus 10-30s random jitter, so the scraper account looks
human and avoids captcha/ban. You'll see `throttling TikTok request` in the logs
when two TikTok submissions arrive close together.

---

## LEGACY METHOD — base64 env var (only for small Instagram jars)

`INSTAGRAM_COOKIES_B64` / `TIKTOK_COOKIES_B64` still work but only if the encoded
string fits under Render's env limit (~256KB). TikTok jars almost always exceed
this — use the bucket method above for TikTok.

## One-time setup per platform (~5 minutes each)

### Step 1 — Create a throwaway account on the platform

DO NOT use your personal account. Create a fresh account just for CheckAm:

- **Instagram:** instagram.com → Sign up
- **TikTok:** tiktok.com → Sign up

Confirm email. Log in via a **desktop browser** (Chrome / Firefox).

This account is the "scraper" identity. The platform may flag it later — fine,
just rotate to a new account when downloads start failing.

### Step 2 — Export cookies.txt

**Browser extension (easiest):**

1. Install **"Get cookies.txt LOCALLY"** for [Chrome](https://chromewebstore.google.com/detail/get-cookies-locally/cclelndahbckbenkjhflpdbgdldlbecc)
   or **"cookies.txt"** for [Firefox](https://addons.mozilla.org/en-US/firefox/addon/cookies-txt/)
2. Open the platform (instagram.com or tiktok.com) while logged in
3. Click the extension icon → Export → "Current site"
4. Save the downloaded file (e.g. `instagram.com_cookies.txt` or `tiktok.com_cookies.txt`)

### Step 3 — Encode to base64

**Windows PowerShell:**
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\instagram.com_cookies.txt"))
```

**macOS / Linux:**
```bash
base64 -w 0 instagram.com_cookies.txt
```

Copy the entire output (one long line, no whitespace).

### Step 4 — Add to Render

1. Render dashboard → `checkam-api` service → Environment
2. **Add environment variable:**
   - For Instagram: key `INSTAGRAM_COOKIES_B64`, value = base64 from Step 3
   - For TikTok: key `TIKTOK_COOKIES_B64`, value = base64 from Step 3
3. Save → service auto-redeploys
4. Worker inherits both via `fromService` (already wired in `render.yaml`)

### Step 5 — Verify

After redeploy, Render startup logs should show:
```
instagram cookies file initialised { path: '/tmp/checkam-instagram-cookies.txt' }
tiktok cookies file initialised { path: '/tmp/checkam-tiktok-cookies.txt' }
media binary availability { ytdlp: true, ffmpeg: true, fpcalc: true }
```

NOT:
```
INSTAGRAM_COOKIES_B64 not set — Instagram Reel downloads will fail
TIKTOK_COOKIES_B64 not set — TikTok downloads may fail
```

Then send a test URL via WhatsApp. The `media pipeline resolved` log line should
show `images: > 0, frames: > 0, hasAudio: true` on both platforms.

## Rotation

Cookies expire every 30-90 days, or when the platform detects bot behavior on
the scraper account. When downloads start failing:

1. Log into the throwaway account again
2. Re-export cookies.txt
3. Re-base64 + paste into Render env
4. Save

Set a calendar reminder for ~60 days from each setup.

## Why a separate account?

If you use your personal account's cookies and the account gets banned, you
lose your real account. The throwaway is disposable. Don't post anything from
the scraper accounts — they exist solely to keep an authenticated session alive.
