import { formatDateLocale, parseDate } from "../lib/parse-date.js"

/**
 * Table-driven tests for lib/parse-date.js.
 * Run with plain `node tests/parse-date.unit.mjs` — no browser needed.
 * The `.unit.mjs` suffix keeps it out of tests/run.mjs, which imports every
 * `*.test.mjs` and calls its default export.
 */

// Fixed reference: Wednesday 2026-03-04 (March 4, a Wednesday)
const REF = new Date(2026, 2, 4)

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed++
  } catch (e) {
    failed++
    console.error(`FAIL: ${name}\n  ${e.message}`)
  }
}

function eq(actual, expected, label = "") {
  if (actual !== expected) {
    throw new Error(`${label ? label + ": " : ""}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

function dateEq(result, y, m, d, label) {
  if (!result) throw new Error(`${label}: expected a result, got null`)
  const dt = result.date
  eq(dt.getFullYear(), y, `${label} year`)
  eq(dt.getMonth(), m, `${label} month`)
  eq(dt.getDate(), d, `${label} day`)
}

/* ------------------------------------------------------------------ */
/*  Keywords                                                          */
/* ------------------------------------------------------------------ */

test("a relative date past the calendar's end is not a date", () => {
  for (const text of ["in 99999999999 days", "99999999999 weeks ago", "in 9999999999 months"])
    eq(parseDate(text, { referenceDate: REF }), null, text)
})

test("today", () => {
  dateEq(parseDate("today", { referenceDate: REF }), 2026, 2, 4, "today")
})

test("tomorrow", () => {
  dateEq(parseDate("tomorrow", { referenceDate: REF }), 2026, 2, 5, "tomorrow")
})

test("yesterday", () => {
  dateEq(parseDate("yesterday", { referenceDate: REF }), 2026, 2, 3, "yesterday")
})

test("TODAY (case-insensitive)", () => {
  dateEq(parseDate("TODAY", { referenceDate: REF }), 2026, 2, 4, "TODAY")
})

/* ------------------------------------------------------------------ */
/*  Relative expressions                                              */
/* ------------------------------------------------------------------ */

test("in 3 days", () => {
  dateEq(parseDate("in 3 days", { referenceDate: REF }), 2026, 2, 7, "in 3 days")
})

test("in 1 day", () => {
  dateEq(parseDate("in 1 day", { referenceDate: REF }), 2026, 2, 5, "in 1 day")
})

test("in 2 weeks", () => {
  dateEq(parseDate("in 2 weeks", { referenceDate: REF }), 2026, 2, 18, "in 2 weeks")
})

test("in 1 month", () => {
  dateEq(parseDate("in 1 month", { referenceDate: REF }), 2026, 3, 4, "in 1 month")
})

test("5 days ago", () => {
  dateEq(parseDate("5 days ago", { referenceDate: REF }), 2026, 1, 27, "5 days ago")
})

test("2 weeks ago", () => {
  dateEq(parseDate("2 weeks ago", { referenceDate: REF }), 2026, 1, 18, "2 weeks ago")
})

test("3 months ago", () => {
  dateEq(parseDate("3 months ago", { referenceDate: REF }), 2025, 11, 4, "3 months ago")
})

test("in 1 month from Jan 31 clamps to Feb 28", () => {
  dateEq(parseDate("in 1 month", { referenceDate: new Date(2026, 0, 31) }), 2026, 1, 28, "jan 31 + 1")
})

test("in 1 month from Jan 31 of a leap year clamps to Feb 29", () => {
  dateEq(parseDate("in 1 month", { referenceDate: new Date(2028, 0, 31) }), 2028, 1, 29, "leap jan 31 + 1")
})

test("1 month ago from Mar 31 clamps to Feb 28", () => {
  dateEq(parseDate("1 month ago", { referenceDate: new Date(2026, 2, 31) }), 2026, 1, 28, "mar 31 - 1")
})

test("in 1 month from Mar 31 clamps to Apr 30", () => {
  dateEq(parseDate("in 1 month", { referenceDate: new Date(2026, 2, 31) }), 2026, 3, 30, "mar 31 + 1")
})

test("in 2 months from Dec 31 crosses the year and clamps to Feb 28", () => {
  dateEq(parseDate("in 2 months", { referenceDate: new Date(2026, 11, 31) }), 2027, 1, 28, "dec 31 + 2")
})

test("in 12 months from Feb 29 clamps to Feb 28", () => {
  dateEq(parseDate("in 12 months", { referenceDate: new Date(2028, 1, 29) }), 2029, 1, 28, "feb 29 + 12")
})

test("in 2 months from Jan 30 keeps the day when the target month has it", () => {
  dateEq(parseDate("in 2 months", { referenceDate: new Date(2026, 0, 30) }), 2026, 2, 30, "jan 30 + 2")
})

/* ------------------------------------------------------------------ */
/*  Weekday names                                                     */
/* ------------------------------------------------------------------ */

test("friday (bare = next occurrence)", () => {
  // ref is Wed Mar 4 -> next Friday is Mar 6
  dateEq(parseDate("friday", { referenceDate: REF }), 2026, 2, 6, "friday")
})

test("next friday", () => {
  dateEq(parseDate("next friday", { referenceDate: REF }), 2026, 2, 6, "next friday")
})

test("last monday", () => {
  // ref is Wed Mar 4 -> last Monday is Mar 2
  dateEq(parseDate("last monday", { referenceDate: REF }), 2026, 2, 2, "last monday")
})

test("last wednesday (same weekday = 7 days back)", () => {
  dateEq(parseDate("last wednesday", { referenceDate: REF }), 2026, 1, 25, "last wed")
})

test("next wednesday (same weekday = 7 days forward)", () => {
  dateEq(parseDate("next wednesday", { referenceDate: REF }), 2026, 2, 11, "next wed")
})

test("next fri (short name)", () => {
  dateEq(parseDate("next fri", { referenceDate: REF }), 2026, 2, 6, "next fri short")
})

/* ------------------------------------------------------------------ */
/*  Month-name forms                                                  */
/* ------------------------------------------------------------------ */

test("4 mar", () => {
  dateEq(parseDate("4 mar", { referenceDate: REF }), 2026, 2, 4, "4 mar")
})

test("mar 4", () => {
  dateEq(parseDate("mar 4", { referenceDate: REF }), 2026, 2, 4, "mar 4")
})

test("march 4 2025", () => {
  dateEq(parseDate("march 4 2025", { referenceDate: REF }), 2025, 2, 4, "march 4 2025")
})

test("march 4, 2025 (comma)", () => {
  dateEq(parseDate("march 4, 2025", { referenceDate: REF }), 2025, 2, 4, "comma form")
})

test("4 march 25 (two-digit year)", () => {
  dateEq(parseDate("4 march 25", { referenceDate: REF }), 2025, 2, 4, "4 march 25")
})

test("invalid month-name day (feb 30) returns null", () => {
  eq(parseDate("feb 30", { referenceDate: REF }), null, "feb 30")
})

/* ------------------------------------------------------------------ */
/*  Numeric dates — locale-dependent field order                      */
/* ------------------------------------------------------------------ */

test("3/4/25 in en-US = March 4", () => {
  dateEq(parseDate("3/4/25", { locale: "en-US", referenceDate: REF }), 2025, 2, 4, "en-US 3/4/25")
})

test("3/4/25 in en-GB = 3 April (day/month/year)", () => {
  dateEq(parseDate("3/4/25", { locale: "en-GB", referenceDate: REF }), 2025, 3, 3, "en-GB 3/4/25")
})

test("03/04/2025 in en-US = March 4", () => {
  dateEq(parseDate("03/04/2025", { locale: "en-US", referenceDate: REF }), 2025, 2, 4, "en-US padded")
})

test("4.3.2025 in de-DE = 4 March (day.month.year)", () => {
  dateEq(parseDate("4.3.2025", { locale: "de-DE", referenceDate: REF }), 2025, 2, 4, "de-DE dot")
})

test("2025-03-04 = March 4 in every locale", () => {
  for (const locale of ["en-US", "en-GB", "de-DE", "sv-SE", "ja-JP", "th-TH"]) {
    dateEq(parseDate("2025-03-04", { locale, referenceDate: REF }), 2025, 2, 4, `ISO ${locale}`)
  }
})

test("2025-3-4 (unpadded ISO) in en-US = March 4", () => {
  dateEq(parseDate("2025-3-4", { locale: "en-US", referenceDate: REF }), 2025, 2, 4, "unpadded ISO")
})

test("impossible ISO dates return null", () => {
  for (const s of ["2025-02-30", "2025-02-29", "2025-13-01", "2025-00-10"]) {
    eq(parseDate(s, { locale: "en-US", referenceDate: REF }), null, s)
  }
})

test("2024-02-29 (leap day) = Feb 29", () => {
  dateEq(parseDate("2024-02-29", { locale: "de-DE", referenceDate: REF }), 2024, 1, 29, "leap day")
})

test("04-03-2025 in de-DE keeps day-month-year", () => {
  dateEq(parseDate("04-03-2025", { locale: "de-DE", referenceDate: REF }), 2025, 2, 4, "de-DE dash")
})

test("12/25 in en-US = Dec 25 of ref year", () => {
  dateEq(parseDate("12/25", { locale: "en-US", referenceDate: REF }), 2026, 11, 25, "two-part en-US")
})

test("25/12 in en-GB = 25 Dec of ref year", () => {
  dateEq(parseDate("25/12", { locale: "en-GB", referenceDate: REF }), 2026, 11, 25, "two-part en-GB")
})

test("dash separator works: 3-4-25 in en-US", () => {
  dateEq(parseDate("3-4-25", { locale: "en-US", referenceDate: REF }), 2025, 2, 4, "dash sep")
})

test("invalid numeric date (13/32/25) returns null", () => {
  eq(parseDate("13/32/25", { locale: "en-US", referenceDate: REF }), null, "invalid")
})

test("invalid numeric date (0/4/25) returns null", () => {
  eq(parseDate("0/4/25", { locale: "en-US", referenceDate: REF }), null, "zero month")
})

/* ------------------------------------------------------------------ */
/*  Two-digit year window                                             */
/* ------------------------------------------------------------------ */

test("two-digit year 25 -> 2025 (within +20 window)", () => {
  dateEq(parseDate("1/1/25", { locale: "en-US", referenceDate: REF }), 2025, 0, 1, "yr 25")
})

test("two-digit year 46 -> 2046 (at +20 boundary)", () => {
  dateEq(parseDate("1/1/46", { locale: "en-US", referenceDate: REF }), 2046, 0, 1, "yr 46")
})

test("two-digit year 47 -> 1947 (past +20 window)", () => {
  dateEq(parseDate("1/1/47", { locale: "en-US", referenceDate: REF }), 1947, 0, 1, "yr 47")
})

test("two-digit year 99 -> 1999", () => {
  dateEq(parseDate("1/1/99", { locale: "en-US", referenceDate: REF }), 1999, 0, 1, "yr 99")
})

test("two-digit year 00 -> 2000", () => {
  dateEq(parseDate("1/1/00", { locale: "en-US", referenceDate: REF }), 2000, 0, 1, "yr 00")
})

/* ------------------------------------------------------------------ */
/*  Edge cases and rejections                                         */
/* ------------------------------------------------------------------ */

test("empty string returns null", () => {
  eq(parseDate("", { referenceDate: REF }), null, "empty")
})

test("whitespace-only returns null", () => {
  eq(parseDate("   ", { referenceDate: REF }), null, "whitespace")
})

test("non-string returns null", () => {
  eq(parseDate(null, { referenceDate: REF }), null, "null input")
  eq(parseDate(undefined, { referenceDate: REF }), null, "undefined input")
  eq(parseDate(42, { referenceDate: REF }), null, "number input")
})

test("nonsense returns null", () => {
  eq(parseDate("not a date", { referenceDate: REF }), null, "nonsense")
})

test("time-of-day is out of scope", () => {
  eq(parseDate("3pm", { referenceDate: REF }), null, "time only")
  eq(parseDate("march 4 2025 3pm", { referenceDate: REF }), null, "date with time")
})

test("a date read by any form comes back as { date } alone", () => {
  for (const text of ["today", "in 2 days", "friday", "Mar 4, 2025", "4 mar", "3/4/2025", "2025-03-04"]) {
    eq(Object.keys(parseDate(text, { referenceDate: REF })).join(), "date", text)
  }
})

/* ------------------------------------------------------------------ */
/*  Locale: month names from Intl                                     */
/* ------------------------------------------------------------------ */

test("de-DE month name: 4 März (German)", () => {
  // In de-DE, "märz" is March
  dateEq(parseDate("4 märz", { locale: "de-DE", referenceDate: REF }), 2026, 2, 4, "de-DE month")
})

test("de-DE short month name: 4 mär", () => {
  dateEq(parseDate("4 mär", { locale: "de-DE", referenceDate: REF }), 2026, 2, 4, "de-DE short month")
})

/* ------------------------------------------------------------------ */
/*  Locale: reading back formatDateLocale                             */
/* ------------------------------------------------------------------ */

const ROUND_TRIP_LOCALES = [
  "pt-BR", "zh-CN", "ru-RU", "uk-UA", "vi-VN", "ar-EG", "he-IL", "th-TH",
  "en-US", "de-DE", "fr-FR", "es-ES", "ja-JP", "ko-KR", "sv-SE", "hi-IN",
  "bn-BD", "my-MM",
]
const ROUND_TRIP_DATES = [new Date(2025, 2, 4), new Date(2025, 11, 31), new Date(2024, 1, 29)]

for (const locale of ROUND_TRIP_LOCALES) {
  test(`${locale} reads back every date formatDateLocale writes`, () => {
    for (const d of ROUND_TRIP_DATES) {
      const text = formatDateLocale(d, locale)
      dateEq(parseDate(text, { locale, referenceDate: REF }), d.getFullYear(), d.getMonth(), d.getDate(), `${locale} ${text}`)
    }
  })
}

test("th-TH reads the Buddhist-era year back as the Gregorian year", () => {
  eq(formatDateLocale(new Date(2025, 2, 4), "th-TH").endsWith("2568"), true, "precondition: th-TH writes 2568")
  dateEq(parseDate("4 มี.ค. 2568", { locale: "th-TH", referenceDate: REF }), 2025, 2, 4, "th-TH")
})

test("th-TH reads a Buddhist-era year in its month-name and numeric forms, so Feb 29 of a common year returns null", () => {
  for (const s of ["29 ก.พ. 2567", "ก.พ. 29 2567", "29/2/2567"]) {
    dateEq(parseDate(s, { locale: "th-TH", referenceDate: REF }), 2024, 1, 29, `th-TH leap ${s}`)
  }
  for (const s of ["29 ก.พ. 2568", "ก.พ. 29 2568", "29/2/2568"]) {
    eq(parseDate(s, { locale: "th-TH", referenceDate: REF }), null, `th-TH ${s}`)
  }
  dateEq(parseDate("มี.ค. 4 2568", { locale: "th-TH", referenceDate: REF }), 2025, 2, 4, "th-TH month first")
  dateEq(parseDate("4/3/2568", { locale: "th-TH", referenceDate: REF }), 2025, 2, 4, "th-TH numeric")
  dateEq(parseDate("4/3/2025", { locale: "th-TH", referenceDate: REF }), 1482, 2, 4, "th-TH Gregorian-typed year")
})

test("a two-digit year in a fixed-offset calendar resolves in that calendar's era", () => {
  dateEq(parseDate("4/3/68", { locale: "th-TH", referenceDate: REF }), 2025, 2, 4, "th-TH 68 is 2568")
  dateEq(parseDate("4 มี.ค. 68", { locale: "th-TH", referenceDate: REF }), 2025, 2, 4, "th-TH month name 68")
  dateEq(parseDate("4/3/90", { locale: "th-TH", referenceDate: REF }), 1947, 2, 4, "th-TH 90 is past the +20 window, so 2490")
  dateEq(parseDate("4/3/89", { locale: "th-TH", referenceDate: REF }), 2046, 2, 4, "th-TH 89 is the +20 cutoff")
  dateEq(parseDate("4/3/68", { locale: "th-TH", referenceDate: new Date(1999, 0, 1) }), 1925, 2, 4, "th-TH window follows the reference year")
  dateEq(parseDate("4 ก.ย. 90", { locale: "th-TH", referenceDate: REF }), 1947, 8, 4, "th-TH medium format 90")
  dateEq(parseDate("平成7年3月4日", { locale: "ja-JP-u-ca-japanese", referenceDate: REF }), 1995, 2, 4, "an era year stays literal")
  dateEq(parseDate("Mar 4, 25", { locale: "en-US", referenceDate: REF }), 2025, 2, 4, "en-US medium format 25")
  dateEq(parseDate("1/1/68", { locale: "en-US", referenceDate: REF }), 1968, 0, 1, "Gregorian window unchanged")
})

test("a two-digit year windows around a reference date before year 1000", () => {
  dateEq(parseDate("1/1/68", { locale: "en-US", referenceDate: new Date(500, 0, 1) }), 468, 0, 1, "en-US 68 near 500")
  dateEq(parseDate("1/1/68", { locale: "th-TH", referenceDate: new Date(300, 0, 1) }), 225, 0, 1, "th-TH 68 near BE 843")
})

test("zh-TW-u-ca-roc reads a year under 100 as written, since ROC writes them in full", () => {
  const text = formatDateLocale(new Date(1925, 8, 4), "zh-TW-u-ca-roc")
  eq(text, "民國14年9月4日", "precondition: ROC writes a two-digit year")
  dateEq(parseDate(text, { locale: "zh-TW-u-ca-roc", referenceDate: REF }), 1925, 8, 4, `ROC ${text}`)
  dateEq(parseDate("14/9/4", { locale: "zh-TW-u-ca-roc", referenceDate: REF }), 1925, 8, 4, "ROC numeric 14")
  dateEq(parseDate("114/9/4", { locale: "zh-TW-u-ca-roc", referenceDate: REF }), 2025, 8, 4, "ROC numeric 114")
})

test("a calendar whose year offset changes over time reads a typed year as Gregorian", () => {
  dateEq(parseDate("2025/9/4", { locale: "ja-JP-u-ca-japanese", referenceDate: REF }), 2025, 8, 4, "ja-JP japanese")
  dateEq(parseDate("4/3/2025", { locale: "he-IL-u-ca-hebrew", referenceDate: REF }), 2025, 2, 4, "he-IL hebrew")
  dateEq(parseDate("114/9/4", { locale: "zh-TW-u-ca-roc", referenceDate: REF }), 2025, 8, 4, "precondition: a fixed offset applies")
})

test("en-GB reads Sep as well as the Sept it writes", () => {
  eq(formatDateLocale(new Date(2025, 8, 4), "en-GB"), "4 Sept 2025", "precondition: en-GB writes Sept")
  dateEq(parseDate("4 Sep 2025", { locale: "en-GB", referenceDate: REF }), 2025, 8, 4, "4 Sep 2025")
  dateEq(parseDate("Sep 4", { locale: "en-GB", referenceDate: REF }), 2026, 8, 4, "Sep 4")
  dateEq(parseDate("4 Sept 2025", { locale: "en-GB", referenceDate: REF }), 2025, 8, 4, "4 Sept 2025")
})

test("a three-letter stem reads only when one month owns it", () => {
  dateEq(parseDate("4 jan 2025", { locale: "fr-FR", referenceDate: REF }), 2025, 0, 4, "fr-FR jan")
  dateEq(parseDate("4 juil 2025", { locale: "fr-FR", referenceDate: REF }), 2025, 6, 4, "fr-FR juil")
  eq(parseDate("4 jui 2025", { locale: "fr-FR", referenceDate: REF }), null, "fr-FR jui is juin or juillet")
})

test("the locale format reads loosely typed literals and ASCII digits", () => {
  dateEq(parseDate("4 de mar de 2025", { locale: "pt-BR", referenceDate: REF }), 2025, 2, 4, "pt-BR no dot")
  dateEq(parseDate("2025 年 3 月 4 日", { locale: "zh-CN", referenceDate: REF }), 2025, 2, 4, "zh-CN spaced")
  dateEq(parseDate("4/3/2025", { locale: "ar-EG", referenceDate: REF }), 2025, 2, 4, "ar-EG ASCII")
})

test("junk in the locale's format returns null", () => {
  for (const s of ["4 de xyz de 2025", "32 de mar. de 2025", "29 de fev. de 2025"]) {
    eq(parseDate(s, { locale: "pt-BR", referenceDate: REF }), null, `pt-BR ${s}`)
  }
  for (const s of ["2025年13月4日", "2025年2月30日", "2025年3月", "abc年3月4日"]) {
    eq(parseDate(s, { locale: "zh-CN", referenceDate: REF }), null, `zh-CN ${s}`)
  }
})

test("a calendar whose months are not Gregorian never reads back a wrong date", () => {
  const locales = [
    "fa-IR", "ja-JP-u-ca-japanese", "zh-CN-u-ca-chinese", "en-US-u-ca-hebrew", "fa-IR-u-nu-latn",
    "en-US-u-ca-chinese", "he-IL-u-ca-hebrew", "en-US-u-ca-islamic", "en-US-u-ca-persian",
    "es-ES-u-ca-chinese", "fi-FI-u-ca-dangi", "cs-CZ-u-ca-chinese",
  ]
  for (const locale of locales) {
    for (const d of [...ROUND_TRIP_DATES, new Date(2024, 0, 11)]) {
      const result = parseDate(formatDateLocale(d, locale), { locale, referenceDate: REF })
      if (result) eq(result.date.getTime(), d.getTime(), `${locale} ${d.toDateString()}`)
    }
  }
})

test("a month name from a calendar without Gregorian months is no date", () => {
  for (const [locale, text] of [
    ["en-US-u-ca-hebrew", "1 Shevat"],
    ["en-US-u-ca-hebrew", "Shevat 1 5784"],
    ["fa-IR-u-nu-latn", "21 دی"],
    ["en-US-u-ca-chinese", "Mo12 1, 2023"],
  ]) {
    eq(parseDate(text, { locale, referenceDate: REF }), null, `${locale} ${text}`)
  }
  for (const text of ["2025-09-04", "2025/9/4"]) {
    dateEq(parseDate(text, { locale: "fa-IR-u-ca-gregory", referenceDate: REF }), 2025, 8, 4, `Gregorian fa-IR ${text}`)
  }
  dateEq(parseDate("2025-09-04", { locale: "es-ES-u-ca-chinese", referenceDate: REF }), 2025, 8, 4, "ISO in a Chinese calendar")
})

test("a day and month typed as digits take the reference year in any era", () => {
  for (const [locale, text] of [["th-TH", "4/9"], ["zh-TW-u-ca-roc", "9/4"], ["ja-JP-u-ca-japanese", "9/4"], ["en-US-u-ca-buddhist", "9/4"]]) {
    dateEq(parseDate(text, { locale, referenceDate: REF }), 2026, 8, 4, `${locale} ${text}`)
  }
})

test("a year typed as digits in a Chinese-calendar locale is kept", () => {
  dateEq(parseDate("9/4/2024", { locale: "en-US-u-ca-chinese", referenceDate: REF }), 2024, 8, 4, "en-US chinese")
  dateEq(parseDate("2024/9/4", { locale: "zh-CN-u-ca-chinese", referenceDate: REF }), 2024, 8, 4, "zh-CN chinese")
})

test("an offset past the last possible date is no date", () => {
  for (const text of ["in 999999999 days", "999999999 weeks ago", "in 99999999999 months"])
    eq(parseDate(text, { referenceDate: REF }), null, text)
})

test("a number it cannot read beside a month name is no date, not a guess", () => {
  for (const text of ["4 mar 2o25", "4th mar 12", "mar 4 20x5", "5 mar 10:30"])
    eq(parseDate(text, { referenceDate: REF }), null, text)
  eq(parseDate("4 mar 2025", { referenceDate: REF })?.date.getTime(), new Date(2025, 2, 4).getTime())
  eq(
    parseDate("4 de marzo", { locale: "es", referenceDate: REF })?.date.getTime(),
    new Date(2026, 2, 4).getTime(),
    "a word without digits is still skipped"
  )
})

/* ------------------------------------------------------------------ */
/*  Summary                                                           */
/* ------------------------------------------------------------------ */

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total`)
if (failed > 0) process.exit(1)
