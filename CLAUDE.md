# CLAUDE.md — Hanyu Mandarin Learning App

This file tells Claude Code everything it needs to build and work on the Hanyu app correctly. Read this before touching any code.

---

## What this app is

A personal Mandarin Chinese learning PWA for a single user. Five features: journal with AI feedback, graded story reader, spaced-repetition flashcards, AI chat with Harry Potter personas, and a progress dashboard with AI-assessed HSK level.

The full product spec is in `docs/PRD.md`. Read it.

---

## Stack

```
Frontend:   React 18 + Vite + Tailwind CSS (PWA via vite-plugin-pwa)
Backend:    Node.js 24 + Express + WebSocket (ws library)
Database:   Supabase (PostgreSQL + Auth)
Cache:      Upstash Redis (REST API — no TCP Redis client)
AI:         Anthropic Claude API (@anthropic-ai/sdk)
Frontend hosting: Vercel
Backend hosting:  Railway
Repo:       Monorepo — /client and /server directories
```

---

## Project structure

```
/
├── client/                    # React PWA
│   ├── src/
│   │   ├── components/        # Shared UI components
│   │   ├── screens/           # One file per screen
│   │   │   ├── Journal.jsx
│   │   │   ├── Stories.jsx
│   │   │   ├── Flashcards.jsx
│   │   │   ├── Chat.jsx
│   │   │   └── Progress.jsx
│   │   ├── hooks/             # Custom React hooks
│   │   ├── lib/               # API client, utils
│   │   ├── store/             # Zustand state
│   │   └── main.jsx
│   ├── public/
│   ├── index.html
│   └── vite.config.js
│
├── server/                    # Node.js API
│   ├── routes/                # One file per domain
│   │   ├── journal.js
│   │   ├── stories.js
│   │   ├── flashcards.js
│   │   ├── chat.js
│   │   ├── vocab.js
│   │   └── progress.js
│   ├── services/              # Business logic
│   │   ├── claude.js          # All Anthropic API calls
│   │   ├── srs.js             # SRS scheduling logic
│   │   ├── pinyin.js          # Pinyin matching/normalisation
│   │   └── redis.js           # Upstash Redis client
│   ├── middleware/
│   │   └── auth.js            # JWT validation
│   ├── db/
│   │   └── supabase.js        # Supabase client
│   ├── ws/
│   │   └── chat.js            # WebSocket handler
│   └── index.js               # Entry point
│
├── supabase/
│   └── migrations/            # SQL migration files
│
├── docs/
│   ├── PRD.md
│   ├── CLAUDE.md              # This file
│   ├── PROMPTS.md             # All Claude prompt templates
│   └── SCHEMA.md              # Database schema reference
│
├── .env.example
└── package.json               # Root — workspace scripts only
```

---

## Critical rules — read before writing any code

### 1. Pinyin matching is always tone-forgiving
When accepting pinyin answers in flashcard mode, tones are NEVER required. Strip all diacritics using Unicode NFD normalisation before comparing. A student typing `anjing` must match `ānjìng`. Do not introduce tone requirements anywhere. This is a firm product decision.

### 2. All AI calls go through server/services/claude.js
Never call the Anthropic API directly from a route file. All Claude calls are centralised in `server/services/claude.js`. Each call type has its own named function: `getJournalFeedback()`, `annotateStory()`, `getChatResponse()`, `generateStory()`, `assessLevel()`. This makes prompt management and caching changes easy to apply in one place.

### 3. Claude always returns JSON for structured calls
Journal feedback, story annotation, level assessment, and end-of-session chat corrections all return structured JSON. The system prompt for each call must include the instruction: *"Return valid JSON only. No prose, no markdown code fences, no explanation outside the JSON."* Always wrap the JSON parse in try/catch and return a 500 with a meaningful error if parsing fails.

### 4. Chat streams via WebSocket, not HTTP
The chat endpoint is a WebSocket connection (`ws://`). Text tokens stream as they arrive from Claude. The format for a streamed message is:
- `{"type": "token", "content": "string"}` — each token as it arrives
- `{"type": "corrections", "content": {...}}` — corrections JSON, sent after streaming completes
- `{"type": "done"}` — stream complete signal

Never switch chat to an HTTP endpoint. Streaming is essential for the chat UX.

### 5. The SRS scheduler never asks the user to rate difficulty
The SRS algorithm is fully automatic — correct/wrong/peeked is the only input. There is no "easy / hard / good" rating UI. The scheduling logic lives entirely in `server/services/srs.js`. The `updateInterval()` function takes `{vocabId, correct, peeked}` and returns the new `next_review_at` timestamp.

### 6. Story annotations are cached permanently
Once a story is annotated, the result is stored in the `story_annotations` table. Before calling Claude to annotate, always check if an annotation already exists for that `story_id`. If it does, return the cached version. Never re-annotate a story that already has an annotation.

### 7. Persona system prompts are in PROMPTS.md
Do not invent persona system prompts. They are defined in `docs/PROMPTS.md`. Each persona has a distinct voice, correction style, and topic preference. When building the chat route, load the system prompt for the requested `persona_id` from the PROMPTS module.

### 8. Chat history grows — manage token limits
After 50 messages in a session, summarise the oldest 20 into a `{"role": "system", "content": "Conversation summary: ..."}` message by calling `summariseChatHistory()` in `claude.js`. Replace the 20 messages with this single summary. Store the updated message array back to `chat_sessions.summary`. This prevents token limit errors on long sessions.

### 9. Mobile-first layout always
The app is used on a mobile phone. All layouts must work at 375px width. Use Tailwind's mobile-first breakpoints. The bottom nav bar is fixed at the bottom of the viewport. No horizontal overflow anywhere.

### 10. Supabase service role key only on server
The `SUPABASE_SERVICE_ROLE_KEY` is used only in `server/db/supabase.js`. The frontend uses the `SUPABASE_ANON_KEY` only via the Supabase client for auth. Never expose the service role key to the client.

---

## Authentication

Supabase Auth with email/password. Single user — no registration UI needed.

**Backend:** Every route (except `/api/auth/*`) is protected by `middleware/auth.js` which:
1. Reads the JWT from the `Authorization: Bearer <token>` header
2. Validates it using `supabase.auth.getUser(token)`
3. Attaches `req.user` to the request
4. Returns 401 if invalid

**Frontend:** On app load, check `supabase.auth.getSession()`. If no session, show the login screen. After login, store the session and attach the access token to all API requests via an Axios interceptor.

---

## Upstash Redis

Use the `@upstash/redis` package with REST API (not ioredis or node-redis — Upstash requires HTTP).

```js
import { Redis } from '@upstash/redis'
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
})
```

Redis is used for:
- `flashcards:due:{userId}` — array of vocab IDs due today (set by nightly cron, TTL 48h)
- `story:annotation:{storyId}` — cached annotation JSON (permanent, no TTL)

---

## Anthropic API patterns

### Prompt caching
Use `cache_control: {type: "ephemeral"}` on:
- The system prompt for each persona (identical on every chat message)
- The vocabulary list prefix in journal feedback and story annotation calls
- The assessment data in level assessment calls

### Model selection
```
Claude Sonnet 4.6  — journal feedback, chat, story generation, level assessment
Claude Haiku 4.5   — story annotation, flashcard hints, pinyin lookup
```

### Streaming chat
Use the `stream: true` option with the Anthropic SDK. Pipe tokens through the WebSocket connection as they arrive. Close the WebSocket cleanly after the `done` signal.

```js
const stream = await anthropic.messages.stream({
  model: 'claude-sonnet-4-20250514',
  max_tokens: 1024,
  messages: conversationHistory,
  system: personaSystemPrompt,
})

for await (const chunk of stream) {
  if (chunk.type === 'content_block_delta') {
    ws.send(JSON.stringify({ type: 'token', content: chunk.delta.text }))
  }
}
ws.send(JSON.stringify({ type: 'done' }))
```

---

## SRS algorithm

In `server/services/srs.js`:

```js
const INTERVALS = [1, 2, 4, 8, 21, 60] // days

function getNextInterval(currentInterval, correct) {
  if (!correct) return 1 // reset
  const currentIndex = INTERVALS.indexOf(currentInterval)
  if (currentIndex === -1 || currentIndex === INTERVALS.length - 1) {
    return currentInterval * 2 // beyond defined intervals, keep doubling
  }
  return INTERVALS[currentIndex + 1]
}

function isLongTermMemory(srsIntervalDays, srsCorrectStreak) {
  return srsIntervalDays >= 21 && srsCorrectStreak >= 3
}
```

---

## Pinyin normalisation

In `server/services/pinyin.js`:

```js
function stripTones(str) {
  return str.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '')
}

function levenshtein(a, b) { /* standard implementation */ }

function matchPinyin(userInput, correctPinyin) {
  const stripped = stripTones(userInput)
  const correct = stripTones(correctPinyin)
  if (stripped === correct) return { match: true, note: null }
  const dist = levenshtein(stripped, correct)
  const threshold = Math.max(1, Math.floor(correct.length * 0.25))
  if (dist <= threshold) return { match: true, note: `Correct pinyin is ${correctPinyin}` }
  return { match: false, note: null }
}
```

---

## Frontend state management

Use Zustand for global state. One store per domain:

```
useVocabStore    — vocabulary list, save/unsave actions
useFlashStore    — current session state, card queue
useChatStore     — active persona, session, message history
useProgressStore — HSK level, assessment data
useUserStore     — auth state, user profile
```

Do not use React Context for anything that changes frequently. Do not use Redux.

---

## PWA configuration

In `vite.config.js`, use `vite-plugin-pwa` with:
- `registerType: 'autoUpdate'`
- Offline cache: precache the app shell (HTML, JS, CSS)
- Runtime cache: flashcard due-queue API response (NetworkFirst, 48h TTL)
- Do NOT cache story content or chat — these must always be fresh

---

## Environment variables

Backend `.env`:
```
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
JWT_SECRET=
CORS_ORIGIN=https://yourdomain.com
NODE_ENV=production
PORT=3001
```

Frontend `.env`:
```
VITE_API_URL=https://api.yourdomain.com
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_WS_URL=wss://api.yourdomain.com
```

---

## Deployment

**Railway (backend):**
- Connects to GitHub repo, deploys `/server` directory
- Start command: `node index.js`
- Health check: `GET /health` returns 200

**Vercel (frontend):**
- Connects to GitHub repo, deploys `/client` directory
- Build command: `npm run build`
- Output directory: `dist`

**Supabase:**
- Migrations run via Supabase CLI: `supabase db push`
- Migration files in `/supabase/migrations/`

---

## Do not

- Do not add ESLint rules that conflict with the existing config
- Do not add a registration/signup flow — single user app
- Do not add voice features — out of scope for v1
- Do not add any self-rating to the flashcard SRS — it is automatic
- Do not make tones required for pinyin answers — ever
- Do not add payment, billing, or subscription logic
- Do not call the Anthropic API from the frontend
- Do not store the service role key anywhere accessible to the frontend
- Do not use `localStorage` for sensitive data — use httpOnly cookies for auth
- Do not add a dark mode toggle — implement system-preference dark mode via Tailwind's `dark:` classes, always on
