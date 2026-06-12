// Pinyin matching is always tone-forgiving — tones are NEVER required
// (CLAUDE.md rule #1). Strip diacritics via NFD normalisation before comparing.

function stripTones(str) {
  return str
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '')
}

// Vocabulary answers are short. Cap the compared lengths so a maliciously long
// user-supplied string can't drive the O(m·n) loops into a DoS (the inputs are
// user-controlled — e.g. a flashcard answer).
const MAX_LEN = 64

function levenshtein(input, target) {
  const a = String(input).slice(0, MAX_LEN)
  const b = String(target).slice(0, MAX_LEN)
  const m = a.length
  const n = b.length
  if (m === 0) return n
  if (n === 0) return m

  const prev = new Array(n + 1)
  const curr = new Array(n + 1)
  for (let j = 0; j <= n; j++) prev[j] = j

  for (let i = 1; i <= m; i++) {
    curr[0] = i
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j]
  }
  return prev[n]
}

function matchPinyin(userInput, correctPinyin) {
  const stripped = stripTones(userInput)
  const correct = stripTones(correctPinyin)
  if (stripped === correct) return { match: true, note: null }
  const dist = levenshtein(stripped, correct)
  const threshold = Math.max(1, Math.floor(correct.length * 0.25))
  if (dist <= threshold) return { match: true, note: `Correct pinyin is ${correctPinyin}` }
  return { match: false, note: null }
}

export { stripTones, levenshtein, matchPinyin }
