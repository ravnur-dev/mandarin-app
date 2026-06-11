import { useEffect, useRef, useState } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { Eye, ArrowRight, Check, X, Clock } from 'lucide-react'
import { api } from '../lib/api.js'
import { useFlashStore } from '../store/useFlashStore.js'

export default function Flashcards() {
  const [phase, setPhase] = useState('pre') // 'pre' | 'session' | 'done'
  const [session, setSession] = useState(null)
  const mode = useFlashStore((s) => s.mode)
  const setMode = useFlashStore((s) => s.setMode)

  const due = useQuery({
    queryKey: ['flashcards-due'],
    queryFn: () => api.get('/api/flashcards/due').then((r) => r.data),
    enabled: phase === 'pre',
  })

  function start() {
    const cards = (due.data?.cards || []).map((c) => ({ ...c }))
    if (cards.length === 0) return
    setSession({ queue: cards, total: cards.length, correct: 0, wrong: 0, startedAt: Date.now() })
    setPhase('session')
  }

  if (phase === 'pre') {
    return <PreSession due={due} mode={mode} setMode={setMode} onStart={start} />
  }
  if (phase === 'session') {
    return (
      <Session
        session={session}
        setSession={setSession}
        mode={mode}
        setMode={setMode}
        onDone={() => setPhase('done')}
      />
    )
  }
  return (
    <Complete
      session={session}
      onAgain={() => {
        setPhase('pre')
        due.refetch()
      }}
    />
  )
}

function PreSession({ due, mode, setMode, onStart }) {
  const counts = due.data?.counts || { new: 0, review: 0 }
  const total = (due.data?.cards || []).length

  return (
    <div className="pb-4">
      <h1 className="mb-4 text-2xl font-semibold">Flashcards</h1>

      {due.isLoading ? (
        <p className="py-10 text-center text-sm text-gray-400">Loading…</p>
      ) : total === 0 ? (
        <div className="py-16 text-center">
          <p className="text-lg font-medium">All caught up 🎉</p>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">No cards due right now. Save words in the Journal to build your deck.</p>
        </div>
      ) : (
        <>
          <div className="mb-6 flex justify-center gap-6 rounded-lg bg-gray-50 py-5 dark:bg-gray-900">
            <Stat dot="bg-blue-500" label="new" value={counts.new} />
            <Stat dot="bg-green-500" label="review" value={counts.review} />
          </div>

          <ModeToggle mode={mode} setMode={setMode} />

          <button
            onClick={onStart}
            className="mt-6 w-full rounded-lg bg-blue-600 py-3 font-medium text-white transition hover:bg-blue-700"
          >
            Start session · {total} card{total > 1 ? 's' : ''}
          </button>
        </>
      )}
    </div>
  )
}

function Stat({ dot, label, value }) {
  return (
    <div className="flex flex-col items-center">
      <span className="text-2xl font-semibold">{value}</span>
      <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${dot}`} />
        {label}
      </span>
    </div>
  )
}

function ModeToggle({ mode, setMode }) {
  return (
    <div className="flex gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-900">
      {[
        { key: 'zh_to_en', label: '中 → EN' },
        { key: 'en_to_zh', label: 'EN → 中' },
      ].map((m) => (
        <button
          key={m.key}
          onClick={() => setMode(m.key)}
          className={`flex-1 rounded-md py-1.5 text-sm font-medium transition ${
            mode === m.key ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-gray-50' : 'text-gray-500 dark:text-gray-400'
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  )
}

function Session({ session, setSession, mode, setMode, onDone }) {
  const card = session.queue[0]
  const [answer, setAnswer] = useState('')
  const [feedback, setFeedback] = useState(null) // /review response, null while answering
  const shownAt = useRef(Date.now())
  const inputRef = useRef(null)

  // Reset per-card state when the front card changes. Do NOT auto-focus the
  // input — on mobile that opens the keyboard and scrolls the card out of view.
  // The user taps the field when ready to answer.
  useEffect(() => {
    setAnswer('')
    setFeedback(null)
    shownAt.current = Date.now()
  }, [card?.id])

  const review = useMutation({
    mutationFn: (body) => api.post('/api/flashcards/review', body).then((r) => r.data),
    onSuccess: (data) => setFeedback(data),
  })

  function submit(peeked) {
    if (review.isPending) return
    review.mutate({
      vocabId: card.id,
      mode,
      answer,
      peeked: Boolean(peeked),
      responseMs: Date.now() - shownAt.current,
    })
  }

  function next() {
    const passed = feedback.correct
    setSession((s) => {
      const [done, ...rest] = s.queue
      let queue = rest
      if (!passed) {
        // Re-queue 3–5 cards later (PRD §4.3), flagged as a retry.
        const pos = Math.min(rest.length, 3 + Math.floor(Math.random() * 3))
        queue = [...rest.slice(0, pos), { ...done, _retry: true }, ...rest.slice(pos)]
      }
      return {
        ...s,
        queue,
        correct: s.correct + (passed ? 1 : 0),
        wrong: s.wrong + (passed ? 0 : 1),
      }
    })
  }

  // Advance / finish when the queue empties.
  useEffect(() => {
    if (session.queue.length === 0) onDone()
  }, [session.queue.length, onDone])
  if (!card) return null

  const retryRemaining = session.queue.filter((c) => c._retry).length
  const progress = Math.round(((session.correct) / session.total) * 100)

  const face = mode === 'zh_to_en' ? card.hanzi : card.english
  const faceClass = mode === 'zh_to_en' ? 'font-chinese text-5xl font-medium' : 'text-3xl font-medium'

  return (
    <div className="flex min-h-full flex-col pb-4">
      {/* Progress */}
      <div className="mb-1 h-1.5 w-full rounded-full bg-gray-100 dark:bg-gray-800">
        <div className="h-1.5 rounded-full bg-blue-500 transition-all" style={{ width: `${progress}%` }} />
      </div>
      <div className="mb-6 flex items-center justify-between text-xs text-gray-400">
        <span>{session.correct}/{session.total}</span>
        <ModeToggleInline mode={mode} setMode={setMode} />
        <span>{retryRemaining > 0 ? `${retryRemaining} retry` : ' '}</span>
      </div>

      {/* Card face */}
      <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
        <div className={faceClass}>{face}</div>
        {feedback && <CardBack card={feedback.card} />}
      </div>

      {/* Input / feedback */}
      {!feedback ? (
        <AnswerInput
          mode={mode}
          answer={answer}
          setAnswer={setAnswer}
          onSubmit={() => submit(false)}
          onPeek={() => submit(true)}
          busy={review.isPending}
          inputRef={inputRef}
        />
      ) : (
        <FeedbackRow feedback={feedback} mode={mode} onNext={next} />
      )}
    </div>
  )
}

function ModeToggleInline({ mode, setMode }) {
  return (
    <button
      onClick={() => setMode(mode === 'zh_to_en' ? 'en_to_zh' : 'zh_to_en')}
      className="rounded-md px-2 py-0.5 font-medium text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
    >
      {mode === 'zh_to_en' ? '中 → EN' : 'EN → 中'}
    </button>
  )
}

function AnswerInput({ mode, answer, setAnswer, onSubmit, onPeek, busy, inputRef }) {
  return (
    <div>
      <div className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-2 py-1 focus-within:border-blue-400 focus-within:ring-1 focus-within:ring-blue-400 dark:border-gray-700 dark:bg-gray-900">
        <input
          ref={inputRef}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && answer.trim() && onSubmit()}
          placeholder={mode === 'en_to_zh' ? 'Characters or pinyin…' : 'Type your answer…'}
          className="flex-1 bg-transparent px-1 py-1.5 text-base outline-none"
        />
        <button onClick={onPeek} disabled={busy} className="rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-500 dark:bg-gray-800">
          <Eye size={14} className="inline" /> Peek
        </button>
        <button onClick={onSubmit} disabled={busy || !answer.trim()} className="px-1 text-gray-400 disabled:opacity-40">
          <ArrowRight size={20} />
        </button>
      </div>
      {mode === 'en_to_zh' && <p className="mt-1 px-1 text-xs text-gray-400">Pinyin accepted — tones optional</p>}
    </div>
  )
}

function CardBack({ card }) {
  return (
    <div className="mt-4 text-center">
      <div className="font-chinese text-sm text-purple-500">{card.pinyin}</div>
      <div className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">{card.english}</div>
      {card.example_zh && (
        <div className="mx-auto mt-3 max-w-xs text-sm">
          <p className="font-chinese text-gray-700 dark:text-gray-300">{card.example_zh}</p>
          {card.example_en && <p className="text-xs text-gray-400">{card.example_en}</p>}
        </div>
      )}
    </div>
  )
}

function FeedbackRow({ feedback, mode, onNext }) {
  let tone, label, btnClass
  if (feedback.peeked) {
    tone = 'amber'
    label = 'You peeked — this card will be marked for more practice'
    btnClass = 'bg-amber-500 hover:bg-amber-600'
  } else if (feedback.correct) {
    tone = 'green'
    label = feedback.note ? `Correct! (${feedback.note})` : 'Correct!'
    btnClass = 'bg-green-600 hover:bg-green-700'
  } else {
    tone = 'red'
    const right = mode === 'zh_to_en' ? feedback.card.english : `${feedback.card.hanzi} · ${feedback.card.pinyin}`
    label = `Not quite — ${right}`
    btnClass = 'bg-red-600 hover:bg-red-700'
  }
  const toneText = { amber: 'text-amber-700 dark:text-amber-300', green: 'text-green-700 dark:text-green-300', red: 'text-red-700 dark:text-red-300' }[tone]

  return (
    <div>
      <p className={`mb-3 text-center text-sm font-medium ${toneText}`}>{label}</p>
      <button onClick={onNext} className={`w-full rounded-lg py-3 font-medium text-white transition ${btnClass}`}>
        {feedback.correct && !feedback.peeked ? 'Next card →' : 'Got it, needs more practice →'}
      </button>
    </div>
  )
}

function Complete({ session, onAgain }) {
  const secs = session ? Math.round((Date.now() - session.startedAt) / 1000) : 0
  const mins = Math.floor(secs / 60)
  const timeStr = mins > 0 ? `${mins}m ${secs % 60}s` : `${secs}s`

  return (
    <div className="flex min-h-full flex-col items-center justify-center pb-4 text-center">
      <h1 className="text-2xl font-semibold">Session complete</h1>
      <div className="mt-6 flex gap-6">
        <CompleteStat icon={<Check size={18} className="text-green-600" />} label="correct" value={session?.correct ?? 0} />
        <CompleteStat icon={<X size={18} className="text-red-600" />} label="wrong" value={session?.wrong ?? 0} />
        <CompleteStat icon={<Clock size={18} className="text-gray-400" />} label="time" value={timeStr} />
      </div>
      <button onClick={onAgain} className="mt-8 rounded-lg bg-blue-600 px-6 py-2.5 font-medium text-white transition hover:bg-blue-700">
        Review again
      </button>
    </div>
  )
}

function CompleteStat({ icon, label, value }) {
  return (
    <div className="flex flex-col items-center">
      <div className="flex items-center gap-1 text-2xl font-semibold">{value}</div>
      <span className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">{icon}{label}</span>
    </div>
  )
}
