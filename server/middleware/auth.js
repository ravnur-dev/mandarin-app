import { getSupabase } from '../db/supabase.js'

// Validates the Supabase JWT from the Authorization header and attaches
// req.user. See CLAUDE.md "Authentication" and PRD §7. Applied to all /api
// routes except /api/auth/*.
export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : null
    if (!token) {
      return res.status(401).json({ error: 'Missing bearer token' })
    }

    const { data, error } = await getSupabase().auth.getUser(token)
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Invalid or expired token' })
    }

    req.user = data.user

    // Ensure a matching row exists in the app `users` table (Supabase auth users
    // live in auth.users; our domain tables FK to public.users). Idempotent —
    // single-user app, so the cost is negligible.
    await getSupabase()
      .from('users')
      .upsert({ id: data.user.id, email: data.user.email }, { onConflict: 'id', ignoreDuplicates: true })

    next()
  } catch (err) {
    return res.status(401).json({ error: 'Authentication failed', detail: err.message })
  }
}
