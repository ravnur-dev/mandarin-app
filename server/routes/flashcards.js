import { Router } from 'express'
import { getSupabase } from '../db/supabase.js'
import { matchAnswer } from '../services/answer.js'
import { updateInterval } from '../services/srs.js'

// Flashcards routes (PRD §4.3, §6). Mounted at /api/flashcards. Service-role
// client — always scope to req.user.id.
//
// Note: the PRD specifies a nightly Redis cron to pre-compute the due queue.
// That cron isn't built yet; /due reads directly from Postgres, which is
// correct (just not pre-warmed). Newly-saved vocab defaults next_review_at =
// now(), so it surfaces as a "new" card immediately.
const router = Router()

const DUE_LIMIT = 50

// GET /api/flashcards/due — cards due now, plus pre-session counts.
router.get('/due', async (req, res) => {
  const { data, error } = await getSupabase()
    .from('vocab_items')
    .select('*')
    .eq('user_id', req.user.id)
    .lte('next_review_at', new Date().toISOString())
    .order('next_review_at', { ascending: true })
    .limit(DUE_LIMIT)
  if (error) return res.status(500).json({ error: error.message })

  const cards = data || []
  const counts = {
    new: cards.filter((c) => !c.srs_last_reviewed_at).length,
    review: cards.filter((c) => c.srs_last_reviewed_at).length,
  }
  res.json({ cards, counts })
})

// POST /api/flashcards/review — match the submitted answer, record the review,
// update SRS. Body: { vocabId, mode, answer, peeked, responseMs }.
router.post('/review', async (req, res) => {
  const sb = getSupabase()
  const userId = req.user.id
  const body = req.body || {}
  const { vocabId, mode, peeked = false, responseMs = null } = body
  const answer = typeof body.answer === 'string' ? body.answer : '' // never trust array/object input

  if (!vocabId || !['zh_to_en', 'en_to_zh'].includes(mode)) {
    return res.status(400).json({ error: 'vocabId and valid mode are required' })
  }

  // Load the card (scoped to user).
  const { data: card, error: cardErr } = await sb
    .from('vocab_items')
    .select('*')
    .eq('id', vocabId)
    .eq('user_id', userId)
    .single()
  if (cardErr || !card) return res.status(404).json({ error: 'Card not found' })

  // A peek counts as wrong; otherwise run the matcher.
  const result = peeked ? { match: false, note: null } : matchAnswer({ mode, userInput: answer, card })
  const correct = result.match

  // Record the review.
  const { error: reviewErr } = await sb.from('flashcard_reviews').insert({
    vocab_id: vocabId,
    user_id: userId,
    mode,
    correct,
    peeked: Boolean(peeked),
    response_ms: responseMs,
  })
  if (reviewErr) return res.status(500).json({ error: reviewErr.message })

  // Update SRS state on the card.
  const next = updateInterval({
    currentInterval: card.srs_interval_days,
    correctStreak: card.srs_correct_streak,
    correct,
    peeked,
  })
  const { error: updErr } = await sb
    .from('vocab_items')
    .update({
      srs_interval_days: next.srs_interval_days,
      srs_correct_streak: next.srs_correct_streak,
      srs_last_reviewed_at: new Date().toISOString(),
      next_review_at: next.next_review_at,
    })
    .eq('id', vocabId)
    .eq('user_id', userId)
  if (updErr) return res.status(500).json({ error: updErr.message })

  // Return the verdict + the full card so the client can render the back.
  res.json({ correct, peeked: Boolean(peeked), note: result.note, longTerm: next.long_term, card })
})

// GET /api/flashcards/stats — lightweight review stats for the last 24h.
router.get('/stats', async (req, res) => {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await getSupabase()
    .from('flashcard_reviews')
    .select('correct,peeked')
    .eq('user_id', req.user.id)
    .gte('reviewed_at', since)
  if (error) return res.status(500).json({ error: error.message })
  const reviews = data || []
  res.json({
    reviewedToday: reviews.length,
    correctToday: reviews.filter((r) => r.correct).length,
  })
})

export default router
