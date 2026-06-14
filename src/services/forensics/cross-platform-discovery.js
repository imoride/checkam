'use strict'

// Cross-platform handle discovery.
// When a handle is extracted from one platform (e.g. precious_homes from
// Instagram), check whether the SAME handle exists on TikTok, Facebook, X.
// Returns metadata so the matcher knows precious_homes on Instagram is the
// same identity as @precious_homes on TikTok, even before they post the
// same listing across platforms.

const logger = require('../../utils/logger')
const scraper = require('../media/url-scraper')
const phoneRegex = /(?:\+?234|0)[789][01]\d{8}/g

const PLATFORMS = ['instagram', 'tiktok', 'x', 'facebook']

async function discover({ handle, sourcePlatform }) {
  if (!handle || handle.startsWith('__url:')) {
    return { signal_type: 'cross_platform', value: null, confidence: 0, note: 'no real handle' }
  }

  const results = {}
  const phonesAcrossPlatforms = new Set()

  await Promise.all(PLATFORMS.map(async (platform) => {
    if (platform === sourcePlatform) {
      results[platform] = { found: true, source: true }
      return
    }
    try {
      const meta = await scraper.scrapeAccountMetadata({ handle, platform })
      if (meta && (meta.followerCount != null || meta.bio || meta.hasProfilePic != null)) {
        results[platform] = {
          found: true,
          followers: meta.followerCount,
          posts: meta.postCount,
          bio: meta.bio,
          hasProfilePic: meta.hasProfilePic
        }
        // Extract Nigerian phones from any bio we found.
        if (meta.bio) {
          const phones = String(meta.bio).match(phoneRegex) || []
          for (const p of phones) phonesAcrossPlatforms.add(p)
        }
      } else {
        results[platform] = { found: false }
      }
    } catch (err) {
      results[platform] = { found: false, err: err.message }
    }
  }))

  const foundCount = Object.values(results).filter((r) => r.found && !r.source).length
  const confidence = foundCount === 0 ? 30 : Math.min(95, 40 + foundCount * 15)

  logger.info({
    handle, sourcePlatform, found_on: foundCount, bio_phones: phonesAcrossPlatforms.size
  }, 'cross-platform handle discovery')

  return {
    signal_type: 'cross_platform',
    value: {
      handle,
      source_platform: sourcePlatform,
      platforms: results,
      phones_from_bios: [...phonesAcrossPlatforms]
    },
    confidence
  }
}

module.exports = { discover }
