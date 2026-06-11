// Spaced-repetition scheduling. Fully automatic — correct/wrong/peeked is the
// only input. No "easy/hard/good" self-rating anywhere (CLAUDE.md rule #5).

const INTERVALS = [1, 2, 4, 8, 21, 60] // days
const DAY_MS = 24 * 60 * 60 * 1000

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

// Given a card's current SRS state and a review outcome, compute the next state.
// A peek counts as wrong (PRD §4.3). Correct → interval advances along the
// ladder and the streak grows; wrong/peek → interval resets to 1 day and the
// streak resets. The in-session retry (re-queue 3–5 cards later) is handled by
// the client; this only governs the persisted next_review_at.
function updateInterval({ currentInterval = 1, correctStreak = 0, correct, peeked }) {
  const success = Boolean(correct) && !peeked
  const nextInterval = getNextInterval(currentInterval, success)
  const nextStreak = success ? correctStreak + 1 : 0
  const nextReviewAt = new Date(Date.now() + nextInterval * DAY_MS).toISOString()
  return {
    srs_interval_days: nextInterval,
    srs_correct_streak: nextStreak,
    next_review_at: nextReviewAt,
    long_term: isLongTermMemory(nextInterval, nextStreak),
  }
}

export { INTERVALS, getNextInterval, isLongTermMemory, updateInterval }
