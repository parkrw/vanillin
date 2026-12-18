import assert from "node:assert/strict"
import { RICH_TEXT_FORMAT, parseRichText, plainText, richTextHref, writeRichText } from "../lib/rich-text.js"

let passed = 0
let failed = 0

function test(name, fn) {
  try {
    fn()
    passed++
  } catch (e) {
    failed++
    console.error(`FAIL: ${name}`)
    console.error("  ", e.message)
  }
}

const MARKS = ["bold", "italic", "underline", "strike"]
const plain = (text) => plainText(text, RICH_TEXT_FORMAT)
const text = (value) => ({ type: "text", text: value })
const inline = (source) => parseRichText(source)[0].children
const line = (runs, block = "text", rest = {}) => ({ block, runs, ...rest })

function runsOf(nodes, spans = {}) {
  return nodes.flatMap((node) => {
    if (node.type === "text") return [{ ...spans, text: node.text }]
    if (node.type === "code") return [{ ...spans, code: true, text: node.text }]
    return runsOf(node.children, { ...spans, ...(node.type === "link" ? { href: node.href } : { [node.type]: true }) })
  })
}

const lettersOf = (runs) =>
  runs.flatMap((run) =>
    [...run.text].map((letter) => ({
      letter,
      href: run.href ?? null,
      code: Boolean(run.code),
      marks: MARKS.filter((mark) => run[mark]),
    })),
  )

// --- reading ---

test("each inline mark, code and link parses to its node", () => {
  assert.deepEqual(inline("**b** *i* ++u++ ~~s~~ `c` [l](https://x.example)"), [
    { type: "bold", children: [text("b")] },
    text(" "),
    { type: "italic", children: [text("i")] },
    text(" "),
    { type: "underline", children: [text("u")] },
    text(" "),
    { type: "strike", children: [text("s")] },
    text(" "),
    { type: "code", text: "c" },
    text(" "),
    { type: "link", href: "https://x.example", children: [text("l")] },
  ])
})

test("each line names its block, with its number or check", () => {
  const blocks = parseRichText("t\n- b\n12. n\n- [ ] o\n- [x] d\n- [X] d\n> q\n>\n").map(({ children, ...block }) => block)
  assert.deepEqual(blocks, [
    { block: "text" },
    { block: "bullet" },
    { block: "numbered", number: 12 },
    { block: "check", checked: false },
    { block: "check", checked: true },
    { block: "check", checked: true },
    { block: "quote" },
    { block: "quote" },
    { block: "text" },
  ])
})

test("a line that only resembles a block is text", () => {
  for (const typed of ["-a", "-", ">a", "1.a", "1234567890. a", " - a", "a - b", "-[ ] a"])
    assert.deepEqual(parseRichText(typed), [{ block: "text", children: [text(typed)] }], typed)
})

test("every line ending splits a line", () => {
  assert.equal(parseRichText("a\r\nb\rc\nd").length, 4)
  assert.equal(plain("a\r\n\r\nb"), "a\n\nb")
})

test("marks nest, and a run of stars closes the inner mark first", () => {
  assert.deepEqual(inline("***x***"), [{ type: "bold", children: [{ type: "italic", children: [text("x")] }] }])
  assert.deepEqual(inline("**a *b***"), [{ type: "bold", children: [text("a "), { type: "italic", children: [text("b")] }] }])
  assert.deepEqual(inline("*a **b** c*"), [
    { type: "italic", children: [text("a "), { type: "bold", children: [text("b")] }, text(" c")] },
  ])
})

test("a marker that never closes, closes around nothing or sits between spaces stays as typed", () => {
  for (const typed of ["**a", "a**", "****", "a****b", "2 * 3 * 4", "a + b ++ c", "~a~", "`a", "a `` b", "snake_case_a", "[a", "a]", "[]", "** a **"])
    assert.deepEqual(inline(typed), [text(typed)], typed)
})

test("a backslash keeps a marker as typed, and is itself before anything else", () => {
  assert.equal(plain("\\*a\\*"), "*a*")
  assert.equal(plain("\\- a"), "- a")
  assert.equal(plain("1\\. a"), "1. a")
  assert.equal(plain("C:\\dir \\"), "C:\\dir \\")
})

test("one mark of a kind is open at a time, so nesting stays shallow whatever the text", () => {
  const depth = (nodes) => Math.max(0, ...nodes.map((node) => (node.children ? 1 + depth(node.children) : 0)))
  const deep = "++a ".repeat(3000) + "b++ ".repeat(3000)
  assert.equal(depth(inline("**a *b ++c ~~d [e](https://x.example)~~++***")), 5)
  assert.equal(depth(inline(deep)), 1)
  assert.equal(inline(deep).filter((node) => node.type === "underline").length, 1)
})

// --- links ---

test("only http, https and mailto addresses pass, in any letter case", () => {
  for (const href of ["http://x.example", "https://x.example/a?b=c#d", "HTTPS://X.example", "mailto:a@x.example", "http://[::1]:8080/a"])
    assert.equal(richTextHref(href), href)
  assert.equal(richTextHref("  https://x.example "), "https://x.example")
  for (const href of [
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "\x01javascript:x", "data:text/html,x", "vbscript:x", "file:///etc",
    "ftp://x.example", "//x.example", "/a", "a", "#a", "", "https:", "https://", "https:x.example", "mailto:", "https://x.example\\@y.example",
    "https://x y.example", null, undefined, 5, {},
  ])
    assert.equal(richTextHref(href), null, JSON.stringify(href))
})

test("a scheme spelled with a letter that folds to s is refused", () => {
  for (const href of ["http\u{17f}://x.example", "HTTP\u{17f}://x.example/a", "http\u{17f}://../../logout"])
    assert.equal(richTextHref(href), null, JSON.stringify(href))
  const typed = "[report](http\u{17f}://../../logout)"
  assert.deepEqual(inline(typed), [text(typed)])
})

test("an address no browser can parse is refused", () => {
  for (const href of ["https://x.example:port/a", "https://x.example:99999/a", "http://["]) {
    assert.throws(() => new URL(href), undefined, `precondition: ${href} does not parse`)
    assert.equal(richTextHref(href), null, href)
  }
})

test("a hidden or direction-flipping character is refused in a host and encoded after it", () => {
  for (const code of [0x200b, 0x202e, 0xfeff, 0xad]) {
    const hidden = String.fromCodePoint(code)
    assert.equal(richTextHref(`https://x${hidden}.example`), null, code.toString(16))
    assert.equal(richTextHref(`https://x.example/a${hidden}b`), `https://x.example/a${encodeURIComponent(hidden)}b`, code.toString(16))
  }
  assert.equal(richTextHref("https://x.example/caf\u{e9}"), "https://x.example/caf\u{e9}")
})

test("a link to a refused address stays as typed", () => {
  for (const typed of ["[a](javascript:alert)", "[a](JaVaScRiPt:alert(1))", "[a](data:text/html,x)", "[a](/b)", "[](https://x.example)", "[a](https://x.example", "[a] (https://x.example)"])
    assert.deepEqual(inline(typed), [text(typed)], typed)
})

test("links never nest", () => {
  assert.deepEqual(inline("[a [b](https://x.example) c](https://y.example)"), [
    text("[a "),
    { type: "link", href: "https://x.example", children: [text("b")] },
    text(" c](https://y.example)"),
  ])
})

// --- plain words ---

test("plain words drop the marks and keep one mark per line", () => {
  assert.equal(
    plain("**a** `b *`\n- c\n3. *d*\n- [ ] e\n- [X] f\n> g\n>\n- "),
    "a b *\n- c\n3. d\n[ ] e\n[x] f\n> g\n>\n-",
  )
})

test("plain words put a link's address beside it, and leave it out when the text says it", () => {
  assert.equal(plain("[the docs](https://x.example/a)"), "the docs (https://x.example/a)")
  assert.equal(plain("[https://x.example](https://x.example)"), "https://x.example")
  assert.equal(plain("[a@x.example](mailto:a@x.example)"), "a@x.example")
})

test("text in any other format, or none, reads exactly as stored", () => {
  for (const format of [undefined, null, "html", "MD"]) assert.equal(plainText("**a** \\* \r\n- b", format), "**a** \\* \r\n- b")
  assert.equal(plainText(null), "")
  assert.equal(plain(undefined), "")
  assert.deepEqual(parseRichText(null), [{ block: "text", children: [] }])
})

// --- writing ---

test("marks are written around words, with edge spaces outside them", () => {
  assert.equal(writeRichText([line([{ text: "a ", bold: true }, { text: "b", bold: true, italic: true }, { text: " c", bold: true }])]), "**a *b* c**")
  assert.equal(writeRichText([line([{ text: " a ", bold: true }, { text: "  ", italic: true }, { text: "b" }])]), " **a**   b")
  assert.equal(writeRichText([line([{ text: "a" }, { text: "b", underline: true }, { text: "c", strike: true }])]), "a++b++~~c~~")
})

test("a link is written once, inside the marks that outlast it", () => {
  const href = "https://x.example/a (b)[c]"
  assert.equal(
    writeRichText([line([{ text: "the ", href, bold: true }, { text: "docs", href, bold: true, italic: true }, { text: " now", bold: true }])]),
    "**[the *docs*](https://x.example/a%20%28b%29%5Bc%5D) now**",
  )
})

test("a run with a refused address is written as its text alone", () => {
  for (const href of ["javascript:alert(1)", "JaVaScRiPt:x", "data:text/html,x", "/a", ""])
    assert.equal(writeRichText([line([{ text: "a", href }])]), "a", href)
})

test("every block writes its prefix, empty ones too", () => {
  const lines = [
    line([{ text: "a" }], "bullet"), line([], "bullet"), line([{ text: "b" }], "numbered", { number: 3 }), line([{ text: "c" }], "numbered"),
    line([], "check", { checked: true }), line([], "check"), line([], "quote"), line([]),
  ]
  const written = "- a\n- \n3. b\n1. c\n- [x] \n- [ ] \n> \n"
  assert.equal(writeRichText(lines), written)
  assert.deepEqual(parseRichText(written).map(({ block }) => block), lines.map(({ block }) => block))
  assert.equal(writeRichText(null), "")
})

test("a list number the reader would not read back is written as 1", () => {
  for (const number of [-1, 1.5, 1e9, "7", NaN, null]) assert.equal(writeRichText([line([{ text: "a" }], "numbered", { number })]), "1. a", String(number))
  for (const number of [0, 999999999]) {
    const [back] = parseRichText(writeRichText([line([{ text: "a" }], "numbered", { number })]))
    assert.deepEqual([back.block, back.number], ["numbered", number])
  }
})

test("typed text that looks like a block or a mark is written so it stays text", () => {
  for (const typed of ["- a", "1. a", "> a", ">", "- [ ] a", "**a**", "++a++", "~~a~~", "`a`", "[a](https://x.example)", "\\*a\\*", "C:\\dir\\"]) {
    assert.deepEqual(parseRichText(writeRichText([line([{ text: typed }])])), [{ block: "text", children: [text(typed)] }], typed)
  }
  const [task] = parseRichText(writeRichText([line([{ text: "[x] a" }], "bullet")]))
  assert.deepEqual(task, { block: "bullet", children: [text("[x] a")] })
})

test("a line break inside a run becomes a space, so a run cannot start a block of its own", () => {
  for (const breakText of ["\n", "\r\n", "\r"]) {
    assert.equal(writeRichText([line([{ text: `a${breakText}- b` }])]), "a - b")
    assert.equal(writeRichText([line([{ text: `a${breakText}b`, code: true }])]), "`a b`")
  }
})

test("code keeps every character but a backtick, which makes it text", () => {
  for (const code of ["a\\", "**a**", "x]y", " a "])
    assert.deepEqual(inline(writeRichText([line([{ text: code, code: true, href: "https://x.example" }])]))[0].children, [{ type: "code", text: code }], code)
  assert.deepEqual(inline(writeRichText([line([{ text: "a`b", code: true }])])), [text("a`b")])
})

// A mark may stop short of a space at its edge, so a space asserts only that it gained none.
function assertReadsBack(runs, block) {
  const written = writeRichText([line(runs, block, { number: 7, checked: true })])
  const lines = parseRichText(written)
  const label = JSON.stringify({ runs, block, written })
  assert.equal(lines.length, 1, label)
  const { children, ...rest } = lines[0]
  assert.deepEqual(rest, { block, ...(block === "numbered" && { number: 7 }), ...(block === "check" && { checked: true }) }, label)
  const back = lettersOf(runsOf(children))
  const sent = lettersOf(runs.map((run) => ({ ...run, href: richTextHref(run.href), code: run.code && !run.text.includes("`") })))
  assert.deepEqual(back.map(({ letter, href, code }) => [letter, href, code]), sent.map(({ letter, href, code }) => [letter, href, code]), label)
  back.forEach(({ letter, marks, code }, i) => {
    if (!code && /\s/.test(letter)) assert.ok(marks.every((mark) => sent[i].marks.includes(mark)), label)
    else assert.deepEqual(marks, sent[i].marks, label)
  })
}

test("marks that cross keep every letter they cover", () => {
  assertReadsBack([{ text: "ab", bold: true }, { text: "cd", bold: true, italic: true }, { text: "ef", italic: true }], "text")
  assertReadsBack([{ text: "a", italic: true }, { text: "b", bold: true, italic: true }, { text: "c", bold: true }], "text")
  assertReadsBack([{ text: "x ", underline: true }, { text: "y", underline: true, href: "https://x.example" }, { text: " z", href: "https://x.example" }], "text")
})

test("any generated line reads back with its block, text, links, code and marks", () => {
  let seed = 2026
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = (list) => list[Math.floor(next() * list.length)]
  const letters = ["a", "b", "x", "1", " ", " ", String.fromCodePoint(160), String.fromCodePoint(0x2028), String.fromCodePoint(0x1f600), ..."*+~`\\[]()->."]
  const hrefs = [undefined, undefined, "https://x.example/p", "mailto:a@x.example", "javascript:x"]
  const seen = { marks: 0, links: 0, code: 0 }
  for (let n = 0; n < 20000; n++) {
    const runs = Array.from({ length: 1 + Math.floor(next() * 6) }, () => {
      const run = { text: Array.from({ length: Math.floor(next() * 5) }, () => pick(next() < 0.5 ? ["a", "b"] : letters)).join(""), href: pick(hrefs) }
      for (const flag of [...MARKS, "code"]) if (next() < 0.35) run[flag] = true
      if (run.text && MARKS.some((mark) => run[mark])) seen.marks++
      if (run.text && richTextHref(run.href)) seen.links++
      if (run.text && run.code) seen.code++
      return run
    })
    assertReadsBack(runs, pick(["text", "bullet", "numbered", "check", "quote"]))
  }
  assert.ok(Math.min(...Object.values(seen)) > 5000, `the generator covers marks, links and code (${JSON.stringify(seen)})`)
})

// --- cost ---

const LENGTH = 10_000

test("unmatched markers at 10,000 characters parse in under two seconds", () => {
  const started = performance.now()
  for (const unit of ["*a ", "**a ", "++a ++", "a~~ ", "*", "`", "\\", "[", "](", "[a](x", "[a](https://x/", "*a**b", "[**a]("])
    plain(unit.repeat(Math.ceil(LENGTH / unit.length)).slice(0, LENGTH))
  assert.ok(performance.now() - started < 2000)
})

test("10,000 characters of markers in crossing runs write in under two seconds", () => {
  const runs = Array.from({ length: LENGTH / 4 }, (_, i) => ({
    text: "*a+ ",
    bold: i % 2 === 0,
    italic: i % 3 === 0,
    underline: i % 5 < 4,
    href: i % 7 < 3 ? `https://x.example/${i % 2}` : undefined,
  }))
  assert.equal(runs.reduce((sum, run) => sum + run.text.length, 0), LENGTH)
  const started = performance.now()
  const written = writeRichText([line(runs)])
  assert.ok(performance.now() - started < 2000)
  assert.ok(written.length > LENGTH)
})

console.log(`\nrich-text: ${passed}/${passed + failed} passed`)
if (failed) process.exit(1)
