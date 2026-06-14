# Instagram Cookies for CheckAm

## Why this is needed

Instagram blocks anonymous video downloads. Without authenticated cookies, every
Reel submission to CheckAm logs `images: 0, frames: 0, hasAudio: false` because
yt-dlp gets a "login required" response. That means:

- No phone numbers extracted from video frames
- No image pHash fingerprints
- No voice fingerprints
- No videographer style detection

Setting `INSTAGRAM_COOKIES_B64` on Render unblocks all of that for the entire system.

## One-time setup (5 minutes)

### Step 1 — Create a throwaway Instagram account

DO NOT use your personal IG. Create a fresh account just for CheckAm:

1. instagram.com → Sign up
2. Confirm email
3. Log in via desktop browser (Chrome / Firefox)

This account will be the "scraper" identity. Instagram may flag it later — that's fine,
just rotate to a new one when it stops working.

### Step 2 — Export cookies.txt

**Easiest method — browser extension:**

1. Install [Get cookies.txt LOCALLY](https://chromewebstore.google.com/detail/get-cookies-locally/cclelndahbckbenkjhflpdbgdldlbecc) for Chrome
   (or [cookies.txt](https://addons.mozilla.org/en-US/firefox/addon/cookies-txt/) for Firefox)
2. Open instagram.com (logged in)
3. Click the extension icon → Export → "Current site"
4. Save the downloaded file (e.g. `instagram.com_cookies.txt`)

### Step 3 — Encode to base64

On Windows PowerShell:
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\instagram.com_cookies.txt"))
```

On macOS / Linux:
```bash
base64 -w 0 instagram.com_cookies.txt
```

Copy the entire output (one long line, no whitespace).

### Step 4 — Add to Render

1. Render dashboard → `checkam-api` service → Environment
2. **Add environment variable:**
   - Key: `INSTAGRAM_COOKIES_B64`
   - Value: paste the base64 string from Step 3
3. Save → service auto-redeploys
4. Repeat for `checkam-worker` service (it's wired to inherit, but verify it shows up)

### Step 5 — Verify it works

After redeploy, check Render logs at startup. You should see:
```
media binary availability { ytdlp: true, ffmpeg: true, fpcalc: true }
instagram cookies file initialised { path: '/tmp/checkam-ig-cookies.txt' }
```

NOT:
```
INSTAGRAM_COOKIES_B64 not set — Instagram Reel downloads will fail
```

Then send a test Reel URL via WhatsApp. The `media pipeline resolved` log line
should now show `images: > 0, frames: > 0, hasAudio: true`.

## Rotation

Instagram cookies expire roughly every 30-90 days, or when Instagram detects bot
behavior on the scraper account. When downloads start failing again:

1. Log in to the throwaway IG account again
2. Re-export cookies.txt
3. Re-base64 + paste into Render env
4. Save

Set a calendar reminder for ~60 days from setup.

## Why a separate account?

If you use your personal Instagram cookies and the account gets banned, you lose
your real account. The throwaway account is disposable.
