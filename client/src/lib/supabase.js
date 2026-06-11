import { createClient } from '@supabase/supabase-js'

// Browser Supabase client — anon key ONLY. The service role key never reaches
// the frontend (CLAUDE.md rule #10). Used for auth (PRD §7).
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
)
