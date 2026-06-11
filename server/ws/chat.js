import { getSupabase } from '../db/supabase.js'
import { streamChatResponse, summariseChatHistory } from '../services/claude.js'
import { getPersona, buildSystemPrompt, DELIMITER } from '../services/personas.js'

// Streaming chat WebSocket handler (CLAUDE.md rule #4, PRD §4.4).
//
// Client → server (JSON text frame): { sessionId, content, correctionMode }
// Server → client:
//   { type: 'token',       content: '<text>' }    — reply text, token by token
//   { type: 'corrections', content: { corrections, suggested_replies, new_vocab } }
//   { type: 'done' }
//   { type: 'error', message }
//
// The model emits the reply, then a line `---CORRECTIONS---`, then a JSON tail
// (see services/personas.js). We stream everything before the delimiter as
// tokens and parse the tail after the stream completes.

const CONTEXT_WINDOW = 30 // recent messages sent to Claude
const SUMMARISE_AFTER = 50 // total messages before we summarise the older ones

function send(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj))
}

// Split the final text into the visible reply and the parsed JSON tail.
function splitResponse(full) {
  const idx = full.indexOf(DELIMITER)
  if (idx === -1) return { reply: full.trim(), tail: null }
  const reply = full.slice(0, idx).trim()
  const tailRaw = full.slice(idx + DELIMITER.length).trim()
  let tail = null
  try {
    tail = JSON.parse(tailRaw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, ''))
  } catch {
    tail = null
  }
  return { reply, tail }
}

async function authenticate(req) {
  try {
    const url = new URL(req.url, 'http://localhost')
    const token = url.searchParams.get('token')
    if (!token) return null
    const { data, error } = await getSupabase().auth.getUser(token)
    if (error || !data?.user) return null
    return data.user
  } catch {
    return null
  }
}

async function handleMessage(ws, user, payload) {
  const sb = getSupabase()
  const { sessionId, content, correctionMode = 'after' } = payload
  if (!sessionId || !content?.trim()) {
    return send(ws, { type: 'error', message: 'sessionId and content are required' })
  }

  // Load + authorise the session.
  const { data: session } = await sb
    .from('chat_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!session) return send(ws, { type: 'error', message: 'Session not found' })

  const persona = getPersona(session.persona_id)
  if (!persona) return send(ws, { type: 'error', message: 'Unknown persona' })

  // Persist the student's message first.
  const { data: userMsg, error: umErr } = await sb
    .from('chat_messages')
    .insert({ session_id: sessionId, role: 'user', content: content.trim() })
    .select()
    .single()
  if (umErr) return send(ws, { type: 'error', message: umErr.message })

  // Build the context window: recent messages, trimmed to start with a user turn.
  const { data: history } = await sb
    .from('chat_messages')
    .select('role,content,sent_at')
    .eq('session_id', sessionId)
    .order('sent_at', { ascending: true })
  let recent = (history || []).slice(-CONTEXT_WINDOW).map((m) => ({ role: m.role, content: m.content }))
  while (recent.length && recent[0].role !== 'user') recent.shift()

  // Stream the reply.
  let full = ''
  let sent = 0
  let delimiterHit = false
  try {
    const stream = streamChatResponse({
      systemPrompt: buildSystemPrompt(persona, correctionMode),
      summary: session.summary || null,
      messages: recent,
    })

    for await (const event of stream) {
      if (event.type !== 'content_block_delta' || event.delta?.type !== 'text_delta') continue
      full += event.delta.text
      if (delimiterHit) continue
      const idx = full.indexOf(DELIMITER)
      if (idx === -1) {
        // Hold back the last (DELIMITER.length - 1) chars so a partial delimiter
        // is never streamed as visible text.
        const safeEnd = full.length - (DELIMITER.length - 1)
        if (safeEnd > sent) {
          send(ws, { type: 'token', content: full.slice(sent, safeEnd) })
          sent = safeEnd
        }
      } else {
        if (idx > sent) send(ws, { type: 'token', content: full.slice(sent, idx) })
        sent = idx
        delimiterHit = true
      }
    }
    await stream.finalMessage().catch(() => {})
  } catch (err) {
    return send(ws, { type: 'error', message: `Stream failed: ${err.message}` })
  }

  const { reply, tail } = splitResponse(full)
  // If there was no delimiter, flush any unsent reply text.
  if (!delimiterHit && reply.length > sent) send(ws, { type: 'token', content: reply.slice(sent) })

  const corrections = Array.isArray(tail?.corrections) ? tail.corrections : []
  const suggested = Array.isArray(tail?.suggested_replies) ? tail.suggested_replies : []
  const newVocab = Array.isArray(tail?.new_vocab) ? tail.new_vocab : []

  // Persist: corrections onto the student message; the assistant reply as a row.
  await sb.from('chat_messages').update({ corrections }).eq('id', userMsg.id)
  await sb.from('chat_messages').insert({ session_id: sessionId, role: 'assistant', content: reply })

  // Update session counters.
  const newCount = (session.message_count || 0) + 2
  await sb
    .from('chat_sessions')
    .update({ message_count: newCount, last_message_at: new Date().toISOString() })
    .eq('id', sessionId)

  // Inline corrections only in "after" mode; "end" mode stores them silently.
  send(ws, {
    type: 'corrections',
    content: {
      corrections: correctionMode === 'after' ? corrections : [],
      suggested_replies: suggested,
      new_vocab: newVocab,
    },
  })
  send(ws, { type: 'done' })

  // History management (rule #8): once the thread is long, summarise everything
  // older than the context window into session.summary.
  if (newCount > SUMMARISE_AFTER) {
    try {
      const older = (history || []).slice(0, -CONTEXT_WINDOW).map((m) => ({ role: m.role, content: m.content }))
      if (older.length >= 20) {
        const summary = await summariseChatHistory({ messages: older })
        await sb.from('chat_sessions').update({ summary }).eq('id', sessionId)
      }
    } catch {
      /* summarisation is best-effort */
    }
  }
}

export function attachChatHandler(wss) {
  wss.on('connection', async (ws, req) => {
    const user = await authenticate(req)
    if (!user) {
      send(ws, { type: 'error', message: 'Unauthorized' })
      return ws.close()
    }

    ws.on('message', async (raw) => {
      let payload
      try {
        payload = JSON.parse(raw.toString())
      } catch {
        return send(ws, { type: 'error', message: 'Invalid JSON' })
      }
      try {
        await handleMessage(ws, user, payload)
      } catch (err) {
        send(ws, { type: 'error', message: err.message })
      }
    })
  })
}
