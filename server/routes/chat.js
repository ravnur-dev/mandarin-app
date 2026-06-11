import { Router } from 'express'
import { getSupabase } from '../db/supabase.js'
import { personaList, getPersona } from '../services/personas.js'
import { annotateStory } from '../services/claude.js'

// Chat REST routes (PRD §6). The streaming exchange itself is the WebSocket at
// /api/chat/stream (ws/chat.js) — never HTTP (CLAUDE.md rule #4). These support
// the UI: persona list, session management, history, end-of-session.
const router = Router()

// GET /api/chat/personas — list personas (no system prompts).
router.get('/personas', (req, res) => {
  res.json({ personas: personaList() })
})

// POST /api/chat/annotate — annotate an AI message for the pinyin toggle +
// tap-to-translate popup (PRD §4.4). Reuses the Haiku annotator; `known` is
// computed against the user's glossary.
router.post('/annotate', async (req, res) => {
  const text = (req.body?.text || '').trim()
  if (!text) return res.status(400).json({ error: 'text is required' })
  try {
    const annotation = await annotateStory({ storyText: text })
    const { data: vocab } = await getSupabase().from('vocab_items').select('hanzi').eq('user_id', req.user.id)
    const known = new Set((vocab || []).map((v) => v.hanzi))
    const words = (annotation.words || []).map((w) => ({ ...w, known: !w.is_punctuation && known.has(w.text) }))
    res.json({ words })
  } catch (err) {
    res.status(500).json({ error: 'Failed to annotate', detail: err.message })
  }
})

// GET /api/chat/sessions/:personaId — sessions for a persona, newest first.
router.get('/sessions/:personaId', async (req, res) => {
  const { data, error } = await getSupabase()
    .from('chat_sessions')
    .select('*')
    .eq('user_id', req.user.id)
    .eq('persona_id', req.params.personaId)
    .order('started_at', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json({ sessions: data })
})

// POST /api/chat/sessions — start a new conversation thread for a persona.
router.post('/sessions', async (req, res) => {
  const personaId = req.body?.personaId
  if (!getPersona(personaId)) return res.status(400).json({ error: 'Unknown persona' })
  const { data, error } = await getSupabase()
    .from('chat_sessions')
    .insert({ user_id: req.user.id, persona_id: personaId })
    .select()
    .single()
  if (error) return res.status(500).json({ error: error.message })
  res.status(201).json({ session: data })
})

// GET /api/chat/sessions/:id/messages — messages in a session (asc) + summary.
router.get('/sessions/:id/messages', async (req, res) => {
  const sb = getSupabase()
  // Authorise via the session's owner.
  const { data: session } = await sb
    .from('chat_sessions')
    .select('id,summary')
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .maybeSingle()
  if (!session) return res.status(404).json({ error: 'Session not found' })

  const { data, error } = await sb
    .from('chat_messages')
    .select('*')
    .eq('session_id', req.params.id)
    .order('sent_at', { ascending: true })
  if (error) return res.status(500).json({ error: error.message })
  res.json({ messages: data, summary: session.summary })
})

// POST /api/chat/sessions/:id/end — end session; return aggregated corrections
// (used by the "end of session" correction mode for a summary card).
router.post('/sessions/:id/end', async (req, res) => {
  const sb = getSupabase()
  const { data: session } = await sb
    .from('chat_sessions')
    .select('id')
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .maybeSingle()
  if (!session) return res.status(404).json({ error: 'Session not found' })

  const { data: msgs, error } = await sb
    .from('chat_messages')
    .select('corrections')
    .eq('session_id', req.params.id)
    .eq('role', 'user')
  if (error) return res.status(500).json({ error: error.message })

  const corrections = (msgs || []).flatMap((m) => m.corrections || [])
  res.json({ corrections })
})

export default router
