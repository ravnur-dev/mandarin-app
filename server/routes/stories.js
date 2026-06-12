import { Router } from 'express'
import { getSupabase } from '../db/supabase.js'
import { getRedis } from '../services/redis.js'
import { annotateStory, generateStory } from '../services/claude.js'

// Stories routes (PRD §4.2, §6). Mounted at /api/stories.
const router = Router()

// --- helpers ---------------------------------------------------------------

// Permanent annotation cache (CLAUDE.md rule #6): Redis fast-path → Postgres
// story_annotations → annotate with Haiku. The cached annotation is
// user-independent; per-user `known` is computed at serve time.
async function getOrCreateAnnotation(storyId, content) {
  const redisKey = `story:annotation:${storyId}`

  try {
    const cached = await getRedis().get(redisKey)
    if (cached) return typeof cached === 'string' ? JSON.parse(cached) : cached
  } catch {
    /* Redis is a best-effort cache — fall through to Postgres. */
  }

  const sb = getSupabase()
  const { data: row } = await sb.from('story_annotations').select('annotation').eq('story_id', storyId).maybeSingle()
  if (row?.annotation) {
    try { await getRedis().set(redisKey, JSON.stringify(row.annotation)) } catch { /* noop */ }
    return row.annotation
  }

  // Not cached anywhere — annotate once and persist.
  const annotation = await annotateStory({ storyText: content })
  await sb.from('story_annotations').insert({ story_id: storyId, annotation })
  try { await getRedis().set(redisKey, JSON.stringify(annotation)) } catch { /* noop */ }
  return annotation
}

function realWords(annotation) {
  return (annotation?.words || []).filter((w) => !w.is_punctuation && w.text)
}

// Familiarity % = distinct known words / distinct words (PRD §4.2).
function familiarity(annotation, knownSet) {
  const distinct = [...new Set(realWords(annotation).map((w) => w.text))]
  if (distinct.length === 0) return null
  const known = distinct.filter((t) => knownSet.has(t)).length
  return Math.round((known / distinct.length) * 100)
}

// Mark each word known/unknown against the user's current glossary.
function withKnown(annotation, knownSet) {
  return { words: (annotation?.words || []).map((w) => ({ ...w, known: !w.is_punctuation && knownSet.has(w.text) })) }
}

function readingTimeMin(content) {
  return Math.max(1, Math.round((content?.length || 0) / 150)) // ~150 chars/min for a learner
}

async function knownHanziSet(userId) {
  const { data } = await getSupabase().from('vocab_items').select('hanzi').eq('user_id', userId)
  return new Set((data || []).map((v) => v.hanzi))
}

// --- routes ----------------------------------------------------------------

// GET /api/stories — list with per-user familiarity + read state, plus a
// "best match" featured pick.
router.get('/', async (req, res) => {
  const sb = getSupabase()
  const userId = req.user.id

  const [{ data: stories, error }, knownSet, { data: reads }, { data: annos }] = await Promise.all([
    sb.from('stories').select('*').order('created_at', { ascending: false }),
    knownHanziSet(userId),
    sb.from('story_reads').select('story_id,completed').eq('user_id', userId),
    sb.from('story_annotations').select('story_id,annotation'),
  ])
  if (error) return res.status(500).json({ error: error.message })

  const annoById = new Map((annos || []).map((a) => [a.story_id, a.annotation]))
  const readSet = new Set((reads || []).filter((r) => r.completed).map((r) => r.story_id))

  const list = (stories || []).map((s) => {
    const anno = annoById.get(s.id)
    return {
      id: s.id,
      title_zh: s.title_zh,
      title_en: s.title_en,
      hsk_level: s.hsk_level,
      category: s.category,
      ai_generated: s.ai_generated,
      reading_time_min: readingTimeMin(s.content),
      familiarity_pct: anno ? familiarity(anno, knownSet) : null,
      read: readSet.has(s.id),
    }
  })

  // Featured = highest familiarity among unread (fall back to first unread).
  const candidates = list.filter((s) => !s.read)
  const featured =
    candidates.slice().sort((a, b) => (b.familiarity_pct ?? -1) - (a.familiarity_pct ?? -1))[0] || null

  res.json({ stories: list, featured })
})

// GET /api/stories/:id — story with annotation (annotates+caches on first read).
router.get('/:id', async (req, res) => {
  const sb = getSupabase()
  const { data: story, error } = await sb.from('stories').select('*').eq('id', req.params.id).single()
  if (error || !story) return res.status(404).json({ error: 'Story not found' })

  let annotation
  try {
    annotation = await getOrCreateAnnotation(story.id, story.content)
  } catch (err) {
    return res.status(500).json({ error: 'Failed to annotate story', detail: err.message })
  }

  const knownSet = await knownHanziSet(req.user.id)
  const { data: read } = await sb
    .from('story_reads')
    .select('completed')
    .eq('user_id', req.user.id)
    .eq('story_id', story.id)
    .maybeSingle()

  res.json({
    story: { id: story.id, title_zh: story.title_zh, title_en: story.title_en, hsk_level: story.hsk_level, category: story.category, content: story.content },
    annotation: withKnown(annotation, knownSet),
    familiarity_pct: familiarity(annotation, knownSet),
    read: Boolean(read?.completed),
  })
})

// POST /api/stories/:id/annotate — idempotent annotation (cached).
router.post('/:id/annotate', async (req, res) => {
  const { data: story, error } = await getSupabase().from('stories').select('id,content').eq('id', req.params.id).single()
  if (error || !story) return res.status(404).json({ error: 'Story not found' })
  try {
    const annotation = await getOrCreateAnnotation(story.id, story.content)
    res.json({ annotation })
  } catch (err) {
    res.status(500).json({ error: 'Failed to annotate', detail: err.message })
  }
})

// POST /api/stories/generate — generate a custom story (Sonnet), persist it and
// its annotation, return it ready to read.
router.post('/generate', async (req, res) => {
  const sb = getSupabase()
  const userId = req.user.id
  // Coerce body fields to known scalar types (a client can send arrays/objects;
  // accepting them unchecked is a type-confusion risk). Reject anything that
  // isn't a plain string for `topic`.
  // Guard that the body is a plain object (not an array/string) and type-check
  // each field before use, so a tampered request can't cause type confusion.
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}
  const topic = typeof body.topic === 'string' ? body.topic.trim() : ''
  const hskLevel = typeof body.hsk_level === 'string' && ['1', '2', '3', '4'].includes(body.hsk_level) ? body.hsk_level : '2'
  const lengthPref = typeof body.length === 'string' && body.length === 'medium' ? 'medium' : 'short'
  const newWordCount = typeof body.new_word_count === 'number' && Number.isFinite(body.new_word_count) ? body.new_word_count : 7
  if (!topic) return res.status(400).json({ error: 'topic is required' })

  const { data: vocab } = await sb.from('vocab_items').select('hanzi,pinyin,english').eq('user_id', userId)

  let result
  try {
    result = await generateStory({
      topic,
      hskLevel,
      length: lengthPref,
      newWordCount,
      vocabList: (vocab || []).map((v) => ({ hanzi: v.hanzi, pinyin: v.pinyin, english: v.english })),
    })
  } catch (err) {
    return res.status(500).json({ error: 'Failed to generate story', detail: err.message })
  }

  const wordCount = (result.words || []).filter((w) => !w.is_punctuation).length
  const { data: story, error: insErr } = await sb
    .from('stories')
    .insert({
      title_zh: result.title_zh,
      title_en: result.title_en,
      hsk_level: hskLevel,
      category: 'custom',
      word_count: wordCount,
      ai_generated: true,
      content: result.content,
    })
    .select()
    .single()
  if (insErr) return res.status(500).json({ error: insErr.message })

  // Persist the annotation that came back with the story (no extra Haiku call).
  const annotation = { words: result.words || [] }
  await sb.from('story_annotations').insert({ story_id: story.id, annotation })
  try { await getRedis().set(`story:annotation:${story.id}`, JSON.stringify(annotation)) } catch { /* noop */ }

  const knownSet = await knownHanziSet(userId)
  res.status(201).json({
    story: { id: story.id, title_zh: story.title_zh, title_en: story.title_en, hsk_level: story.hsk_level, category: story.category, content: story.content },
    annotation: withKnown(annotation, knownSet),
    familiarity_pct: familiarity(annotation, knownSet),
    read: false,
  })
})

// POST /api/stories/:id/complete — mark read, record words saved.
router.post('/:id/complete', async (req, res) => {
  const wordsSaved = Number(req.body?.words_saved) || 0
  const { error } = await getSupabase()
    .from('story_reads')
    .upsert(
      { user_id: req.user.id, story_id: req.params.id, completed: true, words_saved: wordsSaved, read_at: new Date().toISOString() },
      { onConflict: 'user_id,story_id' },
    )
  if (error) return res.status(500).json({ error: error.message })
  res.json({ ok: true })
})

export default router
