import { Router } from 'express'
import { getSupabase } from '../db/supabase.js'
import { assessLevel } from '../services/claude.js'

// Progress routes (PRD §4.5, §6). Mounted at /api/progress.
const router = Router()

// Official HSK 2.0 per-level word counts (for coverage bars).
const HSK_TOTALS = { 1: 150, 2: 150, 3: 300, 4: 600 }

function dayKey(ts) {
  return new Date(ts).toISOString().slice(0, 10) // YYYY-MM-DD (UTC)
}

// Compute current + best streak from a set of active day-keys.
function computeStreaks(daySet) {
  if (daySet.size === 0) return { current: 0, best: 0 }
  const days = [...daySet].sort()
  let best = 1
  let run = 1
  for (let i = 1; i < days.length; i++) {
    const prev = new Date(days[i - 1])
    const cur = new Date(days[i])
    const gap = Math.round((cur - prev) / 86400000)
    run = gap === 1 ? run + 1 : 1
    best = Math.max(best, run)
  }
  // Current streak: walk back from today (or yesterday) while days are present.
  let current = 0
  const cursor = new Date(dayKey(Date.now()))
  if (!daySet.has(dayKey(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1) // allow "yesterday" anchor
  while (daySet.has(dayKey(cursor))) {
    current++
    cursor.setUTCDate(cursor.getUTCDate() - 1)
  }
  return { current, best }
}

// GET /api/progress — full dashboard payload.
router.get('/', async (req, res) => {
  const sb = getSupabase()
  const userId = req.user.id
  const since365 = new Date(Date.now() - 365 * 86400000).toISOString()

  const [
    { data: user },
    { data: latest },
    { data: vocab },
    { data: entries },
    { data: reviews },
    { data: reads },
  ] = await Promise.all([
    sb.from('users').select('current_hsk_level,level_last_assessed_at').eq('id', userId).maybeSingle(),
    sb.from('hsk_level_assessments').select('*').eq('user_id', userId).order('assessed_at', { ascending: false }).limit(1).maybeSingle(),
    sb.from('vocab_items').select('hsk_level').eq('user_id', userId),
    sb.from('journal_entries').select('written_at').eq('user_id', userId).gte('written_at', since365),
    sb.from('flashcard_reviews').select('reviewed_at').eq('user_id', userId).gte('reviewed_at', since365),
    sb.from('story_reads').select('read_at').eq('user_id', userId).gte('read_at', since365),
  ])

  // Vocab coverage by HSK level.
  const byLevel = {}
  for (const v of vocab || []) {
    const lvl = parseInt(v.hsk_level, 10)
    if (lvl >= 1 && lvl <= 4) byLevel[lvl] = (byLevel[lvl] || 0) + 1
  }
  const vocabCoverage = [1, 2, 3, 4].map((lvl) => ({ level: lvl, known: byLevel[lvl] || 0, total: HSK_TOTALS[lvl] }))

  // Activity: count events per day, build streaks + a 35-day heatmap.
  const counts = {}
  const bump = (ts) => { const k = dayKey(ts); counts[k] = (counts[k] || 0) + 1 }
  ;(entries || []).forEach((e) => bump(e.written_at))
  ;(reviews || []).forEach((r) => bump(r.reviewed_at))
  ;(reads || []).forEach((r) => bump(r.read_at))

  const streak = computeStreaks(new Set(Object.keys(counts)))

  const activity = []
  for (let i = 34; i >= 0; i--) {
    const d = new Date(dayKey(Date.now()))
    d.setUTCDate(d.getUTCDate() - i)
    const k = dayKey(d)
    activity.push({ date: k, count: counts[k] || 0 })
  }

  res.json({
    level: {
      overall: latest?.overall_level ?? user?.current_hsk_level ?? null,
      assessed: Boolean(latest),
      lastAssessedAt: latest?.assessed_at ?? user?.level_last_assessed_at ?? null,
      dimensions: latest?.dimensions ?? null,
      insights: latest?.insights ?? null,
    },
    vocabCoverage,
    streak,
    activity,
    totals: {
      entries: (entries || []).length,
      reviews: (reviews || []).length,
      stories: (reads || []).length,
    },
  })
})

// POST /api/progress/assess — gather evidence, run the AI assessment, persist.
router.post('/assess', async (req, res) => {
  const sb = getSupabase()
  const userId = req.user.id
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString()

  const [{ data: entries }, { data: grammar }, { data: vocab }, { data: reviews }, { data: reads }, { data: prev }] =
    await Promise.all([
      sb.from('journal_entries').select('scores,corrections').eq('user_id', userId).gte('written_at', since30),
      sb.from('grammar_concepts').select('concept_key,status,correct_uses,incorrect_uses').eq('user_id', userId),
      sb.from('vocab_items').select('srs_interval_days').eq('user_id', userId),
      sb.from('flashcard_reviews').select('correct').eq('user_id', userId).gte('reviewed_at', since30),
      sb.from('story_reads').select('story_id,completed').eq('user_id', userId).eq('completed', true),
      sb.from('hsk_level_assessments').select('overall_level,assessed_at').eq('user_id', userId).order('assessed_at', { ascending: false }).limit(1).maybeSingle(),
    ])

  const entryList = entries || []
  const avg = (key) => {
    const vals = entryList.map((e) => Number(e.scores?.[key])).filter((n) => !Number.isNaN(n))
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null
  }
  const intervalCount = (n) => (vocab || []).filter((v) => v.srs_interval_days === n).length
  const reviewList = reviews || []
  const accuracyPct = reviewList.length ? Math.round((reviewList.filter((r) => r.correct).length / reviewList.length) * 100) : null

  let assessment
  try {
    assessment = await assessLevel({
      entryCount: entryList.length,
      avgGrammar: avg('grammar'),
      avgVocab: avg('vocabulary'),
      correctionPatterns: entryList.flatMap((e) => (e.corrections || []).map((c) => c.grammar_concept).filter(Boolean)),
      grammarConcepts: grammar || [],
      totalVocab: (vocab || []).length,
      count1d: intervalCount(1),
      count4d: intervalCount(4),
      count21d: intervalCount(21),
      count60d: intervalCount(60),
      accuracyPct,
      chatSessionCount: 0,
      chatMessageCount: 0,
      storiesCompleted: (reads || []).length,
      storyLevels: [],
      previousLevel: prev?.overall_level ?? null,
      previousDate: prev?.assessed_at ? prev.assessed_at.slice(0, 10) : null,
    })
  } catch (err) {
    return res.status(500).json({ error: 'Assessment failed', detail: err.message })
  }

  const assessedAt = new Date().toISOString()
  const { data: saved, error: insErr } = await sb
    .from('hsk_level_assessments')
    .insert({
      user_id: userId,
      overall_level: assessment.overall_level,
      dimensions: assessment.dimensions,
      insights: assessment.insights,
      assessed_at: assessedAt,
    })
    .select()
    .single()
  if (insErr) return res.status(500).json({ error: insErr.message })

  await sb.from('users').update({ current_hsk_level: assessment.overall_level, level_last_assessed_at: assessedAt }).eq('id', userId)

  res.json({ assessment: saved })
})

// GET /api/progress/history — past assessments, newest first.
router.get('/history', async (req, res) => {
  const { data, error } = await getSupabase()
    .from('hsk_level_assessments')
    .select('*')
    .eq('user_id', req.user.id)
    .order('assessed_at', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json({ history: data })
})

export default router
