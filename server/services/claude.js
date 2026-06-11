import Anthropic from '@anthropic-ai/sdk'

// ALL Anthropic API calls go through this module (CLAUDE.md rule #2). Each call
// type has its own named function. Prompts come from docs/PROMPTS.md verbatim
// (rule #7) — do not edit them here without updating that file.

// Model selection per CLAUDE.md "Model selection".
export const MODELS = {
  SONNET: 'claude-sonnet-4-6', // journal feedback, chat, story generation, level assessment
  HAIKU: 'claude-haiku-4-5-20251001', // story annotation, flashcard hints, pinyin lookup
}

let _client = null
export function getAnthropic() {
  if (_client) return _client
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    throw new Error('Anthropic not configured: set ANTHROPIC_API_KEY in server/.env')
  }
  _client = new Anthropic({ apiKey })
  return _client
}

// Concatenate the text blocks of a Claude response.
function textOf(message) {
  return message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
}

// Parse a structured JSON response. Claude is instructed to return JSON only
// (rule #3), but we defensively strip any stray markdown fences before parsing.
// Throws on invalid JSON — callers wrap in try/catch and return a 500.
function parseJson(raw) {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  return JSON.parse(cleaned)
}

const notImplemented = (name) => () => {
  throw new Error(`claude.${name}() not implemented yet`)
}

// ---------------------------------------------------------------------------
// 1. Journal feedback (docs/PROMPTS.md §1) — Sonnet, structured JSON.
// ---------------------------------------------------------------------------
const JOURNAL_SYSTEM = `You are a Mandarin Chinese language tutor analysing a student's journal entry.
The student is learning towards HSK 4. They write a mix of Chinese and English —
treat any English as an indication of vocabulary they haven't learned yet, not as
an error.

Analyse ONLY the Chinese portions. Identify grammatical errors, unnatural phrasing,
and word choice issues. Do not flag correct usage. Identify new vocabulary the student
used correctly that they should reinforce.

Return valid JSON only. No prose, no markdown code fences, no explanation outside
the JSON object.

JSON schema:
{
  "corrections": [
    {
      "original": "the incorrect phrase as written",
      "corrected": "the correct Chinese phrase",
      "corrected_pinyin": "pinyin with tones",
      "explanation": "one sentence explaining why, in English",
      "grammar_concept": "concept key e.g. measure_words_professions or null"
    }
  ],
  "scores": {
    "grammar": <integer 0-100>,
    "vocabulary": <integer 0-100>,
    "fluency": <integer 0-100>,
    "naturalness": <integer 0-100>
  },
  "overall_feedback": "2-3 sentences of qualitative feedback in English. Be encouraging but honest. Mention one strength and one thing to work on.",
  "new_words": [
    {
      "hanzi": "Chinese characters",
      "pinyin": "toned pinyin",
      "english": "English meaning",
      "hsk_level": "1, 2, 3, or 4",
      "example_zh": "the sentence from the entry where this word appeared",
      "example_en": "English translation of that sentence"
    }
  ],
  "grammar_flags": [
    {
      "concept_key": "snake_case identifier",
      "status": "introduced | error | practiced"
    }
  ]
}`

export async function getJournalFeedback({ entryText, vocabList = [], grammarHistory = [] }) {
  const user = `Student's journal entry:
---
${entryText}
---

Student's known vocabulary (do not flag these as new words):
${JSON.stringify(vocabList)}

Grammar concepts the student has been working on:
${JSON.stringify(grammarHistory)}`

  const message = await getAnthropic().messages.create({
    model: MODELS.SONNET,
    max_tokens: 2048,
    // Cache the system prompt — identical on every journal call (CLAUDE.md caching).
    system: [{ type: 'text', text: JOURNAL_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: user }],
  })

  return parseJson(textOf(message))
}

// ---------------------------------------------------------------------------
// 2. Story annotation (docs/PROMPTS.md §2) — Haiku, mechanical tokenisation.
// ---------------------------------------------------------------------------
const ANNOTATE_SYSTEM = `You are a Chinese language annotation tool. Tokenise the provided Mandarin Chinese
text into individual words and punctuation marks. For each token return its pinyin,
English meaning, HSK level, and whether it is punctuation.

The "known" field should be set to true for words appearing in the provided vocabulary
list, false otherwise.

Return valid JSON only. No prose, no markdown code fences.

JSON schema:
{
  "words": [
    {
      "text": "the word or punctuation character",
      "pinyin": "toned pinyin, empty string for punctuation",
      "english": "English meaning, empty string for punctuation",
      "is_punctuation": true | false,
      "hsk_level": "1, 2, 3, 4, or null",
      "known": true | false
    }
  ]
}`

// Annotation is cached permanently (CLAUDE.md rule #6). We annotate against an
// empty vocab list so the cached result is user-independent; the per-user
// `known` flag is computed at serve time from the current glossary.
export async function annotateStory({ storyText }) {
  const user = `Text to annotate:
---
${storyText}
---

Student's known vocabulary (set known: true for these words):
[]`

  const message = await getAnthropic().messages.create({
    model: MODELS.HAIKU,
    max_tokens: 8192,
    system: [{ type: 'text', text: ANNOTATE_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: user }],
  })
  return parseJson(textOf(message))
}

// ---------------------------------------------------------------------------
// 3. Story generation (docs/PROMPTS.md §3) — Sonnet, returns text + annotation.
// ---------------------------------------------------------------------------
const GENERATE_SYSTEM = `You are a Mandarin Chinese story writer creating graded reading material for a
language learner. Write a short story at the specified HSK level that:

1. Uses vocabulary the student already knows as the foundation (80-90% familiar words)
2. Introduces exactly the requested number of new vocabulary words naturally
3. Covers the requested topic
4. Uses simple, clear sentence structures appropriate for the HSK level
5. Is engaging and relatable — avoid dry or textbook-like content
6. Feels like something that could happen in everyday life

After the story, return the complete word-level annotation.

Return valid JSON only. No prose, no markdown code fences.

JSON schema:
{
  "title_zh": "story title in Chinese",
  "title_en": "story title in English",
  "content": "the full story text in Chinese",
  "words": [
    {
      "text": "word or punctuation",
      "pinyin": "toned pinyin",
      "english": "English meaning",
      "is_punctuation": true | false,
      "hsk_level": "1-4 or null",
      "known": true | false,
      "is_new_target_word": true | false
    }
  ]
}`

export async function generateStory({ topic, hskLevel, length = 'short', newWordCount = 7, vocabList = [] }) {
  const user = `Topic: ${topic}
HSK level: ${hskLevel}
Target length: ${length} (short = ~150 words, medium = ~300 words)
New words to introduce: ${newWordCount}

Student's known vocabulary (use these as the familiar foundation):
${JSON.stringify(vocabList)}`

  const message = await getAnthropic().messages.create({
    model: MODELS.SONNET,
    max_tokens: 8192,
    system: [{ type: 'text', text: GENERATE_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: user }],
  })
  return parseJson(textOf(message))
}

// ---------------------------------------------------------------------------
// 5. Level assessment (docs/PROMPTS.md §5) — Sonnet, structured JSON.
// ---------------------------------------------------------------------------
const ASSESS_SYSTEM = `You are assessing a Mandarin Chinese learner's current language level on the HSK
scale (1–4, expressed as a decimal e.g. 2.4).

Evaluate five dimensions: vocabulary, grammar, writing, conversation, and reading.
Base your assessment on the evidence provided — do not inflate or be unduly harsh.
A score of 2.0 means solidly at HSK 2. A score of 2.7 means approaching HSK 3 but
not yet there.

For insights: be specific and actionable. Name actual patterns you observed
(e.g. "你 correctly drop measure words with professions" or "把 structures are
consistently avoided"). Reference specific personas or activity types where relevant.

Return valid JSON only. No prose, no markdown code fences.

JSON schema:
{
  "overall_level": <decimal 1.0-4.0>,
  "dimensions": {
    "vocabulary": <decimal 1.0-4.0>,
    "grammar": <decimal 1.0-4.0>,
    "writing": <decimal 1.0-4.0>,
    "conversation": <decimal 1.0-4.0>,
    "reading": <decimal 1.0-4.0>
  },
  "insights": {
    "strongest": "one sentence identifying the strongest area with a specific example",
    "focus": "one sentence identifying what would most improve the overall level, with a specific suggestion (can mention a persona by name if chat would help)",
    "recent_progress": "one sentence describing change since last assessment, with a projected timeline to next whole level if pace continues"
  }
}`

export async function assessLevel(d) {
  const user = `Assessment data for the past 30 days:

Journal entries: ${d.entryCount} entries
Average grammar score: ${d.avgGrammar}
Average vocabulary score: ${d.avgVocab}
Recurring correction patterns: ${JSON.stringify(d.correctionPatterns ?? [])}

Grammar concepts:
${JSON.stringify(d.grammarConcepts ?? [])}

Vocabulary statistics:
- Total words in glossary: ${d.totalVocab}
- Words at 1-day interval: ${d.count1d}
- Words at 4-day interval: ${d.count4d}
- Words at 21-day interval: ${d.count21d}
- Words at 60-day interval: ${d.count60d}

Flashcard accuracy (last 30 days): ${d.accuracyPct}%

Chat sessions: ${d.chatSessionCount} sessions, ${d.chatMessageCount} total messages

Stories completed: ${d.storiesCompleted} (HSK levels: ${JSON.stringify(d.storyLevels ?? [])})

Previous assessment: ${d.previousLevel ?? 'none'} on ${d.previousDate ?? 'n/a'}`

  const message = await getAnthropic().messages.create({
    model: MODELS.SONNET,
    max_tokens: 1024,
    // Full prompt cached — assessment data changes slowly (CLAUDE.md caching).
    system: [{ type: 'text', text: ASSESS_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: user }],
  })
  return parseJson(textOf(message))
}

// ---------------------------------------------------------------------------
// 4. Chat — streamed via WebSocket (CLAUDE.md rule #4). Returns the SDK stream;
// the WS handler routes token deltas to the client. The persona system prompt
// is cached (identical every turn for a persona). An optional conversation
// summary is passed as a second, uncached system block (rule #8).
// ---------------------------------------------------------------------------
export function streamChatResponse({ systemPrompt, summary, messages }) {
  const system = [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }]
  if (summary) system.push({ type: 'text', text: `Conversation summary so far: ${summary}` })
  return getAnthropic().messages.stream({
    model: MODELS.SONNET,
    max_tokens: 1024,
    system,
    messages,
  })
}

const SUMMARISE_SYSTEM = `Summarise the following conversation between a Mandarin Chinese language student
and their AI language partner. The summary will be used as context for the ongoing
conversation. Capture: topics discussed, language errors corrected, vocabulary
introduced, and the general conversational tone. Be concise — maximum 150 words.

Return plain text only. No JSON, no headers.`

export async function summariseChatHistory({ messages }) {
  const message = await getAnthropic().messages.create({
    model: MODELS.SONNET,
    max_tokens: 400,
    system: SUMMARISE_SYSTEM,
    messages: [{ role: 'user', content: `Conversation to summarise:\n${JSON.stringify(messages)}` }],
  })
  return textOf(message).trim()
}
