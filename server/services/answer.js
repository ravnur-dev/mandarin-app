import { matchPinyin, levenshtein } from './pinyin.js'

// Flashcard answer matching (PRD §4.3). Centralised so client and server never
// diverge — the client submits the raw answer and the server decides.

function normaliseEnglish(s) {
  return s.trim().toLowerCase().replace(/^to\s+/, '') // strip leading "to " for verbs
}

// Chinese → English: accept any semicolon-separated meaning, with minor typo
// (Levenshtein ≤ 1) and partial-containment forgiveness.
function matchEnglish(userInput, english) {
  const u = normaliseEnglish(userInput)
  if (!u) return { match: false, note: null }
  const meanings = (english || '').split(';').map(normaliseEnglish).filter(Boolean)
  for (const m of meanings) {
    if (u === m) return { match: true, note: null }
    if (levenshtein(u, m) <= 1) return { match: true, note: null }
    // partial match: one contained in the other (guard against trivial 1-char hits)
    if (u.length >= 2 && (m.includes(u) || u.includes(m))) return { match: true, note: null }
  }
  return { match: false, note: null }
}

// English → Chinese: exact characters, or pinyin (toned/toneless/typo-forgiving).
// Tones are NEVER required (CLAUDE.md rule #1) — delegated to matchPinyin.
function matchChinese(userInput, card) {
  const u = userInput.trim()
  if (!u) return { match: false, note: null }
  if (u === card.hanzi) return { match: true, note: null }
  return matchPinyin(u, card.pinyin)
}

export function matchAnswer({ mode, userInput, card }) {
  if (mode === 'zh_to_en') return matchEnglish(userInput, card.english)
  return matchChinese(userInput, card) // 'en_to_zh'
}
