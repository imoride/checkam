'use strict'

// Account-level metadata: handle age, friend/follower count, bio keywords,
// past listing volume. Platform-specific fetchers (Phase 3) hydrate this.

function isThrowaway({ accountAgeDays, followerCount, postCount, hasProfilePic } = {}) {
  if (accountAgeDays != null && accountAgeDays < 30) return true
  if (followerCount != null && followerCount < 10 && postCount != null && postCount < 5) return true
  if (hasProfilePic === false) return true
  return false
}

async function extract({ handle, platform, account } = {}) {
  if (!account) {
    return { signal_type: 'account_metadata', value: null, confidence: 0 }
  }
  const value = {
    handle: handle || null,
    platform: platform || null,
    account_age_days: account.accountAgeDays ?? null,
    follower_count: account.followerCount ?? null,
    post_count: account.postCount ?? null,
    has_profile_pic: account.hasProfilePic ?? null,
    bio: account.bio ?? null,
    throwaway_score: isThrowaway(account) ? 90 : 10
  }
  return {
    signal_type: 'account_metadata',
    value,
    confidence: 80
  }
}

module.exports = { extract, isThrowaway }
