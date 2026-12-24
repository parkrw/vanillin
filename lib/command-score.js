/**
 * command-score — fuzzy matching scorer for command palettes.
 *
 * Ported from cmdk's `command-score` (MIT licence, Paco Coursey).
 * Original: https://github.com/pacocoursey/cmdk
 *
 * Scores are arranged so that a continuous match of characters produces a
 * total score of 1. The recursion is written as a table filled from the end of
 * the search; an input-length cap bounds the work a pathological paste costs.
 */

// --- scoring constants (verbatim from cmdk) ---

// Best case: this character is a match and continues a run.
var SCORE_CONTINUE_MATCH = 1
// A new match at a space-delimited word start.
var SCORE_SPACE_WORD_JUMP = 0.9
// A new match at a non-space word boundary (slash, bracket, etc.).
var SCORE_NON_SPACE_WORD_JUMP = 0.8
// Any other match (character jump).
var SCORE_CHARACTER_JUMP = 0.17
// Transposition penalty (user swapped two letters).
var SCORE_TRANSPOSITION = 0.1

// Decay for each skipped character between matches.
var PENALTY_SKIPPED = 0.999
// Slight penalty for case mismatch.
var PENALTY_CASE_MISMATCH = 0.9999
// Penalty for distance from the start of the word.
// NOTE: defined but unused in cmdk's original — kept for port fidelity.
var PENALTY_DISTANCE_FROM_START = 0.9
// Penalty when the match does not consume the entire string.
var PENALTY_NOT_COMPLETE = 0.99

// --- boundary detection ---

var IS_GAP_REGEXP = /[\\\/_+.#"@\[\(\{&]/
var IS_SPACE_REGEXP = /[\s-]/
var COUNT_SPACE_REGEXP = /[\s-]/g

/** Cap: inputs longer than this are truncated before scoring. */
var MAX_LENGTH = 256

var SKIPPED = Array.from({ length: 2 * MAX_LENGTH + 1 }, (_, count) =>
  Math.pow(PENALTY_SKIPPED, count)
)

// --- table scorer ---

function countBefore(string, length, regexp) {
  var counts = [0]
  for (var i = 0; i < length; i++) {
    counts.push(counts[i] + (regexp.test(string.charAt(i)) ? 1 : 0))
  }
  return counts
}

function scoreTable(string, abbreviation, lowerString, lowerAbbreviation) {
  for (var i = 0; i < abbreviation.length; i++) {
    if (!lowerString.includes(lowerAbbreviation.charAt(i))) return 0
  }

  var length = lowerString.length
  var gapCounts = countBefore(string, length, IS_GAP_REGEXP)
  var spaceCounts = countBefore(string, length, IS_SPACE_REGEXP)

  var next = new Array(length + 1).fill(PENALTY_NOT_COMPLETE)
  next[string.length] = SCORE_CONTINUE_MATCH
  var afterNext = next

  for (var position = abbreviation.length - 1; position >= 0; position--) {
    var char = lowerAbbreviation.charAt(position)
    var nextChar = lowerAbbreviation.charAt(position + 1)
    var scores = new Array(length + 1).fill(0)
    var index = lowerString.indexOf(char)

    while (index >= 0) {
      var completion = next[index + 1]
      var lowerPrevious = lowerString.charAt(index - 1)
      var transposed =
        lowerPrevious === nextChar ||
        (nextChar === char && lowerPrevious !== char)
          ? afterNext[index + 1] * SCORE_TRANSPOSITION
          : 0

      var previous = string.charAt(index - 1)
      var jump = SCORE_CHARACTER_JUMP
      var breakCounts = null
      if (IS_GAP_REGEXP.test(previous)) {
        jump = SCORE_NON_SPACE_WORD_JUMP
        breakCounts = gapCounts
      } else if (IS_SPACE_REGEXP.test(previous)) {
        jump = SCORE_SPACE_WORD_JUMP
        breakCounts = spaceCounts
      }
      var caseFactor =
        string.charAt(index) === abbreviation.charAt(position)
          ? 1
          : PENALTY_CASE_MISMATCH

      var lastStart = position > 0 ? index : 0
      for (var start = 0; start <= lastStart; start++) {
        var score = completion
        if (start < index) {
          score *= jump
          if (start > 0) {
            score *=
              SKIPPED[
                breakCounts
                  ? breakCounts[index - 1] - breakCounts[start]
                  : index - start
              ]
          }
        }
        score = Math.max(score * caseFactor, transposed)
        if (score > scores[start]) scores[start] = score
      }

      index = lowerString.indexOf(char, index + 1)
    }

    afterNext = next
    next = scores
  }

  return next[0]
}

function formatInput(string) {
  return string.toLowerCase().replace(COUNT_SPACE_REGEXP, " ")
}

/**
 * Score `string` against a search `abbreviation`.
 *
 * @param {string} string    — the candidate (item value + keywords).
 * @param {string} abbreviation — the user's typed search.
 * @param {string[]} [aliases] — extra searchable text (keywords).
 * @returns {number} 0 (no match) to 1 (perfect match).
 */
export function commandScore(string, abbreviation, aliases) {
  if (!string || !abbreviation) return 0

  if (aliases && aliases.length > 0) {
    string = string + " " + aliases.join(" ")
  }

  string = string.slice(0, MAX_LENGTH)
  abbreviation = abbreviation.slice(0, MAX_LENGTH)

  return scoreTable(
    string,
    abbreviation,
    formatInput(string),
    formatInput(abbreviation)
  )
}
