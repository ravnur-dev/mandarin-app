import { Router } from 'express'
import { getSupabase } from '../db/supabase.js'
import { getJournalFeedback } from '../services/claude.js'

// Journal routes (PRD §6). Mounted at /api/journal. The service-role client
// bypasses RLS, so every query is explicitly scoped to req.user.id.
const router = Router()

// Map the journal feedback grammar_flags status to the grammar_concepts status
// CHECK constraint ('introduced','practicing','mastered').
function mapGrammarStatus(flagStatus) {
  if (flagStatus === 'introduced') return 'introduced'
  return 'practicing' // 'practiced' and 'error' both indicate active work
}

// POST /api/journal/entries — create an entry, get AI feedback, persist it.
router.post('/entries', async (req, res) => {
  const sb = getSupabase()
  const userId = req.user.id
  const text = (req.body?.content || '').trim()
  if (!text) return res.status(400).json({ error: 'content is required' })

  // 1. Persist the raw entry first so nothing is lost if feedback fails.
  const { data: entry, error: insertErr } = await sb
    .from('journal_entries')
    .insert({ user_id: userId, content_original: text })
    .select()
    .single()
  if (insertErr) return res.status(500).json({ error: insertErr.message })

  // 2. Gather context for the AI call: known vocab + grammar history.
  const [{ data: vocab }, { data: grammar }] = await Promise.all([
    sb.from('vocab_items').select('hanzi,pinyin,english').eq('user_id', userId),
    sb.from('grammar_concepts').select('concept_key,status').eq('user_id', userId),
  ])

  // 3. Call Claude for structured feedback (JSON parse guarded — rule #3).
  let feedback
  try {
    feedback = await getJournalFeedback({
      entryText: text,
      vocabList: (vocab || []).map((v) => ({ hanzi: v.hanzi, pinyin: v.pinyin, english: v.english })),
      grammarHistory: (grammar || []).map((g) => ({ concept: g.concept_key, status: g.status })),
    })
  } catch (err) {
    return res.status(500).json({ error: 'Failed to get feedback', detail: err.message, entry })
  }

  // 4. Persist feedback onto the entry.
  const { data: updated, error: updateErr } = await sb
    .from('journal_entries')
    .update({
      corrections: feedback.corrections ?? [],
      scores: feedback.scores ?? null,
      overall_feedback: feedback.overall_feedback ?? null,
    })
    .eq('id', entry.id)
    .eq('user_id', userId)
    .select()
    .single()
  if (updateErr) return res.status(500).json({ error: updateErr.message })

  // 5. Record grammar concepts surfaced this entry (best-effort).
  const flags = feedback.grammar_flags ?? []
  if (flags.length) {
    await sb.from('grammar_concepts').upsert(
      flags.map((f) => ({
        user_id: userId,
        concept_key: f.concept_key,
        concept_name: f.concept_key,
        status: mapGrammarStatus(f.status),
        last_seen_at: new Date().toISOString(),
      })),
      { onConflict: 'user_id,concept_key' },
    )
  }

  // new_words are returned for the user to save (not auto-saved — PRD §4.1).
  res.status(201).json({ entry: updated, new_words: feedback.new_words ?? [] })
})

// GET /api/journal/entries — list all entries, newest first.
router.get('/entries', async (req, res) => {
  const { data, error } = await getSupabase()
    .from('journal_entries')
    .select('*')
    .eq('user_id', req.user.id)
    .order('written_at', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json({ entries: data })
})

// GET /api/journal/entries/:id — single entry with feedback.
router.get('/entries/:id', async (req, res) => {
  const { data, error } = await getSupabase()
    .from('journal_entries')
    .select('*')
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .single()
  if (error) return res.status(404).json({ error: 'Entry not found' })
  res.json({ entry: data })
})

export default router
