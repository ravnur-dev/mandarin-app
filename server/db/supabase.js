import { createClient } from '@supabase/supabase-js'

// Service role client — server-only. Never expose the service role key to the
// client (CLAUDE.md rule #10). Constructed lazily so the server can boot with
// placeholder env values during scaffolding.
let _client = null

export function getSupabase() {
  if (_client) return _client

  const url = process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error(
      'Supabase not configured: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server/.env',
    )
  }

  _client = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  return _client
}
