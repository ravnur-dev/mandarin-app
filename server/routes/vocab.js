import { Router } from 'express'
import { getSupabase } from '../db/supabase.js'

// Vocabulary routes (PRD §6). Mounted at /api/vocab. Service-role client —
// always scope to req.user.id.
const router = Router()

// GET /api/vocab — full glossary, newest first.
router.get('/', async (req, res) => {
  const { data, error } = await getSupabase()
    .from('vocab_items')
    .select('*')
    .eq('user_id', req.user.id)
    .order('created_at', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json({ vocab: data })
})

// POST /api/vocab — add one word or many. Accepts { word } or { words: [...] }.
// Upserts on (user_id, hanzi) so re-saving an existing word is a no-op.
router.post('/', async (req, res) => {
  const userId = req.user.id
  const incoming = req.body?.words ?? (req.body?.word ? [req.body.word] : [])
  if (!Array.isArray(incoming) || incoming.length === 0) {
    return res.status(400).json({ error: 'Provide `word` or non-empty `words` array' })
  }

  const rows = incoming
    .filter((w) => w && w.hanzi && w.pinyin && w.english)
    .map((w) => ({
      user_id: userId,
      hanzi: w.hanzi,
      pinyin: w.pinyin,
      english: w.english,
      hsk_level: w.hsk_level ?? null,
      source_type: w.source_type ?? 'journal',
      source_id: w.source_id ?? null,
      example_zh: w.example_zh ?? null,
      example_en: w.example_en ?? null,
    }))
  if (rows.length === 0) {
    return res.status(400).json({ error: 'Each word needs hanzi, pinyin, and english' })
  }

  const { data, error } = await getSupabase()
    .from('vocab_items')
    .upsert(rows, { onConflict: 'user_id,hanzi', ignoreDuplicates: true })
    .select()
  if (error) return res.status(500).json({ error: error.message })
  res.status(201).json({ saved: data })
})

// DELETE /api/vocab/:id — remove a word.
router.delete('/:id', async (req, res) => {
  const { error } = await getSupabase()
    .from('vocab_items')
    .delete()
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
  if (error) return res.status(500).json({ error: error.message })
  res.status(204).end()
})

export default router
