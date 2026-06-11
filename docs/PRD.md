# Hanyu — Product Requirements Document

**Version:** 1.0  
**Status:** Ready for development  
**Stack:** React PWA · Node.js · Supabase · Railway · Vercel · Anthropic Claude API

---

## 1. Product Overview

Hanyu is a personal Mandarin Chinese language learning app delivered as a Progressive Web App (PWA). It is designed for a single user learning Mandarin with the goal of reaching HSK 4 proficiency. The app is personal-use, self-hosted, and AI-powered throughout.

The core philosophy is **learning through personal context** — vocabulary and grammar are acquired through the student's own writing, conversations, and reading rather than abstract drill lists. Every feature feeds back into a central personal vocabulary and grammar record that grows with the student.

---

## 2. Target User

Single user. Adult learner. Currently at approximately HSK 2 level. Goal: HSK 4 proficiency and conversational fluency. Based in Munich, Germany. Uses the app on a mobile phone via browser (PWA installed to home screen). Writes in a mix of Chinese and English, which the app handles gracefully.

---

## 3. Five Core Screens

Navigation: fixed bottom nav bar with five tabs.

```
Journal | Stories | Flashcards | Chat | Progress
```

---

## 4. Feature Specifications

### 4.1 Journal

**Purpose:** Daily diary entries written in Mandarin (or mixed Chinese/English). The primary content creation loop. Every entry is analysed by Claude and feeds vocabulary and grammar data into the user's personal record.

**Three tabs within Journal:**
- **Today** — write today's entry
- **Feedback** — review AI corrections on the latest entry
- **Past entries** — scrollable archive of all previous entries

#### Today tab
- Full-width textarea with placeholder: *"今天… Write about your day in Chinese. Mix languages if you need to — just write."*
- Character count displayed below textarea
- "Get feedback →" button submits the entry
- The hint copy: *"Mix Chinese and English freely — write what you mean, we'll help with the rest"*
- Entry date displayed above textarea

#### Feedback tab
**Triggered after submitting an entry. Shows:**

1. **Annotated entry** — original text displayed with:
   - Strikethrough on incorrect phrases
   - Blue underlined corrected versions (tap to expand explanation)
   - Only one explanation open at a time
   - Explanations appear below the entry text as cards with amber left border

2. **Overall feedback card** containing:
   - One paragraph of qualitative feedback
   - Four score bars: Grammar, Vocabulary, Fluency, Naturalness (each 0–100)

3. **New words section** — vocabulary extracted from the entry:
   - Each word shown as a chip: Chinese characters, pinyin, English meaning
   - Tap chip to toggle save to flashcard deck
   - "Save all" button to save all at once
   - Words already in glossary shown as already-saved

#### Past entries tab
- List of entries grouped by month
- Each entry shows: date, first line preview, badges for correction count and new word count
- "No corrections" badge shown in green when entry was error-free
- Tap any entry to view its feedback

#### Claude call — Journal feedback
**Endpoint:** `POST /api/journal/feedback`

**System prompt:** You are a Mandarin Chinese language tutor. Analyse the student's journal entry and return structured JSON only. No prose outside the JSON.

**User message includes:**
- The journal entry text
- The student's known vocabulary list (array of `{hanzi, pinyin, english}`)
- The student's grammar concept history (array of `{concept, status}`)
- HSK target level (4)

**Response schema:**
```json
{
  "corrections": [
    {
      "original": "string",
      "corrected": "string",
      "corrected_pinyin": "string",
      "explanation": "string",
      "grammar_concept": "string or null"
    }
  ],
  "scores": {
    "grammar": 0-100,
    "vocabulary": 0-100,
    "fluency": 0-100,
    "naturalness": 0-100
  },
  "overall_feedback": "string",
  "new_words": [
    {
      "hanzi": "string",
      "pinyin": "string",
      "english": "string",
      "hsk_level": "1|2|3|4|5|6",
      "example_zh": "string",
      "example_en": "string"
    }
  ],
  "grammar_flags": [
    {
      "concept_key": "string",
      "status": "introduced|practiced|error"
    }
  ]
}
```

**Model:** Claude Sonnet 4.6  
**Caching:** Cache the system prompt and vocabulary list prefix. Vocabulary list changes infrequently.

---

### 4.2 Stories

**Purpose:** Graded reading in Mandarin. Comprehensible input method — stories slightly above the student's current level, with tap-to-translate for unknown words.

#### Story library screen
- Search bar at top
- Filter chips: All, HSK 1, HSK 2, HSK 3, HSK 4, Daily life, Food, Travel, Work
- **Featured card** — "Best match" story recommended based on vocabulary overlap with student's glossary. Shows: title (Chinese), subtitle (English), HSK level badge, familiarity percentage, estimated reading time
- **Story list** — each row shows:
  - Colour-coded category icon
  - Chinese title
  - English subtitle
  - HSK level badge
  - Reading time
  - Familiarity percentage (colour-coded: green ≥90%, blue 80–89%, amber <80%)
  - Green tick if already read
- **"Generate a story for me"** button at bottom — opens a prompt modal

**Familiarity percentage** calculated server-side by comparing story vocabulary against student's known words list.

#### Story reader screen
- Top bar: back button, story title, HSK badge, reading progress bar
- Story text rendered with word-level annotation (see below)
- **Pinyin button** per AI message — toggles ruby text display above each character
- **Tap any character** when pinyin is visible → word popup showing: characters, pinyin, English meaning, example sentence, "Save to vocabulary" button
- **Legend** at bottom of story: New word (blue underline), Saved (green underline), Grammar note (amber dashed underline)
- **Suggested next actions** after completing story: save all new words, read again, next story

#### Story annotation
Stories are pre-annotated when first loaded by a user. The annotation is cached in the database — never re-generated for the same story.

**Claude call — Story annotation**  
**Endpoint:** `POST /api/stories/annotate`

**Returns per-word JSON:**
```json
{
  "words": [
    {
      "text": "string",
      "pinyin": "string",
      "english": "string",
      "is_punctuation": boolean,
      "hsk_level": "string or null",
      "known": boolean
    }
  ]
}
```

**Model:** Claude Haiku 4.5 (cost optimisation — annotation is mechanical)  
**Batch processing:** Use Anthropic Batch API for pre-annotating curated story library (50% cost saving)

#### Custom story generation
**Endpoint:** `POST /api/stories/generate`

**Prompt includes:**
- Topic requested by user
- HSK level target
- Student's known vocabulary list (to use as scaffolding)
- Target new word count (5–10 new words)
- Story length preference (short ~150 words / medium ~300 words)

**Returns:** Story text + pre-annotated word array in single response  
**Model:** Claude Sonnet 4.6

---

### 4.3 Flashcards

**Purpose:** Spaced repetition review of saved vocabulary. Typed-answer format — no self-rating.

#### Pre-session screen
- Summary of cards due today: new / review / retry counts
- Mode toggle: Chinese → English or English → Chinese
- "Start session" button

#### Card session screen
- Progress bar (cards completed / total due)
- Top: session title, card count
- **Mode toggle** — Chinese → English or English → Chinese (changeable mid-session)
- **Card face** — single large Chinese character or English phrase
- **Input field** with:
  - Placeholder: "Type your answer…" or "Characters or pinyin…"
  - For English → Chinese mode: hint text "Pinyin accepted — tones optional"
  - **Peek button** inside input field — revealed before answering
  - Submit button (arrow icon) or press Enter

**Peek behaviour:**
- Tapping Peek before answering flips the card immediately
- Marks the card as wrong (same as incorrect answer)
- Amber banner appears: *"You peeked — this card will be marked for more practice"*
- "Next card →" button shown, styled amber

**Correct answer behaviour:**
- Input border turns green
- Feedback: "Correct!" with optional note if pinyin was accepted as near-miss
- "Next card →" button shown, styled green
- Flip button remains available to review back of card

**Wrong answer behaviour:**
- Input border turns red
- Correct answer shown inline in feedback
- "Got it, needs more practice →" button shown, styled red
- Flip button remains available

**Card back (always accessible after answering or peeking):**
- Pinyin (toned)
- Chinese characters
- English meaning
- Example sentence from source (journal entry or story title shown as source label)

#### Answer matching logic

**Chinese → English mode:**
- Accept any of the semicolon-separated meanings
- Strip leading "to " for verb matching
- Levenshtein distance ≤ 1 accepted as correct (minor typo forgiveness)
- Partial match: user answer contained within correct answer or vice versa → correct

**English → Chinese mode:**
- Exact character match → correct
- Pinyin with tones → correct
- Pinyin without tones (tone-stripped normalisation) → correct
- Pinyin with minor typos (Levenshtein ≤ 25% of word length) → correct with note showing correct toned pinyin
- **Tones are NEVER required** — toneless pinyin always accepted

#### SRS scheduling algorithm

All scheduling is automatic. No self-rating.

**Correct answer:** interval doubles  
`1 day → 2 → 4 → 8 → 21 → 60 days`

**Wrong answer or peek:** reset to 1-day interval, card re-queues later in same session (3–5 cards later), retry until correct in session before normal scheduling resumes

**Long-term memory threshold:** 3 correct answers at 21-day interval or beyond

**New word introduction:** when due-review queue < 10 cards, introduce 5–10 new words automatically. Words from recent journal entries and stories prioritised over HSK list words.

**Redis queue:** Daily cron job pre-computes each user's due cards at midnight and writes to Redis. Flashcard screen loads instantly.

#### Completion screen
- Session complete message
- Stats: correct count, wrong count, new cards reviewed, time taken
- "Review again" option

---

### 4.4 Chat

**Purpose:** Conversational practice with AI language partners. Each partner has a distinct teaching personality. All conversation history is persistent and never wiped.

#### Persona selection
Horizontal scrollable row at top of chat screen. Ten personas, each with:
- Avatar (initials in coloured circle)
- Character name in English

**Persona status line format (always):**  
`[Personality trait] · [HSK level range] · [conversational style]`

**Full persona roster:**

| Persona | Chinese name | Status line |
|---|---|---|
| Hermione Granger | 赫敏·格兰杰 | Studious · HSK 3–4 · precise and encouraging |
| Harry Potter | 哈利·波特 | Adventurous · HSK 2–3 · casual and friendly |
| Ron Weasley | 罗恩·韦斯莱 | Easy-going · HSK 1–2 · slow-paced and humorous |
| Dumbledore | 邓布利多 | Wise · HSK 4 · philosophical and patient |
| Prof. Lupin | 卢平教授 | Teacher · HSK 3 · explains grammar gently |
| Prof. Snape | 斯内普教授 | Demanding · HSK 4 · blunt and exacting |
| Prof. McGonagall | 麦格教授 | Strict · HSK 3–4 · structured and no-nonsense |
| Draco Malfoy | 马尔福 | Arrogant · HSK 3 · challenging and sharp |
| Fred & George | 弗雷德和乔治 | Chaotic · HSK 1–2 · playful and full of wordplay |
| Luna Lovegood | 卢娜·洛夫古德 | Dreamy · HSK 2–3 · tangential and imaginative |

**Switching personas starts a new conversation thread.** Each persona has its own persistent conversation history. Previous sessions are archived and browsable within each persona's thread, grouped by date.

#### Correction mode toggle
Three options, user-selectable mid-conversation:
- **Off** — no corrections
- **After each message** — correction card appears inline below each student message
- **End of session** — corrections summarised as a card when student ends session

#### Message display
**AI messages:**
- Standard chat bubble
- **Pinyin button** on each AI message — toggles ruby text annotation above characters
- When pinyin is active, **tapping any individual character** shows word popup:
  - Chinese characters, pinyin, English meaning
  - "Save to vocabulary" button
  - Tapping punctuation does nothing
- Pinyin must be toggled on before individual character taps work

**Student messages:**
- Standard chat bubble, right-aligned
- If corrections mode is on, correction card appears below the bubble

**Correction card format:**
- Amber left border
- Label: varies by persona (Snape: "Wrong. Here is the correct form:" / Hermione: "A small correction, if I may…" / etc.)
- Strikethrough original
- Corrected version with pinyin
- One-sentence explanation
- Save chips for new vocabulary surfaced in correction

**Suggested replies:**
- Row of tappable chips below input
- Each chip shows: pinyin on top line, Chinese characters below
- Always visible, always have pinyin

#### Input bar
- Expandable text input
- Send button
- No voice/microphone in v1

#### Claude call — Chat
**Endpoint:** `POST /api/chat/message` (streaming via WebSocket)

**System prompt per persona** — each persona has a distinct system prompt specifying:
- Character personality and speech register
- How aggressively to correct errors
- What topics to raise
- How to respond to the correction_mode setting
- Language level to pitch conversation at

**Message payload includes:**
- Full conversation history (all prior messages in this session)
- Correction mode setting
- Student's current HSK level
- Student's known vocabulary list (for contextual awareness)
- Whether to append corrections JSON to response

**Response format when corrections enabled:**
```json
{
  "message": "string (the conversational reply in Chinese)",
  "corrections": [
    {
      "original": "string",
      "corrected": "string",
      "corrected_pinyin": "string",
      "explanation": "string"
    }
  ],
  "suggested_replies": [
    {
      "zh": "string",
      "pinyin": "string"
    }
  ],
  "new_vocab": [
    {
      "hanzi": "string",
      "pinyin": "string",
      "english": "string"
    }
  ]
}
```

**Model:** Claude Sonnet 4.6  
**Streaming:** Yes — stream the message text token by token via WebSocket. Parse corrections JSON from the end of the stream after `---CORRECTIONS---` delimiter.  
**Prompt caching:** Cache the persona system prompt (identical on every message for a given persona).  
**History management:** After 50 messages, summarise oldest 20 messages into a single summary message to manage token limits.

---

### 4.5 Progress

**Purpose:** Dashboard showing the student's assessed language level and learning activity.

#### Hero section (top of screen)
- Character image: `https://i.imgur.com/omQwSjj.jpeg` displayed at top left
- Level badge floating above character: **HSK [X.X]** (e.g. "HSK 2.4")
- Level number displayed large next to character
- "Last assessed [date/time]" in small muted text
- Progress bar: "Progress to HSK [next level]" with percentage fill
- Hint text: "Based on vocabulary, grammar and conversation"

#### Level breakdown card
Five dimensions, each with a bar and sub-level score:
- Vocabulary
- Grammar  
- Writing
- Conversation
- Reading

Each bar filled proportionally. Each score shown as decimal HSK level (e.g. HSK 2.8).

#### AI insights card
Three insight blocks:
- **Strongest area** (green label)
- **Focus area** (amber label)
- **Recent progress** (blue label)

Each block: label + 1–2 sentence insight generated by Claude based on all activity data.

#### Study streak card
- Large streak number (days)
- Personal best note
- Seven-day dot row: Mon–Sun, showing done/today/future states

#### HSK vocabulary coverage card
- Four bars: HSK 1, 2, 3, 4
- Each shows: percentage fill, word count (known/total)
- Colour-coded per level

#### Activity heatmap card
- 5-week GitHub-style grid (7 columns × 5 rows)
- Four intensity levels: none/low/medium/high
- Day-of-week labels
- Less/More legend

#### Period toggle
Week / Month / All — changes the scope of displayed stats (streak, activity grid). HSK level and breakdown are always current regardless of period.

#### Claude call — Level assessment
**Endpoint:** `POST /api/progress/assess` (background, non-blocking)

**Triggered:** After every 5 meaningful interactions (journal entry, chat session ≥10 messages, story completion). Never triggered mid-session.

**Prompt includes:**
- All journal entries from last 30 days with their correction data
- Grammar concept log (all concepts, statuses, use counts)
- Vocabulary stats (total known, words at each SRS interval stage)
- Flashcard review accuracy by word
- Chat session count and message count
- Story completion count and HSK levels of stories read

**Returns:**
```json
{
  "overall_level": 2.4,
  "dimensions": {
    "vocabulary": 2.8,
    "grammar": 2.2,
    "writing": 2.5,
    "conversation": 2.1,
    "reading": 2.6
  },
  "insights": {
    "strongest": "string",
    "focus": "string",
    "recent_progress": "string"
  }
}
```

**Model:** Claude Sonnet 4.6  
**Caching:** Full prompt cached — assessment data changes slowly.

---

## 5. Data Model

### users
```sql
id uuid PRIMARY KEY
email text UNIQUE NOT NULL
hsk_target_level integer DEFAULT 4
current_hsk_level decimal(3,1) DEFAULT 1.0
level_last_assessed_at timestamptz
created_at timestamptz DEFAULT now()
```

### journal_entries
```sql
id uuid PRIMARY KEY
user_id uuid REFERENCES users(id)
content_original text NOT NULL
content_corrected text
corrections jsonb
scores jsonb
overall_feedback text
written_at timestamptz DEFAULT now()
```

### vocab_items
```sql
id uuid PRIMARY KEY
user_id uuid REFERENCES users(id)
hanzi text NOT NULL
pinyin text NOT NULL
english text NOT NULL
hsk_level text
source_type text CHECK (source_type IN ('journal','story','chat'))
source_id uuid
example_zh text
example_en text
srs_interval_days integer DEFAULT 1
srs_correct_streak integer DEFAULT 0
srs_last_reviewed_at timestamptz
next_review_at timestamptz DEFAULT now()
created_at timestamptz DEFAULT now()
UNIQUE(user_id, hanzi)
```

### flashcard_reviews
```sql
id uuid PRIMARY KEY
vocab_id uuid REFERENCES vocab_items(id)
user_id uuid REFERENCES users(id)
mode text CHECK (mode IN ('zh_to_en','en_to_zh'))
correct boolean NOT NULL
peeked boolean DEFAULT false
response_ms integer
reviewed_at timestamptz DEFAULT now()
```

### grammar_concepts
```sql
id uuid PRIMARY KEY
user_id uuid REFERENCES users(id)
concept_key text NOT NULL
concept_name text NOT NULL
status text CHECK (status IN ('introduced','practicing','mastered'))
correct_uses integer DEFAULT 0
incorrect_uses integer DEFAULT 0
last_seen_at timestamptz
UNIQUE(user_id, concept_key)
```

### chat_sessions
```sql
id uuid PRIMARY KEY
user_id uuid REFERENCES users(id)
persona_id text NOT NULL
started_at timestamptz DEFAULT now()
last_message_at timestamptz
message_count integer DEFAULT 0
summary text
```

### chat_messages
```sql
id uuid PRIMARY KEY
session_id uuid REFERENCES chat_sessions(id)
role text CHECK (role IN ('user','assistant'))
content text NOT NULL
corrections jsonb
sent_at timestamptz DEFAULT now()
```

### stories
```sql
id uuid PRIMARY KEY
title_zh text NOT NULL
title_en text
hsk_level text NOT NULL
category text
word_count integer
ai_generated boolean DEFAULT false
content text NOT NULL
created_at timestamptz DEFAULT now()
```

### story_annotations
```sql
id uuid PRIMARY KEY
story_id uuid REFERENCES stories(id)
annotation jsonb NOT NULL
created_at timestamptz DEFAULT now()
```

### story_reads
```sql
id uuid PRIMARY KEY
user_id uuid REFERENCES users(id)
story_id uuid REFERENCES stories(id)
completed boolean DEFAULT false
words_saved integer DEFAULT 0
read_at timestamptz DEFAULT now()
```

### hsk_level_assessments
```sql
id uuid PRIMARY KEY
user_id uuid REFERENCES users(id)
overall_level decimal(3,1)
dimensions jsonb
insights jsonb
assessed_at timestamptz DEFAULT now()
```

---

## 6. API Endpoints

### Auth
```
POST   /api/auth/login
POST   /api/auth/logout
GET    /api/auth/session
```

### Journal
```
POST   /api/journal/entries          — create entry + trigger feedback
GET    /api/journal/entries          — list all entries (paginated)
GET    /api/journal/entries/:id      — get single entry with feedback
```

### Stories
```
GET    /api/stories                  — list stories with familiarity scores
GET    /api/stories/:id              — get story with annotation
POST   /api/stories/:id/annotate     — annotate (cached, idempotent)
POST   /api/stories/generate         — generate custom story
POST   /api/stories/:id/complete     — mark as read, save words
```

### Flashcards
```
GET    /api/flashcards/due           — get today's due cards
POST   /api/flashcards/review        — submit review result, update SRS
GET    /api/flashcards/stats         — session statistics
```

### Chat
```
GET    /api/chat/personas            — list personas
GET    /api/chat/sessions/:personaId — list sessions for persona
GET    /api/chat/sessions/:id/messages — get messages in session
WS     /api/chat/stream              — streaming chat WebSocket
POST   /api/chat/sessions/:id/end    — end session, trigger end-of-session corrections if enabled
```

### Vocabulary
```
GET    /api/vocab                    — full glossary
POST   /api/vocab                    — add word(s)
DELETE /api/vocab/:id                — remove word
```

### Progress
```
GET    /api/progress                 — dashboard data
POST   /api/progress/assess          — trigger level assessment (async)
GET    /api/progress/history         — assessment history
```

---

## 7. Authentication

Supabase Auth with email/password. Single user — no registration flow needed in v1. Admin creates the user account directly via Supabase dashboard. JWT tokens stored in httpOnly cookies. All API routes protected by middleware that validates the JWT.

---

## 8. Caching Strategy

**Redis (Upstash):**
- Daily due-card queue per user (computed at midnight by cron job)
- Story annotation cache key: `story_annotation:{story_id}` (permanent)
- Session token cache

**Supabase / Postgres:**
- Story annotations stored in `story_annotations` table (never re-generated)
- Vocabulary list cached on backend in memory per request (not Redis) — list is queried fresh per AI call but results used within the same request

---

## 9. Environment Variables

```bash
# Supabase
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Anthropic
ANTHROPIC_API_KEY=

# Redis (Upstash)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# App
NODE_ENV=
JWT_SECRET=
CORS_ORIGIN=https://yourdomain.com
```

---

## 10. Non-functional Requirements

- **Mobile-first:** all screens designed for 375px viewport minimum. PWA installable from browser.
- **Offline:** flashcard review queue works offline using service worker cache. Journal entry drafts cached locally if offline.
- **Performance:** story reader loads in <2 seconds. Flashcard session loads instantly (pre-queued).
- **Streaming:** chat responses stream token by token via WebSocket. No waiting for full response.
- **No loading skeletons on primary content** — data should be ready before screen renders where possible.
- **SSL:** all traffic HTTPS. Custom domain via Vercel (frontend) and Railway (backend).

---

## 11. Out of Scope for v1

- Voice input or audio playback
- Handwriting recognition
- Multiple user accounts / registration
- Native iOS/Android apps
- Social or sharing features
- Payment or subscription logic
