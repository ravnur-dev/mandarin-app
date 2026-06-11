import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import { api } from '../lib/api.js'
import { supabase } from '../lib/supabase.js'
import { useChatStore } from '../store/useChatStore.js'

const CORRECTION_MODES = [
  { key: 'off', label: 'Off' },
  { key: 'after', label: 'After each' },
  { key: 'end', label: 'End of session' },
]

let _tmp = 0
const tmpId = () => `tmp-${_tmp++}`

export default function Chat() {
  const correctionMode = useChatStore((s) => s.correctionMode)
  const setCorrectionMode = useChatStore((s) => s.setCorrectionMode)

  const [personaId, setPersonaId] = useState(null)
  const [sessionId, setSessionId] = useState(null)
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [suggested, setSuggested] = useState([])
  const [newVocab, setNewVocab] = useState([])
  const [error, setError] = useState(null)

  const wsRef = useRef(null)
  const bottomRef = useRef(null)

  const { data: personasData } = useQuery({
    queryKey: ['personas'],
    queryFn: () => api.get('/api/chat/personas').then((r) => r.data.personas),
  })
  const personas = personasData || []
  const persona = personas.find((p) => p.id === personaId) || null

  // Default to the first persona once the list loads.
  useEffect(() => {
    if (!personaId && personas.length) setPersonaId(personas[0].id)
  }, [personas, personaId])

  // Open one authenticated WebSocket for the lifetime of the screen.
  useEffect(() => {
    let ws
    let closed = false
    supabase.auth.getSession().then(({ data }) => {
      const token = data.session?.access_token
      if (!token || closed) return
      const url = `${import.meta.env.VITE_WS_URL}/api/chat/stream?token=${encodeURIComponent(token)}`
      ws = new WebSocket(url)
      wsRef.current = ws
      ws.onmessage = (ev) => onServerMessage(JSON.parse(ev.data))
      ws.onerror = () => setError('Connection error')
    })
    return () => {
      closed = true
      ws?.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Load (or create) the active session whenever the persona changes.
  useEffect(() => {
    if (!personaId) return
    let cancelled = false
    ;(async () => {
      const { data } = await api.get(`/api/chat/sessions/${personaId}`)
      let session = data.sessions?.[0]
      if (!session) {
        const created = await api.post('/api/chat/sessions', { personaId })
        session = created.data.session
      }
      if (cancelled) return
      setSessionId(session.id)
      const msgs = await api.get(`/api/chat/sessions/${session.id}/messages`)
      if (cancelled) return
      setMessages(msgs.data.messages || [])
      setSuggested([])
      setNewVocab([])
    })()
    return () => { cancelled = true }
  }, [personaId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  function onServerMessage(msg) {
    if (msg.type === 'token') {
      setMessages((m) => {
        const copy = [...m]
        const last = copy[copy.length - 1]
        if (last && last.role === 'assistant' && last.streaming) last.content += msg.content
        return copy
      })
    } else if (msg.type === 'corrections') {
      const { corrections, suggested_replies, new_vocab } = msg.content
      setMessages((m) => {
        const copy = [...m]
        for (let i = copy.length - 1; i >= 0; i--) {
          if (copy[i].role === 'user') { copy[i] = { ...copy[i], corrections }; break }
        }
        return copy
      })
      setSuggested(suggested_replies || [])
      setNewVocab(new_vocab || [])
    } else if (msg.type === 'done') {
      setMessages((m) => m.map((x) => (x.streaming ? { ...x, streaming: false } : x)))
      setSending(false)
    } else if (msg.type === 'error') {
      setError(msg.message)
      setSending(false)
      setMessages((m) => m.map((x) => (x.streaming ? { ...x, streaming: false } : x)))
    }
  }

  function sendMessage(text) {
    const content = text.trim()
    const ws = wsRef.current
    if (!content || !sessionId || sending || !ws || ws.readyState !== WebSocket.OPEN) return
    setMessages((m) => [
      ...m,
      { id: tmpId(), role: 'user', content, corrections: [] },
      { id: tmpId(), role: 'assistant', content: '', streaming: true },
    ])
    setSuggested([])
    setNewVocab([])
    setError(null)
    setSending(true)
    ws.send(JSON.stringify({ sessionId, content, correctionMode }))
    setInput('')
  }

  return (
    <div className="flex h-full flex-col">
      {/* Persona selector */}
      <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
        {personas.map((p) => (
          <button
            key={p.id}
            onClick={() => setPersonaId(p.id)}
            className={`flex shrink-0 flex-col items-center gap-1 ${personaId === p.id ? '' : 'opacity-60'}`}
          >
            <span className={`flex h-11 w-11 items-center justify-center rounded-full text-sm font-semibold text-white ${p.color}`}>{p.initials}</span>
            <span className="max-w-[64px] truncate text-[10px] text-gray-600 dark:text-gray-400">{p.name_en}</span>
          </button>
        ))}
      </div>

      {persona && (
        <div className="mb-2 border-b border-gray-200 pb-2 dark:border-gray-800">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-chinese text-sm font-medium">{persona.name_zh}</div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400">{persona.status}</div>
            </div>
          </div>
          <div className="mt-2 flex gap-1 rounded-lg bg-gray-100 p-0.5 text-xs dark:bg-gray-900">
            {CORRECTION_MODES.map((m) => (
              <button
                key={m.key}
                onClick={() => setCorrectionMode(m.key)}
                className={`flex-1 rounded-md py-1 font-medium ${correctionMode === m.key ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-gray-50' : 'text-gray-500'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto">
        {messages.length === 0 && (
          <p className="py-10 text-center text-sm text-gray-400">Say something to start — in Chinese.</p>
        )}
        {messages.map((m) =>
          m.role === 'assistant' ? (
            <AssistantBubble key={m.id} message={m} />
          ) : (
            <UserBubble key={m.id} message={m} persona={persona} />
          ),
        )}
        <div ref={bottomRef} />
      </div>

      {/* New vocab save chips */}
      {newVocab.length > 0 && <VocabChips vocab={newVocab} />}

      {/* Suggested replies */}
      {suggested.length > 0 && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {suggested.map((s, i) => (
            <button
              key={i}
              onClick={() => sendMessage(s.zh)}
              className="shrink-0 rounded-lg border border-gray-300 px-3 py-1.5 text-left dark:border-gray-700"
            >
              <div className="font-chinese text-[10px] text-purple-500">{s.pinyin}</div>
              <div className="font-chinese text-sm">{s.zh}</div>
            </button>
          ))}
        </div>
      )}

      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}

      {/* Input bar */}
      <div className="mt-2 flex items-center gap-2 border-t border-gray-200 pt-2 dark:border-gray-800">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && sendMessage(input)}
          placeholder="写中文…"
          className="flex-1 rounded-full border border-gray-300 bg-white px-4 py-2 font-chinese text-base outline-none focus:border-blue-400 dark:border-gray-700 dark:bg-gray-900"
        />
        <button
          onClick={() => sendMessage(input)}
          disabled={sending || !input.trim()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white disabled:opacity-50"
        >
          <Send size={18} />
        </button>
      </div>
    </div>
  )
}

function UserBubble({ message, persona }) {
  return (
    <div className="flex flex-col items-end">
      <div className="max-w-[80%] rounded-2xl rounded-br-sm bg-blue-100 px-3 py-2 font-chinese text-base leading-relaxed text-gray-900 dark:bg-blue-900/40 dark:text-gray-100">
        {message.content}
      </div>
      {message.corrections?.length > 0 && (
        <div className="mt-1 w-full max-w-[90%] space-y-1">
          {message.corrections.map((c, i) => (
            <div key={i} className="rounded-lg border-l-2 border-amber-400 bg-amber-50 p-2 text-sm dark:bg-amber-950/30">
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">{persona?.correctionLabel || 'Correction'}</div>
              <div className="font-chinese">
                <span className="text-gray-400 line-through">{c.original}</span>
                <span className="mx-1 text-gray-300">→</span>
                <span>{c.corrected}</span>
              </div>
              {c.corrected_pinyin && <div className="font-chinese text-[11px] text-purple-500">{c.corrected_pinyin}</div>}
              {c.explanation && <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-300">{c.explanation}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function AssistantBubble({ message }) {
  const [pinyinOn, setPinyinOn] = useState(false)
  const [words, setWords] = useState(null)
  const [loading, setLoading] = useState(false)
  const [popup, setPopup] = useState(null)
  const [savedSet, setSavedSet] = useState(() => new Set())

  async function togglePinyin() {
    if (pinyinOn) return setPinyinOn(false)
    if (!words && message.content && !message.streaming) {
      setLoading(true)
      try {
        const { data } = await api.post('/api/chat/annotate', { text: message.content })
        setWords(data.words || [])
      } catch {
        setWords([])
      }
      setLoading(false)
    }
    setPinyinOn(true)
  }

  async function save(w) {
    await api.post('/api/vocab', { word: { hanzi: w.text, pinyin: w.pinyin, english: w.english, hsk_level: w.hsk_level ?? null, source_type: 'chat' } })
    setSavedSet((p) => new Set([...p, w.text]))
  }

  return (
    <div className="flex flex-col items-start">
      <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-gray-200 bg-white px-3 py-2 text-base leading-relaxed dark:border-gray-800 dark:bg-gray-900">
        {pinyinOn && words ? (
          <span className="font-chinese">
            {words.map((w, i) =>
              w.is_punctuation ? (
                <span key={i}>{w.text}</span>
              ) : (
                <ruby key={i} className="mx-px inline-flex flex-col-reverse items-center align-bottom">
                  <span onClick={() => setPopup(w)} className={`cursor-pointer border-b ${savedSet.has(w.text) || w.known ? 'border-green-400' : 'border-blue-300'}`}>{w.text}</span>
                  <rt className="text-[10px] font-normal leading-tight text-purple-500">{w.pinyin}</rt>
                </ruby>
              ),
            )}
          </span>
        ) : (
          <span className="font-chinese">{message.content || (message.streaming ? '…' : '')}</span>
        )}
      </div>
      {message.content && !message.streaming && (
        <button onClick={togglePinyin} className="mt-0.5 text-[10px] font-medium text-gray-400">
          {loading ? 'Loading…' : pinyinOn ? 'Hide pinyin' : 'Pinyin'}
        </button>
      )}
      {popup && (
        <div className="mt-1 w-full max-w-[85%] rounded-lg border border-gray-200 bg-gray-50 p-2 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex items-start justify-between">
            <div>
              <span className="font-chinese text-base">{popup.text}</span>
              <span className="ml-2 font-chinese text-xs text-purple-500">{popup.pinyin}</span>
              <div className="text-xs text-gray-600 dark:text-gray-300">{popup.english}</div>
            </div>
            <button onClick={() => setPopup(null)} className="text-xs text-gray-400">Close</button>
          </div>
          <button
            onClick={() => save(popup)}
            disabled={savedSet.has(popup.text)}
            className={`mt-1 w-full rounded-md py-1 text-xs font-medium ${savedSet.has(popup.text) ? 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300' : 'bg-blue-600 text-white'}`}
          >
            {savedSet.has(popup.text) ? 'Saved ✓' : 'Save to vocabulary'}
          </button>
        </div>
      )}
    </div>
  )
}

function VocabChips({ vocab }) {
  const [saved, setSaved] = useState(() => new Set())
  async function save(w) {
    await api.post('/api/vocab', { word: { hanzi: w.hanzi, pinyin: w.pinyin, english: w.english, source_type: 'chat' } })
    setSaved((p) => new Set([...p, w.hanzi]))
  }
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {vocab.map((w) => (
        <button
          key={w.hanzi}
          onClick={() => save(w)}
          disabled={saved.has(w.hanzi)}
          className={`rounded-full border px-2 py-1 text-xs ${saved.has(w.hanzi) ? 'border-green-300 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950/30' : 'border-gray-300 dark:border-gray-700'}`}
        >
          <span className="font-chinese">{w.hanzi}</span> <span className="text-gray-500">{w.pinyin}</span>
        </button>
      ))}
    </div>
  )
}
