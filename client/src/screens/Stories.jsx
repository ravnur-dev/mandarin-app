import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search, ChevronLeft, Sparkles, Check, Star } from 'lucide-react'
import { api } from '../lib/api.js'

export default function Stories() {
  // view: { name: 'library' } | { name: 'reader', id, initial? }
  const [view, setView] = useState({ name: 'library' })

  if (view.name === 'reader') {
    return <Reader storyId={view.id} initial={view.initial} onBack={() => setView({ name: 'library' })} />
  }
  return <Library onOpen={(id, initial) => setView({ name: 'reader', id, initial })} />
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'hsk1', label: 'HSK 1', hsk: '1' },
  { key: 'hsk2', label: 'HSK 2', hsk: '2' },
  { key: 'hsk3', label: 'HSK 3', hsk: '3' },
  { key: 'hsk4', label: 'HSK 4', hsk: '4' },
]

function famColor(pct) {
  if (pct == null) return 'text-gray-400'
  if (pct >= 90) return 'text-green-600'
  if (pct >= 80) return 'text-blue-600'
  return 'text-amber-600'
}

function Library({ onOpen }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [genOpen, setGenOpen] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['stories'],
    queryFn: () => api.get('/api/stories').then((r) => r.data),
  })

  const stories = data?.stories || []
  const featured = data?.featured || null

  const filtered = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)
    return stories.filter((s) => {
      if (f?.hsk && String(s.hsk_level) !== f.hsk) return false
      if (search.trim()) {
        const q = search.toLowerCase()
        return (s.title_zh || '').toLowerCase().includes(q) || (s.title_en || '').toLowerCase().includes(q)
      }
      return true
    })
  }, [stories, filter, search])

  return (
    <div className="pb-4">
      <h1 className="mb-3 text-2xl font-semibold">Stories</h1>

      <div className="mb-3 flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900">
        <Search size={16} className="text-gray-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search stories"
          className="flex-1 bg-transparent text-sm outline-none"
        />
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition ${
              filter === f.key ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className="py-10 text-center text-sm text-gray-400">Loading…</p>
      ) : (
        <>
          {featured && filter === 'all' && !search && (
            <button
              onClick={() => onOpen(featured.id)}
              className="mb-4 block w-full rounded-xl border border-blue-200 bg-blue-50 p-4 text-left dark:border-blue-900 dark:bg-blue-950/30"
            >
              <div className="mb-1 flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400">
                <Star size={12} /> Best match
              </div>
              <div className="font-chinese text-lg font-medium">{featured.title_zh}</div>
              <div className="text-sm text-gray-500 dark:text-gray-400">{featured.title_en}</div>
              <div className="mt-2 flex items-center gap-3 text-xs">
                <HskBadge level={featured.hsk_level} />
                <span className="text-gray-400">{featured.reading_time_min} min</span>
                {featured.familiarity_pct != null && <span className={famColor(featured.familiarity_pct)}>{featured.familiarity_pct}% familiar</span>}
              </div>
            </button>
          )}

          <div className="space-y-2">
            {filtered.map((s) => (
              <StoryRow key={s.id} story={s} onOpen={onOpen} />
            ))}
            {filtered.length === 0 && (
              <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                No stories yet. Generate one below.
              </p>
            )}
          </div>
        </>
      )}

      <button
        onClick={() => setGenOpen(true)}
        className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 py-3 text-sm font-medium text-gray-600 dark:border-gray-700 dark:text-gray-300"
      >
        <Sparkles size={16} /> Generate a story for me
      </button>

      {genOpen && <GenerateModal onClose={() => setGenOpen(false)} onCreated={(data) => onOpen(data.story.id, data)} />}
    </div>
  )
}

function HskBadge({ level }) {
  return <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-medium text-purple-700 dark:bg-purple-900/40 dark:text-purple-300">HSK {level}</span>
}

function StoryRow({ story, onOpen }) {
  return (
    <button onClick={() => onOpen(story.id)} className="flex w-full items-center justify-between rounded-lg border border-gray-200 p-3 text-left dark:border-gray-800">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="truncate font-chinese text-base font-medium">{story.title_zh}</span>
          {story.read && <Check size={14} className="shrink-0 text-green-600" />}
        </div>
        <div className="truncate text-sm text-gray-500 dark:text-gray-400">{story.title_en}</div>
      </div>
      <div className="ml-3 flex shrink-0 flex-col items-end gap-1 text-xs">
        <HskBadge level={story.hsk_level} />
        <span className="text-gray-400">{story.reading_time_min} min</span>
        {story.familiarity_pct != null && <span className={famColor(story.familiarity_pct)}>{story.familiarity_pct}%</span>}
      </div>
    </button>
  )
}

function GenerateModal({ onClose, onCreated }) {
  const [topic, setTopic] = useState('')
  const [hsk, setHsk] = useState('2')
  const [length, setLength] = useState('short')

  const gen = useMutation({
    mutationFn: (body) => api.post('/api/stories/generate', body).then((r) => r.data),
    onSuccess: (data) => onCreated(data),
  })

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/40" onClick={onClose}>
      <div className="mx-auto w-full max-w-md rounded-t-2xl bg-white p-5 dark:bg-gray-900" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-4 text-lg font-semibold">Generate a story</h2>

        <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Topic</label>
        <input
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder="e.g. a trip to the market"
          className="mb-4 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-400 dark:border-gray-700 dark:bg-gray-800"
        />

        <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">HSK level</label>
        <div className="mb-4 flex gap-2">
          {['1', '2', '3', '4'].map((l) => (
            <button key={l} onClick={() => setHsk(l)} className={`flex-1 rounded-lg py-1.5 text-sm font-medium ${hsk === l ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}>
              {l}
            </button>
          ))}
        </div>

        <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Length</label>
        <div className="mb-5 flex gap-2">
          {[{ k: 'short', l: 'Short ~150' }, { k: 'medium', l: 'Medium ~300' }].map((o) => (
            <button key={o.k} onClick={() => setLength(o.k)} className={`flex-1 rounded-lg py-1.5 text-sm font-medium ${length === o.k ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}>
              {o.l}
            </button>
          ))}
        </div>

        {gen.error && <p className="mb-2 text-sm text-red-600">{gen.error.response?.data?.error || gen.error.message}</p>}

        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 rounded-lg border border-gray-300 py-2.5 text-sm font-medium dark:border-gray-700">Cancel</button>
          <button
            onClick={() => topic.trim() && gen.mutate({ topic, hsk_level: hsk, length })}
            disabled={gen.isPending || !topic.trim()}
            className="flex-1 rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {gen.isPending ? 'Writing…' : 'Generate'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Reader({ storyId, initial, onBack }) {
  const qc = useQueryClient()
  const [pinyinOn, setPinyinOn] = useState(false)
  const [popup, setPopup] = useState(null)
  const [savedSet, setSavedSet] = useState(() => new Set())

  const { data, isLoading } = useQuery({
    queryKey: ['story', storyId],
    queryFn: () => api.get(`/api/stories/${storyId}`).then((r) => r.data),
    initialData: initial,
  })

  const saveWord = useMutation({
    mutationFn: (word) => api.post('/api/vocab', { word }).then((r) => r.data),
    onSuccess: (_d, word) => {
      setSavedSet((p) => new Set([...p, word.hanzi]))
      qc.invalidateQueries({ queryKey: ['vocab'] })
    },
  })

  const complete = useMutation({
    mutationFn: (wordsSaved) => api.post(`/api/stories/${storyId}/complete`, { words_saved: wordsSaved }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['stories'] }),
  })

  if (isLoading || !data) return <p className="py-10 text-center text-sm text-gray-400">Loading…</p>

  const { story, annotation } = data
  const words = annotation?.words || []

  // Distinct unknown, unsaved words = the "new words" available to save.
  const newWords = []
  const seen = new Set()
  for (const w of words) {
    if (w.is_punctuation || !w.text) continue
    if (w.known || savedSet.has(w.text) || seen.has(w.text)) continue
    seen.add(w.text)
    newWords.push(w)
  }

  function saveAllNew() {
    newWords.forEach((w) => saveWord.mutate(toVocab(w)))
  }
  function toVocab(w) {
    return { hanzi: w.text, pinyin: w.pinyin, english: w.english, hsk_level: w.hsk_level ?? null, source_type: 'story', source_id: storyId }
  }

  return (
    <div className="pb-4">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={onBack} className="text-gray-500"><ChevronLeft size={22} /></button>
        <div className="min-w-0 flex-1">
          <div className="truncate font-chinese text-base font-medium">{story.title_zh}</div>
          <div className="truncate text-xs text-gray-500 dark:text-gray-400">{story.title_en}</div>
        </div>
        <HskBadge level={story.hsk_level} />
      </div>

      <button
        onClick={() => setPinyinOn((v) => !v)}
        className={`mb-4 rounded-full px-3 py-1 text-xs font-medium ${pinyinOn ? 'bg-purple-600 text-white' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'}`}
      >
        Pinyin {pinyinOn ? 'on' : 'off'}
      </button>

      <div className="font-chinese text-xl leading-loose">
        {words.map((w, i) =>
          w.is_punctuation ? (
            <span key={i}>{w.text}</span>
          ) : (
            <Word key={i} word={w} pinyinOn={pinyinOn} saved={savedSet.has(w.text)} onTap={() => pinyinOn && setPopup(w)} />
          ),
        )}
      </div>

      {popup && <WordPopup word={popup} saved={savedSet.has(popup.text)} onSave={() => saveWord.mutate(toVocab(popup))} onClose={() => setPopup(null)} />}

      {/* Legend */}
      <div className="mt-6 flex gap-4 text-xs text-gray-500 dark:text-gray-400">
        <span className="border-b-2 border-blue-400">New word</span>
        <span className="border-b-2 border-green-400">Saved</span>
      </div>

      {/* Completion actions */}
      <div className="mt-6 space-y-2">
        {newWords.length > 0 && (
          <button onClick={saveAllNew} className="w-full rounded-lg border border-gray-300 py-2.5 text-sm font-medium dark:border-gray-700">
            Save all new words ({newWords.length})
          </button>
        )}
        <button
          onClick={() => complete.mutate(savedSet.size)}
          disabled={complete.isPending || complete.isSuccess}
          className="w-full rounded-lg bg-green-600 py-2.5 text-sm font-medium text-white disabled:opacity-60"
        >
          {complete.isSuccess ? 'Completed ✓' : complete.isPending ? 'Saving…' : 'Mark as complete'}
        </button>
      </div>
    </div>
  )
}

function Word({ word, pinyinOn, saved, onTap }) {
  const underline = saved ? 'border-green-400' : word.known ? 'border-green-400' : 'border-blue-400'
  if (pinyinOn) {
    return (
      <ruby className="mx-px inline-flex flex-col-reverse items-center align-bottom">
        <span onClick={onTap} className={`cursor-pointer border-b-2 ${underline} rounded-sm hover:bg-blue-50 dark:hover:bg-blue-950`}>{word.text}</span>
        <rt className="text-[10px] font-normal leading-tight text-purple-500">{word.pinyin}</rt>
      </ruby>
    )
  }
  return <span className={`border-b-2 ${underline}`}>{word.text}</span>
}

function WordPopup({ word, saved, onSave, onClose }) {
  return (
    <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex items-start justify-between">
        <div>
          <div className="font-chinese text-lg">{word.text}</div>
          <div className="font-chinese text-sm text-purple-500">{word.pinyin}</div>
          <div className="text-sm text-gray-600 dark:text-gray-300">{word.english}</div>
        </div>
        <button onClick={onClose} className="text-xs text-gray-400">Close</button>
      </div>
      <button
        onClick={onSave}
        disabled={saved}
        className={`mt-2 w-full rounded-md py-1.5 text-sm font-medium ${saved ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' : 'bg-blue-600 text-white'}`}
      >
        {saved ? 'Saved ✓' : 'Save to vocabulary'}
      </button>
    </div>
  )
}
