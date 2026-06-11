import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import { api } from '../lib/api.js'

const TABS = [
  { key: 'today', label: 'Today' },
  { key: 'feedback', label: 'Feedback' },
  { key: 'past', label: 'Past' },
]

export default function Journal() {
  const [tab, setTab] = useState('today')
  const [text, setText] = useState('')
  // `feedback` holds { entry, new_words }. new_words is only present for a
  // freshly-submitted entry (it isn't persisted); past entries show corrections
  // and scores only.
  const [feedback, setFeedback] = useState(null)
  const qc = useQueryClient()

  const createEntry = useMutation({
    mutationFn: (content) => api.post('/api/journal/entries', { content }).then((r) => r.data),
    onSuccess: (data) => {
      setFeedback({ entry: data.entry, new_words: data.new_words })
      setText('')
      setTab('feedback')
      qc.invalidateQueries({ queryKey: ['journal-entries'] })
    },
  })

  return (
    <div className="pb-4">
      <h1 className="mb-3 text-2xl font-semibold">Journal</h1>

      <div className="mb-4 flex gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-900">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex-1 rounded-md py-1.5 text-sm font-medium transition ${
              tab === t.key
                ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-gray-50'
                : 'text-gray-500 dark:text-gray-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'today' && (
        <TodayTab text={text} setText={setText} onSubmit={() => createEntry.mutate(text)} busy={createEntry.isPending} error={createEntry.error} />
      )}
      {tab === 'feedback' && <FeedbackTab feedback={feedback} />}
      {tab === 'past' && <PastTab onOpen={(entry) => { setFeedback({ entry, new_words: [] }); setTab('feedback') }} />}
    </div>
  )
}

function TodayTab({ text, setText, onSubmit, busy, error }) {
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  return (
    <div>
      <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">{today}</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="今天… Write about your day in Chinese. Mix languages if you need to — just write."
        className="min-h-[40vh] w-full resize-none rounded-lg border border-gray-300 bg-white p-3 font-chinese text-lg leading-relaxed text-gray-900 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
      />
      <div className="mt-1 flex items-center justify-between">
        <span className="text-xs text-gray-400">{text.length} characters</span>
      </div>
      <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
        Mix Chinese and English freely — write what you mean, we'll help with the rest
      </p>
      {error && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error.response?.data?.error || error.message}</p>}
      <button
        onClick={onSubmit}
        disabled={busy || text.trim().length === 0}
        className="mt-4 w-full rounded-lg bg-blue-600 py-3 font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
      >
        {busy ? 'Analysing…' : 'Get feedback →'}
      </button>
    </div>
  )
}

function FeedbackTab({ feedback }) {
  const [openIdx, setOpenIdx] = useState(null)
  if (!feedback) {
    return <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">Submit an entry to see feedback.</p>
  }

  const { entry, new_words } = feedback
  const corrections = entry.corrections || []
  const scores = entry.scores || null
  const dateStr = new Date(entry.written_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium">{dateStr}</span>
        <span className="text-gray-400">·</span>
        {corrections.length === 0 ? (
          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700 dark:bg-green-900/40 dark:text-green-300">No corrections</span>
        ) : (
          <span className="text-gray-500 dark:text-gray-400">{corrections.length} correction{corrections.length > 1 ? 's' : ''}</span>
        )}
      </div>

      {/* Original entry */}
      <div className="rounded-lg bg-gray-50 p-3 font-chinese text-base leading-relaxed dark:bg-gray-900">
        {entry.content_original}
      </div>

      {/* Corrections */}
      {corrections.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Corrections</h2>
          {corrections.map((c, i) => (
            <button
              key={i}
              onClick={() => setOpenIdx(openIdx === i ? null : i)}
              className="block w-full rounded-lg border-l-2 border-amber-400 bg-amber-50 p-3 text-left dark:bg-amber-950/30"
            >
              <div className="font-chinese text-base">
                <span className="text-gray-400 line-through">{c.original}</span>
                <span className="mx-1.5 text-gray-300">→</span>
                <span className="text-gray-900 dark:text-gray-100">{c.corrected}</span>
              </div>
              <div className="font-chinese text-xs text-purple-500">{c.corrected_pinyin}</div>
              {openIdx === i && <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{c.explanation}</p>}
            </button>
          ))}
        </div>
      )}

      {/* Scores + overall feedback */}
      {scores && (
        <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-800">
          {entry.overall_feedback && <p className="mb-3 text-sm text-gray-700 dark:text-gray-300">{entry.overall_feedback}</p>}
          <div className="space-y-2">
            {['grammar', 'vocabulary', 'fluency', 'naturalness'].map((k) => (
              <ScoreBar key={k} label={k} value={scores[k] ?? 0} />
            ))}
          </div>
        </div>
      )}

      {/* New words */}
      {new_words && new_words.length > 0 && <NewWords words={new_words} entryId={entry.id} />}
    </div>
  )
}

function ScoreBar({ label, value }) {
  return (
    <div>
      <div className="mb-0.5 flex justify-between text-xs">
        <span className="capitalize text-gray-600 dark:text-gray-400">{label}</span>
        <span className="text-gray-400">{value}</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-800">
        <div className="h-1.5 rounded-full bg-blue-500 transition-all duration-700" style={{ width: `${value}%` }} />
      </div>
    </div>
  )
}

function NewWords({ words, entryId }) {
  const qc = useQueryClient()
  const [saved, setSaved] = useState(() => new Set())

  const saveWords = useMutation({
    mutationFn: (toSave) => api.post('/api/vocab', { words: toSave }).then((r) => r.data),
    onSuccess: (_d, vars) => {
      setSaved((prev) => new Set([...prev, ...vars.map((w) => w.hanzi)]))
      qc.invalidateQueries({ queryKey: ['vocab'] })
    },
  })

  const withSource = (w) => ({ ...w, source_type: 'journal', source_id: entryId })
  const unsaved = words.filter((w) => !saved.has(w.hanzi))

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">New words</h2>
        {unsaved.length > 0 && (
          <button
            onClick={() => saveWords.mutate(unsaved.map(withSource))}
            className="text-xs font-medium text-blue-600 dark:text-blue-400"
          >
            Save all
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {words.map((w) => {
          const isSaved = saved.has(w.hanzi)
          return (
            <button
              key={w.hanzi}
              onClick={() => !isSaved && saveWords.mutate([withSource(w)])}
              disabled={isSaved}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-left transition ${
                isSaved
                  ? 'border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950/30'
                  : 'border-gray-300 bg-white hover:border-blue-400 dark:border-gray-700 dark:bg-gray-900'
              }`}
            >
              <span className="font-chinese text-base">{w.hanzi}</span>
              <span className="text-xs text-gray-500 dark:text-gray-400">{w.pinyin} · {w.english}</span>
              {isSaved ? <Check size={14} className="text-green-600" /> : <Plus size={14} className="text-gray-400" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function PastTab({ onOpen }) {
  const { data: entries, isLoading } = useQuery({
    queryKey: ['journal-entries'],
    queryFn: () => api.get('/api/journal/entries').then((r) => r.data.entries),
  })

  const grouped = useMemo(() => {
    const groups = {}
    for (const e of entries || []) {
      const key = new Date(e.written_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      ;(groups[key] ||= []).push(e)
    }
    return groups
  }, [entries])

  if (isLoading) return <p className="py-10 text-center text-sm text-gray-400">Loading…</p>
  if (!entries || entries.length === 0) {
    return <p className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">No entries yet.</p>
  }

  return (
    <div className="space-y-5">
      {Object.entries(grouped).map(([month, items]) => (
        <div key={month}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">{month}</h2>
          <div className="space-y-2">
            {items.map((e) => {
              const corrections = e.corrections?.length || 0
              return (
                <button
                  key={e.id}
                  onClick={() => onOpen(e)}
                  className="block w-full rounded-lg border border-gray-200 p-3 text-left dark:border-gray-800"
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-sm font-medium">
                      {new Date(e.written_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                    {corrections === 0 ? (
                      <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-medium text-green-700 dark:bg-green-900/40 dark:text-green-300">No corrections</span>
                    ) : (
                      <span className="text-xs text-gray-400">{corrections} correction{corrections > 1 ? 's' : ''}</span>
                    )}
                  </div>
                  <p className="line-clamp-1 font-chinese text-sm text-gray-600 dark:text-gray-400">{e.content_original}</p>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
