# SCHEMA.md — Database Reference

All migrations live in `/supabase/migrations/`. Run `supabase db push` to apply.

---

## Migration 001 — Initial schema

```sql
-- UUID primary keys use gen_random_uuid() (built into Postgres 13+ — no
-- extension needed; uuid-ossp's gen_random_uuid() isn't on the migration
-- search_path on Supabase).

-- Users
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  hsk_target_level integer DEFAULT 4,
  current_hsk_level decimal(3,1) DEFAULT 1.0,
  level_last_assessed_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- Journal entries
CREATE TABLE journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  content_original text NOT NULL,
  content_corrected text,
  corrections jsonb,
  scores jsonb,
  overall_feedback text,
  written_at timestamptz DEFAULT now()
);
CREATE INDEX idx_journal_user_date ON journal_entries(user_id, written_at DESC);

-- Vocabulary
CREATE TABLE vocab_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  hanzi text NOT NULL,
  pinyin text NOT NULL,
  english text NOT NULL,
  hsk_level text,
  source_type text CHECK (source_type IN ('journal','story','chat')),
  source_id uuid,
  example_zh text,
  example_en text,
  srs_interval_days integer DEFAULT 1,
  srs_correct_streak integer DEFAULT 0,
  srs_last_reviewed_at timestamptz,
  next_review_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, hanzi)
);
CREATE INDEX idx_vocab_user_review ON vocab_items(user_id, next_review_at);

-- Flashcard reviews
CREATE TABLE flashcard_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vocab_id uuid REFERENCES vocab_items(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  mode text CHECK (mode IN ('zh_to_en','en_to_zh')),
  correct boolean NOT NULL,
  peeked boolean DEFAULT false,
  response_ms integer,
  reviewed_at timestamptz DEFAULT now()
);
CREATE INDEX idx_reviews_user ON flashcard_reviews(user_id, reviewed_at DESC);

-- Grammar concepts
CREATE TABLE grammar_concepts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  concept_key text NOT NULL,
  concept_name text NOT NULL,
  status text CHECK (status IN ('introduced','practicing','mastered')) DEFAULT 'introduced',
  correct_uses integer DEFAULT 0,
  incorrect_uses integer DEFAULT 0,
  last_seen_at timestamptz,
  UNIQUE(user_id, concept_key)
);

-- Chat sessions
CREATE TABLE chat_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  persona_id text NOT NULL,
  started_at timestamptz DEFAULT now(),
  last_message_at timestamptz,
  message_count integer DEFAULT 0,
  summary text
);
CREATE INDEX idx_chat_sessions_user_persona ON chat_sessions(user_id, persona_id, started_at DESC);

-- Chat messages
CREATE TABLE chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role text CHECK (role IN ('user','assistant')) NOT NULL,
  content text NOT NULL,
  corrections jsonb,
  sent_at timestamptz DEFAULT now()
);
CREATE INDEX idx_chat_messages_session ON chat_messages(session_id, sent_at ASC);

-- Stories
CREATE TABLE stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_zh text NOT NULL,
  title_en text,
  hsk_level text NOT NULL,
  category text,
  word_count integer,
  ai_generated boolean DEFAULT false,
  content text NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- Story annotations (cached, permanent)
CREATE TABLE story_annotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id uuid REFERENCES stories(id) ON DELETE CASCADE UNIQUE,
  annotation jsonb NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- Story reads
CREATE TABLE story_reads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  story_id uuid REFERENCES stories(id) ON DELETE CASCADE,
  completed boolean DEFAULT false,
  words_saved integer DEFAULT 0,
  read_at timestamptz DEFAULT now(),
  UNIQUE(user_id, story_id)
);

-- HSK level assessments (history)
CREATE TABLE hsk_level_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  overall_level decimal(3,1) NOT NULL,
  dimensions jsonb NOT NULL,
  insights jsonb NOT NULL,
  assessed_at timestamptz DEFAULT now()
);
CREATE INDEX idx_assessments_user ON hsk_level_assessments(user_id, assessed_at DESC);
```

---

## Row Level Security

Supabase RLS policies — all tables restricted to the authenticated user's own data.

```sql
-- Enable RLS on all tables
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE vocab_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE flashcard_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE grammar_concepts ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE story_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE hsk_level_assessments ENABLE ROW LEVEL SECURITY;

-- Policies (same pattern for each user-owned table)
CREATE POLICY "Users own their journal entries"
  ON journal_entries FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users own their vocab"
  ON vocab_items FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users own their reviews"
  ON flashcard_reviews FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users own their grammar concepts"
  ON grammar_concepts FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users own their chat sessions"
  ON chat_sessions FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users access messages via session"
  ON chat_messages FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM chat_sessions
      WHERE chat_sessions.id = chat_messages.session_id
      AND chat_sessions.user_id = auth.uid()
    )
  );

CREATE POLICY "Stories are readable by all authenticated users"
  ON stories FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Story annotations are readable by all authenticated users"
  ON story_annotations FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Users own their story reads"
  ON story_reads FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY "Users own their assessments"
  ON hsk_level_assessments FOR ALL
  USING (auth.uid() = user_id);
```

---

## Key queries

### Get today's due flashcards
```sql
SELECT v.*, 
  COUNT(fr.id) FILTER (WHERE fr.correct = false) as recent_wrong_count
FROM vocab_items v
LEFT JOIN flashcard_reviews fr ON fr.vocab_id = v.id 
  AND fr.reviewed_at > now() - interval '7 days'
WHERE v.user_id = $1
  AND v.next_review_at <= now()
GROUP BY v.id
ORDER BY v.next_review_at ASC
LIMIT 50;
```

### Get story familiarity for a user
```sql
SELECT 
  s.id,
  s.title_zh,
  s.hsk_level,
  s.word_count,
  COUNT(DISTINCT sa_words.word) FILTER (
    WHERE sa_words.word IN (
      SELECT hanzi FROM vocab_items WHERE user_id = $1
    )
  )::float / NULLIF(COUNT(DISTINCT sa_words.word), 0) * 100 as familiarity_pct
FROM stories s
JOIN story_annotations sa ON sa.story_id = s.id
CROSS JOIN LATERAL jsonb_array_elements(sa.annotation->'words') AS w
CROSS JOIN LATERAL (
  SELECT w->>'text' as word WHERE (w->>'is_punctuation')::boolean = false
) sa_words
GROUP BY s.id;
```

### Get grammar concept history for journal prompt
```sql
SELECT concept_key, concept_name, status, correct_uses, incorrect_uses
FROM grammar_concepts
WHERE user_id = $1
ORDER BY last_seen_at DESC
LIMIT 20;
```

### Get assessment input data
```sql
-- Recent journal scores
SELECT 
  AVG((scores->>'grammar')::float) as avg_grammar,
  AVG((scores->>'vocabulary')::float) as avg_vocab,
  COUNT(*) as entry_count
FROM journal_entries
WHERE user_id = $1
  AND written_at > now() - interval '30 days';

-- Vocab distribution by SRS interval
SELECT 
  srs_interval_days,
  COUNT(*) as word_count
FROM vocab_items
WHERE user_id = $1
GROUP BY srs_interval_days
ORDER BY srs_interval_days;
```
