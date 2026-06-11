# ARCHITECTURE.md — System Design

---

## Stack overview

```
Browser (PWA)
    │
    ├── Vercel CDN
    │   └── React 18 + Vite PWA
    │       ├── Zustand state
    │       ├── React Query (server state)
    │       └── Tailwind CSS
    │
    │   HTTPS REST + WSS WebSocket
    │
    ├── Railway
    │   └── Node.js 20 + Express
    │       ├── JWT auth middleware
    │       ├── Route handlers
    │       ├── services/claude.js      ← all Anthropic calls
    │       ├── services/srs.js         ← SRS scheduling
    │       ├── services/pinyin.js      ← answer matching
    │       └── ws/chat.js              ← WebSocket handler
    │
    ├── Supabase
    │   ├── PostgreSQL
    │   └── Supabase Auth
    │
    └── Upstash Redis
        ├── Flashcard due-queue cache
        └── Story annotation cache key
```

---

## Request flows

### Journal feedback flow
```
1. User submits entry (POST /api/journal/feedback)
2. Auth middleware validates JWT
3. Fetch user vocab list from Supabase (cached in memory for this request)
4. Fetch grammar history from Supabase
5. Build prompt (system + user message with entry + vocab + grammar)
6. Call Claude Sonnet with prompt caching on vocab list prefix
7. Parse JSON response
8. Write journal entry + corrections to Supabase
9. Upsert new vocab items to vocab_items
10. Upsert grammar concept updates to grammar_concepts
11. Invalidate Redis due-queue (new words added)
12. Return structured response to frontend
13. Frontend renders annotated entry in Feedback tab
14. Check if assessment should trigger (every 5 entries) → async background call
```

### Flashcard session flow
```
1. User opens Flashcards (GET /api/flashcards/due)
2. Check Redis for cached due-queue: flashcards:due:{userId}
3. If cache miss: query Supabase for due vocab items, write to Redis (TTL 48h)
4. Return due cards with full vocab data
5. User answers each card
6. POST /api/flashcards/review with {vocabId, correct, peeked, mode, responseMs}
7. srs.js calculates new interval and next_review_at
8. Update vocab_items in Supabase
9. Write review to flashcard_reviews
10. If card was wrong: requeue locally on frontend (3-5 cards later)
```

### Chat message flow
```
1. Frontend opens WebSocket to wss://api.yourdomain.com/ws/chat
2. Sends: { sessionId, personaId, message, correctionMode }
3. Server auth validates JWT from WebSocket handshake (query param: ?token=...)
4. Load session + message history from Supabase
5. Check history length — if > 50 messages, summarise oldest 20 (async)
6. Build prompt: persona system prompt + history + new message
7. Apply prompt caching to persona system prompt
8. Stream Claude Sonnet response token by token
9. Each token: ws.send({ type: 'token', content: '...' })
10. After stream complete: parse corrections JSON
11. ws.send({ type: 'corrections', content: {...} })
12. ws.send({ type: 'done' })
13. Write assistant message + corrections to Supabase
14. Update session last_message_at and message_count
```

### Story load flow
```
1. User taps story (GET /api/stories/:id)
2. Server checks story_annotations table for existing annotation
3. If annotation exists: return story + cached annotation
4. If no annotation:
   a. Fetch user vocab list
   b. Call Claude Haiku to annotate
   c. Store annotation in story_annotations (permanent)
   d. Return story + fresh annotation
5. Frontend renders story with word-level ruby text available
6. User taps Pinyin button → all words show ruby text
7. User taps a word → popup with meaning + save button
```

---

## Caching strategy

| Data | Cache location | TTL | Invalidation |
|---|---|---|---|
| Flashcard due-queue | Upstash Redis | 48h | On new vocab added |
| Story annotations | Supabase table | Permanent | Never |
| Claude persona system prompts | Anthropic prompt cache | Session | Automatic |
| Claude vocab list prefix | Anthropic prompt cache | Session | Automatic |
| User vocab list (in-request) | Node.js memory | Per-request | N/A |

---

## Background jobs

### Nightly SRS queue computation (Railway cron)
Runs at 00:01 daily. Queries all vocab items due in next 48h, writes to Redis.

```js
// Cron schedule: '1 0 * * *'
async function computeDueQueue(userId) {
  const due = await supabase
    .from('vocab_items')
    .select('id')
    .eq('user_id', userId)
    .lte('next_review_at', new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString())
  
  await redis.set(
    `flashcards:due:${userId}`,
    JSON.stringify(due.data.map(v => v.id)),
    { ex: 172800 } // 48h TTL
  )
}
```

### Level assessment trigger
Not a scheduled job — triggered after every 5th meaningful interaction.
Runs as a non-blocking async call after the main response is sent.

```js
async function checkAndTriggerAssessment(userId) {
  const count = await getInteractionCountSinceLastAssessment(userId)
  if (count >= 5) {
    setImmediate(() => runLevelAssessment(userId)) // non-blocking
  }
}
```

---

## WebSocket authentication

WebSocket connections cannot send custom headers. Authentication uses a short-lived token passed as a query parameter on connection.

```
wss://api.yourdomain.com/ws/chat?token={accessToken}
```

The server validates this token on connection using `supabase.auth.getUser(token)`. If invalid, the connection is immediately closed with code 4001.

---

## Error handling

All API routes follow this pattern:

```js
router.post('/feedback', async (req, res) => {
  try {
    // ... logic
    res.json({ success: true, data: result })
  } catch (error) {
    if (error.name === 'AnthropicError') {
      return res.status(502).json({ error: 'AI service unavailable', code: 'AI_ERROR' })
    }
    if (error.name === 'JSONParseError') {
      return res.status(500).json({ error: 'Failed to parse AI response', code: 'PARSE_ERROR' })
    }
    console.error(error)
    res.status(500).json({ error: 'Internal server error', code: 'SERVER_ERROR' })
  }
})
```

Frontend displays user-friendly messages for each error code. Never show raw error messages to the user.

---

## CORS configuration

```js
app.use(cors({
  origin: process.env.CORS_ORIGIN, // https://yourdomain.com
  credentials: true,
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
}))
```

---

## Railway health check

```js
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})
```

Railway pings this endpoint every 30 seconds. If it fails, Railway restarts the service.
