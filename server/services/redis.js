import { Redis } from '@upstash/redis'

// Upstash Redis over REST (CLAUDE.md — no TCP client). Constructed lazily so
// the server can boot with placeholder env during scaffolding.
//
// Keys in use:
//   flashcards:due:{userId}   — vocab IDs due today (nightly cron, TTL 48h)
//   story:annotation:{storyId} — cached annotation JSON (permanent, no TTL)
let _redis = null

export function getRedis() {
  if (_redis) return _redis

  const url = process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) {
    throw new Error(
      'Redis not configured: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in server/.env',
    )
  }

  _redis = new Redis({ url, token })
  return _redis
}
