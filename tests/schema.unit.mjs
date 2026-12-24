/**
 * Pure-node tests for lib/schema.js.
 * Named .unit.mjs so the browser test runner ignores it.
 */

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { parseFormData, s, SchemaError, schemaResolver } from "../lib/schema.js"

let passed = 0
let failed = 0
const tests = []

function test(name, fn) {
  tests.push([name, fn])
}

// ---------------------------------------------------------------------------
// safeParse / parse
// ---------------------------------------------------------------------------

test("safeParse success shape", () => {
  const r = s.string().safeParse("hi")
  assert.deepEqual(r, { success: true, data: "hi" })
})

test("safeParse failure shape", () => {
  const r = s.string().safeParse(42)
  assert.equal(r.success, false)
  assert.ok(r.error instanceof SchemaError)
  assert.equal(r.error.issues.length, 1)
  const issue = r.error.issues[0]
  assert.equal(issue.path, "")
  assert.equal(issue.code, "invalid_type")
  assert.equal(issue.message, "Expected string, received number")
})

test("parse returns the value", () => {
  assert.equal(s.number().parse(7), 7)
})

test("parse throws SchemaError carrying issues", () => {
  assert.throws(
    () => s.number().parse("7"),
    (e) => e instanceof SchemaError && e.issues[0].code === "invalid_type"
  )
})

// ---------------------------------------------------------------------------
// string / number / boolean — no implicit coercion
// ---------------------------------------------------------------------------

test("string accepts empty string", () => {
  assert.ok(s.string().safeParse("").success)
})

test("string rejects null and undefined with received type", () => {
  assert.equal(s.string().safeParse(null).error.issues[0].message, "Expected string, received null")
  assert.equal(s.string().safeParse(undefined).error.issues[0].message, "Expected string, received undefined")
})

test('number rejects the string "42" (coercion is opt-in)', () => {
  assert.equal(s.number().safeParse("42").success, false)
})

test("number rejects NaN and Infinity", () => {
  assert.equal(s.number().safeParse(NaN).success, false)
  assert.equal(s.number().safeParse(Infinity).success, false)
})

test("number accepts 0 and negatives", () => {
  assert.ok(s.number().safeParse(0).success)
  assert.ok(s.number().safeParse(-3.5).success)
})

test("boolean accepts only real booleans", () => {
  assert.ok(s.boolean().safeParse(false).success)
  assert.equal(s.boolean().safeParse("true").success, false)
  assert.equal(s.boolean().safeParse(1).success, false)
})

// ---------------------------------------------------------------------------
// date
// ---------------------------------------------------------------------------

test("date accepts a valid Date", () => {
  const d = new Date("2026-07-26")
  const r = s.date().safeParse(d)
  assert.ok(r.success)
  assert.equal(r.data, d)
})

test("date rejects an invalid Date instance", () => {
  const r = s.date().safeParse(new Date("nope"))
  assert.equal(r.error.issues[0].code, "invalid_date")
})

test("date rejects date strings (coercion is opt-in)", () => {
  assert.equal(s.date().safeParse("2026-07-26").success, false)
})

// ---------------------------------------------------------------------------
// literal / enum
// ---------------------------------------------------------------------------

test("literal matches by identity", () => {
  assert.ok(s.literal("admin").safeParse("admin").success)
  assert.ok(s.literal(0).safeParse(0).success)
  const r = s.literal("admin").safeParse("user")
  assert.equal(r.error.issues[0].code, "invalid_literal")
  assert.equal(r.error.issues[0].message, 'Expected "admin"')
})

test("enum accepts listed values only", () => {
  const role = s.enum(["admin", "user"])
  assert.ok(role.safeParse("user").success)
  const r = role.safeParse("guest")
  assert.equal(r.error.issues[0].code, "invalid_enum_value")
  assert.equal(r.error.issues[0].message, "Expected one of: admin, user")
})

test("enum requires a non-empty array at build time", () => {
  assert.throws(() => s.enum([]))
  assert.throws(() => s.enum("admin"))
})

// ---------------------------------------------------------------------------
// object — nested paths, stripping, missing keys
// ---------------------------------------------------------------------------

test("object validates and returns a clean copy", () => {
  const user = s.object({ name: s.string(), age: s.number() })
  const r = user.safeParse({ name: "Ada", age: 36 })
  assert.ok(r.success)
  assert.deepEqual(r.data, { name: "Ada", age: 36 })
})

test("object strips unknown keys", () => {
  const r = s.object({ name: s.string() }).safeParse({ name: "Ada", extra: 1 })
  assert.deepEqual(r.data, { name: "Ada" })
})

test("object reports dotted paths for nested failures", () => {
  const schema = s.object({ address: s.object({ city: s.string() }) })
  const r = schema.safeParse({ address: { city: 5 } })
  assert.equal(r.error.issues[0].path, "address.city")
})

test("object reports missing required keys at their path", () => {
  const r = s.object({ name: s.string() }).safeParse({})
  assert.equal(r.error.issues[0].path, "name")
  assert.equal(r.error.issues[0].code, "invalid_type")
})

test("object rejects non-objects", () => {
  assert.equal(s.object({ a: s.string() }).safeParse(null).success, false)
  assert.equal(s.object({ a: s.string() }).safeParse([1]).success, false)
  assert.equal(s.object({ a: s.string() }).safeParse("x").success, false)
})

test("object collects every failing field, not just the first", () => {
  const schema = s.object({ a: s.string(), b: s.number() })
  const r = schema.safeParse({ a: 1, b: "x" })
  assert.deepEqual(
    r.error.issues.map((i) => i.path),
    ["a", "b"]
  )
})

test("object treats an absent key named like an inherited member as absent", () => {
  const schema = s.object({
    name: s.string(),
    constructor: s.string().optional(),
    toString: s.string().optional(),
  })
  assert.deepEqual(schema.parse({ name: "x" }), { name: "x" })
  assert.deepEqual(schema.parse({ name: "x", constructor: "c" }), { name: "x", constructor: "c" })
  const r = s.object({ constructor: s.string() }).safeParse({})
  assert.equal(r.error.issues[0].path, "constructor")
  assert.equal(r.error.issues[0].message, "Expected string, received undefined")
})

test("object refuses a required key whose value is only inherited", () => {
  for (const [value, key] of [
    [Object.create({ role: "admin" }), "role"],
    [new File(["x"], "a.txt"), "name"],
  ]) {
    assert.equal(typeof value[key], "string", "precondition: the value is readable")
    const r = s.object({ [key]: s.string() }).safeParse(value)
    assert.equal(r.success, false)
    assert.equal(r.error.issues[0].message, "Expected string, received undefined")
  }
})

test("object omits an optional key that is only inherited and reads a non-enumerable own one", () => {
  const file = new File(["x"], "a.txt")
  assert.deepEqual(s.object({ size: s.number().optional() }).parse(file), {})
  assert.deepEqual(s.object({ message: s.string() }).parse(new Error("x")), { message: "x" })
})

test("object parses a value with no prototype and keeps an explicit undefined", () => {
  const schema = s.object({ name: s.string(), nick: s.string().optional() })
  const bare = Object.assign(Object.create(null), { name: "x" })
  assert.deepEqual(schema.parse(bare), { name: "x" })
  assert.deepEqual(schema.parse({ name: "x", nick: undefined }), { name: "x", nick: undefined })
})

// ---------------------------------------------------------------------------
// array — index paths
// ---------------------------------------------------------------------------

test("array validates elements and reports index paths", () => {
  const r = s.array(s.number()).safeParse([1, "two", 3])
  assert.equal(r.error.issues[0].path, "1")
})

test("array of objects reports dotted paths through indices", () => {
  const schema = s.array(s.object({ name: s.string() }))
  const r = schema.safeParse([{ name: "ok" }, { name: 7 }])
  assert.equal(r.error.issues[0].path, "1.name")
})

test("array rejects non-arrays", () => {
  assert.equal(s.array(s.string()).safeParse("abc").success, false)
})

test("deeply nested useFieldArray shape — dotted paths through arrays", () => {
  const schema = s.object({
    users: s.array(
      s.object({
        name: s.string(),
        pets: s.array(s.object({ tag: s.string() })),
      })
    ),
  })
  const r = schema.safeParse({
    users: [
      { name: "Ada", pets: [{ tag: "ok" }, { tag: 3 }] },
      { name: 9, pets: [] },
    ],
  })
  assert.deepEqual(
    r.error.issues.map((i) => i.path),
    ["users.0.pets.1.tag", "users.1.name"]
  )
})

// ---------------------------------------------------------------------------
// optional / nullable / union
// ---------------------------------------------------------------------------

test("optional admits undefined, still validates present values", () => {
  const schema = s.string().optional()
  assert.ok(schema.safeParse(undefined).success)
  assert.equal(schema.safeParse(null).success, false)
  assert.equal(schema.safeParse(5).success, false)
})

test("nullable admits null only", () => {
  const schema = s.nullable(s.string())
  assert.ok(schema.safeParse(null).success)
  assert.equal(schema.safeParse(undefined).success, false)
})

test("optional object key may be omitted and stays omitted", () => {
  const schema = s.object({ name: s.string(), nick: s.string().optional() })
  const r = schema.safeParse({ name: "Ada" })
  assert.ok(r.success)
  assert.equal("nick" in r.data, false)
})

test("union passes the first matching option and rejects the rest", () => {
  const schema = s.union([s.string(), s.number()])
  assert.ok(schema.safeParse("x").success)
  assert.ok(schema.safeParse(1).success)
  const r = schema.safeParse(true)
  assert.equal(r.error.issues[0].code, "invalid_union")
  assert.equal(r.error.issues[0].path, "")
})

test("union failure inside an object keeps the field path", () => {
  const schema = s.object({ id: s.union([s.string(), s.number()]) })
  const r = schema.safeParse({ id: true })
  assert.equal(r.error.issues[0].path, "id")
})

// ---------------------------------------------------------------------------
// refinements — string
// ---------------------------------------------------------------------------

test("string min/max/length", () => {
  assert.ok(s.string().min(2).safeParse("ab").success)
  assert.equal(s.string().min(2).safeParse("a").error.issues[0].code, "too_small")
  assert.equal(s.string().max(2).safeParse("abc").error.issues[0].code, "too_big")
  assert.ok(s.string().length(3).safeParse("abc").success)
  assert.equal(s.string().length(3).safeParse("ab").success, false)
})

test("custom messages: string and { message } forms", () => {
  assert.equal(s.string().min(2, "too short").safeParse("a").error.issues[0].message, "too short")
  assert.equal(
    s.string().min(2, { message: "too short" }).safeParse("a").error.issues[0].message,
    "too short"
  )
})

test("chaining is immutable — refining does not mutate the base schema", () => {
  const base = s.string()
  base.min(5)
  assert.ok(base.safeParse("a").success)
})

test("first failing check wins per field", () => {
  const r = s.string().min(5).regex(/^\d+$/).safeParse("ab")
  assert.equal(r.error.issues.length, 1)
  assert.equal(r.error.issues[0].code, "too_small")
})

test("regex / email / url", () => {
  assert.ok(s.string().regex(/^\d+$/).safeParse("123").success)
  assert.equal(s.string().regex(/^\d+$/).safeParse("12a").success, false)
  assert.ok(s.string().email().safeParse("a@b.com").success)
  assert.equal(s.string().email().safeParse("not-an-email").success, false)
  assert.ok(s.string().url().safeParse("https://example.com/x").success)
  assert.equal(s.string().url().safeParse("not a url").success, false)
})

test("email() accepts and rejects the same addresses at every dot and @ position", () => {
  const email = s.string().email()
  for (const value of ["a@b.com", "a@sub.b.co", "a@b..c", "a@.b.c"]) {
    assert.ok(email.safeParse(value).success, value)
  }
  for (const value of ["a@b", "a@b.", "@b.c", "a b@c.d", "a@b@c.d", ""]) {
    assert.equal(email.safeParse(value).success, false, JSON.stringify(value))
  }
})

test("email() rejects a 100 KB run of dots without stalling", () => {
  const value = "a@" + ".".repeat(1e5) + " "
  const start = performance.now()
  assert.equal(s.string().email().safeParse(value).success, false)
  const ms = performance.now() - start
  assert.ok(ms < 2000, `took ${Math.round(ms)} ms`)
})

test("url() reports invalid rather than throwing where URL.canParse is missing", async () => {
  // Safari <17 and Node <18.17 have no URL.canParse, and the old bare call made
  // the validator itself throw — so a bad URL crashed the form instead of
  // failing its check. Re-import with the method removed to take that path.
  const original = Object.getOwnPropertyDescriptor(URL, "canParse")
  assert.ok(original, "precondition: this runtime does have URL.canParse")
  delete URL.canParse
  try {
    const legacy = await import("../lib/schema.js?no-can-parse")
    assert.equal(typeof URL.canParse, "undefined", "precondition: the method is really gone")
    assert.equal(legacy.s.string().url().safeParse("not a url").success, false)
    assert.ok(legacy.s.string().url().safeParse("https://example.com/x").success)
    // Relative and protocol-less strings are invalid to both paths.
    assert.equal(legacy.s.string().url().safeParse("/just/a/path").success, false)
  } finally {
    Object.defineProperty(URL, "canParse", original)
  }
  // Counter-check: the same three answers with the method back in place.
  assert.equal(s.string().url().safeParse("not a url").success, false)
  assert.ok(s.string().url().safeParse("https://example.com/x").success)
  assert.equal(s.string().url().safeParse("/just/a/path").success, false)
})

// ---------------------------------------------------------------------------
// refinements — number, date, array
// ---------------------------------------------------------------------------

test("number min/max/int/positive", () => {
  assert.ok(s.number().min(1).safeParse(1).success)
  assert.equal(s.number().min(1).safeParse(0).error.issues[0].code, "too_small")
  assert.equal(s.number().max(10).safeParse(11).error.issues[0].code, "too_big")
  assert.ok(s.number().int().safeParse(3).success)
  assert.equal(s.number().int().safeParse(3.5).error.issues[0].code, "not_integer")
  assert.ok(s.number().positive().safeParse(0.1).success)
  assert.equal(s.number().positive().safeParse(0).success, false)
})

test("date min/max compare by time", () => {
  const lo = new Date("2026-01-01")
  const hi = new Date("2026-12-31")
  assert.ok(s.date().min(lo).max(hi).safeParse(new Date("2026-07-26")).success)
  assert.equal(s.date().min(lo).safeParse(new Date("2025-01-01")).success, false)
})

test("array min/max/length on element count", () => {
  assert.ok(s.array(s.number()).min(1).safeParse([1]).success)
  assert.equal(s.array(s.number()).min(2).safeParse([1]).error.issues[0].code, "too_small")
  assert.equal(s.array(s.number()).length(1).safeParse([1, 2]).success, false)
})

test("array length failure still reports element issues", () => {
  const r = s.array(s.number()).min(3).safeParse([1, "x"])
  assert.deepEqual(
    r.error.issues.map((i) => i.code),
    ["too_small", "invalid_type"]
  )
})

// ---------------------------------------------------------------------------
// refine / transform
// ---------------------------------------------------------------------------

test("refine adds a custom issue when the predicate fails", () => {
  const even = s.number().refine((v) => v % 2 === 0, "Must be even")
  assert.ok(even.safeParse(4).success)
  const r = even.safeParse(3)
  assert.equal(r.error.issues[0].code, "custom")
  assert.equal(r.error.issues[0].message, "Must be even")
})

test("refine does not run when the inner schema already failed", () => {
  let ran = false
  const schema = s.number().refine(() => ((ran = true), true), "x")
  schema.safeParse("nope")
  assert.equal(ran, false)
})

test("refine with { path } targets a sibling field (password confirm)", () => {
  const schema = s
    .object({ password: s.string(), confirm: s.string() })
    .refine((v) => v.password === v.confirm, {
      message: "Passwords must match",
      path: "confirm",
    })
  const r = schema.safeParse({ password: "a", confirm: "b" })
  assert.equal(r.error.issues[0].path, "confirm")
  assert.equal(r.error.issues[0].message, "Passwords must match")
})

test("transform maps the parsed value on success only", () => {
  const trimmed = s.string().transform((v) => v.trim())
  assert.equal(trimmed.parse("  hi  "), "hi")
  assert.equal(trimmed.safeParse(5).success, false)
})

test("transform result flows into the parent object output", () => {
  const schema = s.object({ name: s.string().transform((v) => v.toUpperCase()) })
  assert.deepEqual(schema.parse({ name: "ada" }), { name: "ADA" })
})

// ---------------------------------------------------------------------------
// coerce — opt-in only
// ---------------------------------------------------------------------------

test('coerce.number parses "42"; plain number still rejects it', () => {
  assert.equal(s.coerce.number().parse("42"), 42)
  assert.equal(s.number().safeParse("42").success, false)
})

test('coerce.number rejects "", null, undefined and non-numeric strings', () => {
  assert.equal(s.coerce.number().safeParse("").success, false)
  assert.equal(s.coerce.number().safeParse(null).success, false)
  assert.equal(s.coerce.number().safeParse(undefined).success, false)
  assert.equal(s.coerce.number().safeParse("abc").success, false)
})

test("coerce.number rejects a blank string and still reads a padded number", () => {
  for (const blank of ["", "   ", "\n", "\t ", "\u{a0}\u{3000}\u{feff}"]) {
    const r = s.coerce.number().safeParse(blank)
    assert.equal(r.success, false, JSON.stringify(blank))
    assert.equal(r.error.issues[0].code, "invalid_type")
    assert.equal(r.error.issues[0].message, "Expected number, received string")
  }
  assert.equal(s.coerce.number().parse(" 42 "), 42)
})

test("coerce.number: a blank string fails through a wrapper and falls to a union's next option", () => {
  assert.equal(s.coerce.number().optional().safeParse("  ").success, false)
  assert.equal(s.coerce.number().nullable().safeParse("  ").success, false)
  assert.equal(s.union([s.coerce.number(), s.string()]).parse("  "), "  ")
})

test("coerce.number feeds refinements the coerced value", () => {
  assert.equal(s.coerce.number().min(18).safeParse("17").error.issues[0].code, "too_small")
  assert.equal(s.coerce.number().min(18).parse("21"), 21)
})

test("coerce.string stringifies numbers but not null/undefined", () => {
  assert.equal(s.coerce.string().parse(42), "42")
  assert.equal(s.coerce.string().safeParse(null).success, false)
  assert.equal(s.coerce.string().safeParse(undefined).success, false)
})

test("coerce.boolean uses Boolean()", () => {
  assert.equal(s.coerce.boolean().parse(1), true)
  assert.equal(s.coerce.boolean().parse(""), false)
})

test('coerce.date parses ISO strings and rejects "" and null', () => {
  const r = s.coerce.date().safeParse("2026-07-26")
  assert.ok(r.success)
  assert.equal(r.data.getTime(), new Date("2026-07-26").getTime())
  assert.equal(s.coerce.date().safeParse("").success, false)
  assert.equal(s.coerce.date().safeParse(null).success, false)
  assert.equal(s.coerce.date().safeParse("garbage").success, false)
})

// ---------------------------------------------------------------------------
// schemaResolver — the use-form resolver contract
// ---------------------------------------------------------------------------

// The same options object use-form passes to every resolver.
const RESOLVER_OPTIONS = {
  criteriaMode: "firstError",
  fields: {},
  names: [],
  shouldUseNativeValidation: false,
}

// The exact scenario the hand-written RHF-shaped resolver in
// site/pages/use-form.jsx implements (exercised by
// tests/use-form.test.mjs): email required + format, age required and
// coerced to number, address.city required at a nested path.
const demoSchema = s.object({
  email: s.string().min(1, "Email required").email("Invalid email"),
  age: s.coerce.number().min(1, "Min 1"),
  address: s.object({ city: s.string().min(1, "City required") }),
})

test("resolver: invalid values produce { values: {}, errors } like the fake", async () => {
  const resolve = schemaResolver(demoSchema)
  const r = await resolve(
    { email: "", age: "", address: { city: "" } },
    undefined,
    RESOLVER_OPTIONS
  )
  assert.deepEqual(r.values, {})
  assert.equal(r.errors.email.message, "Email required")
  assert.equal(typeof r.errors.email.type, "string")
  assert.equal(typeof r.errors.age.message, "string")
  assert.equal(r.errors.address.city.message, "City required")
})

test("resolver: valid values return coerced output and empty errors", async () => {
  const resolve = schemaResolver(demoSchema)
  const r = await resolve(
    { email: "a@b.com", age: "30", address: { city: "Portland" } },
    undefined,
    RESOLVER_OPTIONS
  )
  assert.deepEqual(r.errors, {})
  assert.equal(r.values.age, 30) // coerced string -> number, like the fake
  assert.equal(r.values.email, "a@b.com")
})

test("resolver: email format error carries { type, message }", async () => {
  const resolve = schemaResolver(demoSchema)
  const r = await resolve(
    { email: "nope", age: "5", address: { city: "x" } },
    undefined,
    RESOLVER_OPTIONS
  )
  assert.deepEqual(r.errors.email, { type: "invalid_string", message: "Invalid email" })
})

test("resolver: deeply nested useFieldArray shape — errors readable at dotted paths", async () => {
  const schema = s.object({
    users: s.array(
      s.object({
        name: s.string().min(1, "Name required"),
        pets: s
          .array(s.object({ tag: s.string().min(1, "Tag required") }))
          .min(1, "At least one pet"),
      })
    ),
  })
  const resolve = schemaResolver(schema)
  const r = await resolve(
    {
      users: [
        { name: "Ada", pets: [{ tag: "ok" }, { tag: "" }] },
        { name: "", pets: [] },
      ],
    },
    undefined,
    RESOLVER_OPTIONS
  )
  // Errors nested so getByPath-style reads work: errors.users[0].pets[1].tag
  assert.deepEqual(r.errors.users[0].pets[1].tag, {
    type: "too_small",
    message: "Tag required",
  })
  assert.deepEqual(r.errors.users[1].name, {
    type: "too_small",
    message: "Name required",
  })
  assert.deepEqual(r.errors.users[1].pets, {
    type: "too_small",
    message: "At least one pet",
  })
  // Valid siblings stay error-free
  assert.equal(r.errors.users[0].name, undefined)
  assert.equal(r.errors.users[0].pets[0], undefined)
})

test("resolver: firstError — one error per path, first issue wins", async () => {
  const schema = s.object({ name: s.string().min(5, "first") }).refine(() => false, {
    message: "second",
    path: "name",
  })
  const r = await schemaResolver(schema)({ name: "ab" }, undefined, RESOLVER_OPTIONS)
  assert.equal(r.errors.name.message, "first")
})

test("resolver: object-level refine without path lands under root", async () => {
  const schema = s
    .object({ a: s.number(), b: s.number() })
    .refine((v) => v.a + v.b <= 10, "Sum too large")
  const r = await schemaResolver(schema)({ a: 6, b: 7 }, undefined, RESOLVER_OPTIONS)
  assert.deepEqual(r.errors.root, { type: "custom", message: "Sum too large" })
})

test("resolver: an absent optional field named constructor reports nothing", async () => {
  const schema = s.object({ name: s.string(), constructor: s.string().optional() })
  const r = await schemaResolver(schema)({ name: "x" }, undefined, RESOLVER_OPTIONS)
  assert.deepEqual(r, { values: { name: "x" }, errors: {} })
})

// ---------------------------------------------------------------------------
// Standard Schema
// ---------------------------------------------------------------------------

test("~standard: validate answers { value } or issues with array paths", () => {
  const schema = s.object({ pets: s.array(s.object({ tag: s.string().min(1) })) })
  const standard = schema["~standard"]
  assert.equal(standard.version, 1)
  assert.equal(standard.vendor, "vanillin")
  assert.deepEqual(standard.validate({ pets: [{ tag: "rex" }] }), {
    value: { pets: [{ tag: "rex" }] },
  })
  const failed = standard.validate({ pets: [{ tag: "" }] })
  assert.equal(failed.value, undefined)
  assert.deepEqual(failed.issues.map((i) => i.path), [["pets", 0, "tag"]])
  assert.equal(failed.issues[0].message, "Must be at least 1 character")
  assert.deepEqual(s.string()["~standard"].validate(1).issues[0].path, [])
})

const foreign = (validate) => ({ "~standard": { version: 1, vendor: "fake", validate } })

test("resolver: takes a foreign Standard Schema, async, with { key } segments", async () => {
  const resolve = schemaResolver(
    foreign(async (v) =>
      v.email
        ? { value: { email: v.email.trim() } }
        : {
            issues: [
              { message: "Required", path: ["user", { key: "email" }] },
              { message: "Fix the form" },
            ],
          }
    )
  )
  assert.deepEqual(await resolve({ email: " a@b.co " }, undefined, RESOLVER_OPTIONS), {
    values: { email: "a@b.co" },
    errors: {},
  })
  const r = await resolve({}, undefined, RESOLVER_OPTIONS)
  assert.deepEqual(r.values, {})
  assert.deepEqual(r.errors.user.email, { type: "custom", message: "Required" })
  assert.equal(r.errors.root.message, "Fix the form")
})

test("resolver: refuses what is not a schema", () => {
  assert.throws(() => schemaResolver({}), /Standard Schema/)
  assert.throws(() => schemaResolver(undefined), /Standard Schema/)
})

test("resolver: a failure that names no issue still reports an error", async () => {
  const resolve = schemaResolver(foreign(() => ({ issues: [] })))
  const r = await resolve({}, undefined, RESOLVER_OPTIONS)
  assert.deepEqual(r.values, {})
  assert.equal(typeof r.errors.root.message, "string")
})

test("resolver: an issue path through __proto__ lands under root", async () => {
  const resolve = schemaResolver(
    foreign(() => ({ issues: [{ message: "Bad key", path: ["__proto__", "polluted"] }] }))
  )
  try {
    const r = await resolve({}, undefined, RESOLVER_OPTIONS)
    assert.equal(r.errors.root.message, "Bad key")
    assert.equal({}.polluted, undefined)
  } finally {
    delete Object.prototype.polluted
  }
})

// ---------------------------------------------------------------------------
// schemaResolver — development warnings
// ---------------------------------------------------------------------------

async function warningsFrom(fn) {
  const warn = console.warn
  const seen = []
  console.warn = (message) => seen.push(message)
  try {
    await fn()
  } finally {
    console.warn = warn
  }
  return seen
}

const VALID = { email: "a@b.co", age: "30", address: { city: "Portland" } }
const withNames = (...names) => ({ ...RESOLVER_OPTIONS, names })

test("resolver: warns once for a registered name the schema lacks", async () => {
  const resolve = schemaResolver(demoSchema)
  const options = withNames("email", "address.city", "emial")
  const seen = await warningsFrom(async () => {
    await resolve(VALID, undefined, options)
    await resolve(VALID, undefined, options)
  })
  assert.equal(seen.length, 1)
  assert.match(seen[0], /"emial"/)
})

test("resolver: names through arrays, wrappers and unions are known", async () => {
  const schema = s
    .object({
      pets: s.array(s.object({ tag: s.string() })).optional(),
      contact: s.union([s.object({ phone: s.string() }), s.object({ email: s.string() })]),
      size: s.coerce.number().transform((n) => n * 2),
    })
    .refine(() => true)
  const seen = await warningsFrom(() =>
    schemaResolver(schema)(
      {},
      undefined,
      withNames("pets.0.tag", "contact.email", "size", "pets.first.tag", "size.unit")
    )
  )
  assert.deepEqual(
    seen.map((m) => /"([^"]+)"/.exec(m)[1]),
    ["pets.first.tag", "size.unit"]
  )
})

test("resolver: validates where process does not exist", async () => {
  const held = Object.getOwnPropertyDescriptor(globalThis, "process")
  let r
  Object.defineProperty(globalThis, "process", { value: undefined, configurable: true })
  try {
    r = await schemaResolver(demoSchema)(VALID, undefined, withNames("email", "emial"))
  } finally {
    Object.defineProperty(globalThis, "process", held)
  }
  assert.equal(r.values.email, "a@b.co")
})

test("resolver: an error keeps a zero-padded or large numeric key", async () => {
  for (const key of ["007", "9007199254740993"]) {
    const schema = s.object({ stock: s.object({ [key]: s.string().min(1, "Required") }) })
    const r = await schemaResolver(schema)({ stock: { [key]: "" } }, undefined, RESOLVER_OPTIONS)
    assert.equal(r.errors.stock[key]?.message, "Required", key)
  }
})

test("resolver: an error far down a long list stays on its row", async () => {
  const rows = Array(20_000).fill("a")
  rows[15_000] = ""
  const schema = s.object({ rows: s.array(s.string().min(1, "Required")) })
  const r = await schemaResolver(schema)({ rows }, undefined, RESOLVER_OPTIONS)
  assert.equal(r.errors.rows[15_000].message, "Required")
})

test("resolver: no name warning in production or for a foreign schema", async () => {
  const options = withNames("emial")
  const env = process.env.NODE_ENV
  process.env.NODE_ENV = "production"
  let seen
  try {
    seen = await warningsFrom(() => schemaResolver(demoSchema)(VALID, undefined, options))
  } finally {
    if (env === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = env
  }
  assert.equal(seen.length, 0)
  const other = await warningsFrom(() =>
    schemaResolver(foreign(() => ({ value: {} })))({}, undefined, options)
  )
  assert.equal(other.length, 0)
})

// ---------------------------------------------------------------------------
// parseFormData
// ---------------------------------------------------------------------------

function formData(entries) {
  const data = new FormData()
  for (const [name, value] of entries) data.append(name, value)
  return data
}

test("parseFormData: nested names and coercion give the resolver's answer", async () => {
  const schema = s.object({
    email: s.string().email(),
    age: s.coerce.number().int(),
    subscribe: s.coerce.boolean(),
    address: s.object({ city: s.string().min(1) }),
    pets: s.array(s.object({ tag: s.string() })),
  })
  const r = await parseFormData(
    schema,
    formData([
      ["email", "a@b.co"],
      ["age", "30"],
      ["address.city", "Portland"],
      ["pets.0.tag", "rex"],
      ["pets.1.tag", "tom"],
    ])
  )
  assert.deepEqual(r, {
    values: {
      email: "a@b.co",
      age: 30,
      subscribe: false,
      address: { city: "Portland" },
      pets: [{ tag: "rex" }, { tag: "tom" }],
    },
    errors: {},
  })
})

test("parseFormData: failures come back at dotted paths, values withheld", async () => {
  const schema = s.object({
    email: s.string().email("Invalid email"),
    address: s.object({ city: s.string().min(1, "City required") }),
  })
  const r = await parseFormData(schema, formData([["email", "nope"], ["address.city", ""]]))
  assert.deepEqual(r.values, {})
  assert.equal(r.errors.email.message, "Invalid email")
  assert.equal(r.errors.address.city.message, "City required")
})

test("parseFormData: a blank quantity is an error, never a zero", async () => {
  const schema = s.object({ qty: s.coerce.number().int().min(0) })
  const r = await parseFormData(schema, formData([["qty", "  "]]))
  assert.deepEqual(r.values, {})
  assert.equal(r.errors.qty.type, "invalid_type")
  const zero = await parseFormData(schema, formData([["qty", "0"]]))
  assert.deepEqual(zero, { values: { qty: 0 }, errors: {} })
})

test("parseFormData: a declared array keeps a single value as an array", async () => {
  const schema = s.object({ tags: s.array(s.string()).optional(), name: s.string() })
  const one = await parseFormData(schema, formData([["tags", "a"], ["name", "x"]]))
  assert.deepEqual(one.values, { tags: ["a"], name: "x" })
  const many = await parseFormData(schema, formData([["tags", "a"], ["tags", "b"], ["name", "x"]]))
  assert.deepEqual(many.values.tags, ["a", "b"])
})

test("parseFormData: a scalar sent twice fails where FormData.get would pick one", async () => {
  const schema = s.object({ role: s.enum(["user", "admin"]) })
  const r = await parseFormData(schema, formData([["role", "user"], ["role", "admin"]]))
  assert.deepEqual(r.values, {})
  assert.equal(r.errors.role.type, "invalid_enum_value")
})

test("parseFormData: a coerced scalar sent twice fails too", async () => {
  for (const type of ["string", "number", "boolean", "date"]) {
    const schema = s.object({ n: s.coerce[type]() })
    const r = await parseFormData(schema, formData([["n", "1"], ["n", "2"]]))
    assert.deepEqual(r.values, {}, type)
    assert.equal(r.errors.n.type, "invalid_type", type)
  }
})

test("coerce leaves an array un-coerced", () => {
  assert.equal(s.coerce.string().safeParse(["a"]).success, false)
  assert.equal(s.coerce.number().safeParse([]).success, false)
  assert.equal(s.coerce.boolean().safeParse([]).success, false)
  assert.equal(s.coerce.date().safeParse(["2020-01-01"]).success, false)
})

test("parseFormData: hostile names are dropped and nothing is polluted", async () => {
  const schema = s.object({ name: s.string(), pets: s.array(s.object({ tag: s.string() })) })
  try {
    const r = await parseFormData(
      schema,
      formData([
        ["name", "a"],
        ["pets.0.tag", "rex"],
        ["__proto__.polluted", "1"],
        ["constructor.prototype.polluted", "1"],
        ["pets.99999999.tag", "x"],
        ["pets.99999999999999999999.tag", "x"],
        ["pets.00.tag", "x"],
        ["pets.length.tag", "x"],
      ])
    )
    assert.deepEqual(r, { values: { name: "a", pets: [{ tag: "rex" }] }, errors: {} })
    assert.equal({}.polluted, undefined)
  } finally {
    delete Object.prototype.polluted
  }
})

test("array validates a hole as undefined", () => {
  const sparse = []
  sparse[1] = "a"
  const r = s.array(s.string()).safeParse(sparse)
  assert.equal(r.success, false)
  assert.equal(r.error.issues[0].path, "0")
})

test("parseFormData: a gap in an array's indexes fails at the gap", async () => {
  const schema = s.object({ pets: s.array(s.object({ tag: s.string() })) })
  const r = await parseFormData(schema, formData([["pets.1.tag", "tom"]]))
  assert.deepEqual(r.values, {})
  assert.equal(r.errors.pets[0].type, "invalid_type")
})

test("parseFormData: many distinct names cost one pass", async () => {
  const data = formData(Array.from({ length: 100_000 }, (_, i) => [`k${i}`, ""]))
  const start = performance.now()
  const r = await parseFormData(s.object({}), data)
  const ms = performance.now() - start
  assert.deepEqual(r, { values: {}, errors: {} })
  assert.ok(ms < 2000, `took ${Math.round(ms)}ms`)
})

test("parseFormData: in a union, the first option with a field decides whether it is an array", async () => {
  const one = s.object({ kind: s.literal("one"), tags: s.string() })
  const many = s.object({ kind: s.literal("many"), tags: s.array(s.string()) })
  const picked = formData([["kind", "many"], ["tags", "a"]])
  const listed = await parseFormData(s.union([many, one]), picked)
  assert.deepEqual(listed, { values: { kind: "many", tags: ["a"] }, errors: {} })
  const single = await parseFormData(s.union([one, many]), picked)
  assert.equal(single.errors.root.type, "invalid_union")
})

test("parseFormData: a megabyte of nested indexes does not exhaust memory", async () => {
  const lib = new URL("../lib/schema.js", import.meta.url).href
  for (const schema of [
    "s.object({ name: s.string() })",
    '{ "~standard": { version: 1, vendor: "fake", validate: (value) => ({ value }) } }',
  ]) {
    const code = `
      import { parseFormData, s } from ${JSON.stringify(lib)}
      const data = new FormData()
      for (let i = 0; i < 1000; i++) data.append("f" + i + ".999".repeat(250), "")
      const r = await parseFormData(${schema}, data)
      process.exit(Object.keys(r.errors).length ? 0 : 1)
    `
    const run = spawnSync(process.execPath, ["--max-old-space-size=64", "--input-type=module", "-e", code])
    assert.equal(run.status, 0, String(run.stderr).slice(-300))
  }
})

test("parseFormData: a toString name below a coerced field fails validation", async () => {
  for (const type of ["number", "string"]) {
    const schema = s.object({ age: s.coerce[type]() })
    const r = await parseFormData(schema, formData([["age.toString", "1"]]))
    assert.deepEqual(r.values, {}, type)
    assert.equal(r.errors.age.type, "invalid_type", type)
  }
})

test("parseFormData: a file sent for a coerced field fails", async () => {
  for (const type of ["string", "number", "boolean", "date"]) {
    const schema = s.object({ n: s.coerce[type]() })
    const r = await parseFormData(schema, formData([["n", new File(["x"], "a.txt")]]))
    assert.equal(r.errors.n?.type, "invalid_type", type)
  }
})

test("parseFormData: rows sent last index first are whole", async () => {
  const schema = s.object({ rows: s.array(s.object({ n: s.string() })) })
  const entries = Array.from({ length: 5000 }, (_, i) => [`rows.${4999 - i}.n`, String(4999 - i)])
  const r = await parseFormData(schema, formData(entries))
  assert.equal(r.values.rows?.length, 5000)
  assert.equal(r.values.rows[4999].n, "4999")
})

test("parseFormData: an object declared with numeric keys takes its fields", async () => {
  const schema = s.object({ stock: s.object({ 42: s.coerce.number(), 10432: s.coerce.number() }) })
  const browser = await schemaResolver(schema)({ stock: { 42: "3", 10432: "5" } }, undefined, RESOLVER_OPTIONS)
  assert.deepEqual(browser.values, { stock: { 42: 3, 10432: 5 } })
  const r = await parseFormData(schema, formData([["stock.42", "3"], ["stock.10432", "5"]]))
  assert.deepEqual(r, { values: { stock: { 42: 3, 10432: 5 } }, errors: {} })
})

test("parseFormData: another library's schema gets numbers as array indexes below five digits", async () => {
  const r = await parseFormData(
    foreign((value) => ({ value })),
    formData([["qty.1", "a"], ["qty.10432", "b"], ["10432", "c"]])
  )
  assert.equal(r.values.qty.length, 2)
  assert.equal(r.values.qty[1], "a")
  assert.equal(r.values["10432"], "c")
})

test("parseFormData: parallel arrays sent last row first are whole", async () => {
  const columns = Array.from({ length: 11 }, (_, i) => `c${i}`)
  const schema = s.object(Object.fromEntries(columns.map((c) => [c, s.array(s.string())])))
  const entries = []
  for (let row = 999; row >= 0; row--) {
    for (const c of columns) entries.push([`${c}.${row}`, "x"])
  }
  const r = await parseFormData(schema, formData(entries))
  assert.deepEqual(r.errors, {})
  assert.equal(r.values.c10.length, 1000)
})

test("resolver: a named field beside a numeric key keeps its error", async () => {
  const schema = s.object({
    sizes: s.object({
      42: s.string().min(1, "Size required"),
      note: s.string().min(1, "Note required"),
      label: s.string().min(1, "Label required"),
    }),
  })
  const r = await schemaResolver(schema)(
    { sizes: { 42: "", note: "", label: "" } },
    undefined,
    RESOLVER_OPTIONS
  )
  assert.equal(r.errors.sizes[42].message, "Size required")
  assert.equal(r.errors.sizes.note?.message, "Note required")
  assert.equal(r.errors.sizes.label?.message, "Label required")
  assert.equal(r.errors.root, undefined)
})

test("parseFormData: errors under numeric object keys survive serialization", async () => {
  const declare = (key) =>
    s.object({ stock: s.object({ [key]: s.string().min(1, "Required") }) })
  const padded = await parseFormData(declare("007"), formData([["stock.007", ""]]))
  const wire = JSON.parse(JSON.stringify(padded.errors))
  assert.equal(wire.stock["007"]?.message, "Required")
  const large = await parseFormData(declare("10000000"), formData([["stock.10000000", ""]]))
  assert.equal(large.errors.stock["10000000"].message, "Required")
  assert.ok(JSON.stringify(large.errors).length < 1000)
})

test("resolver: errors nest as arrays for a number segment and as objects for a string one", async () => {
  const resolve = schemaResolver(
    foreign(() => ({
      issues: [
        { message: "Row", path: ["rows", 1, "name"] },
        { message: "Stock", path: ["stock", "42"] },
        { message: "Note", path: ["stock", "note"] },
        { message: "Dotted", path: ["a.b"] },
      ],
    }))
  )
  const { errors } = await resolve({}, undefined, RESOLVER_OPTIONS)
  assert.ok(Array.isArray(errors.rows))
  assert.equal(errors.rows[1].name.message, "Row")
  assert.ok(!Array.isArray(errors.stock))
  assert.equal(errors.stock["42"].message, "Stock")
  assert.equal(errors.stock.note.message, "Note")
  assert.equal(errors.a.b.message, "Dotted")
})

test("parseFormData: rows reach the union option that declares them", async () => {
  const address = s.object({ city: s.string() })
  const row = formData([["address.0.city", "Oslo"]])
  for (const union of [s.union([address, s.array(address)]), s.union([s.array(address), address])]) {
    const r = await parseFormData(s.object({ address: union }), row)
    assert.deepEqual(r, { values: { address: [{ city: "Oslo" }] }, errors: {} })
  }
  const stock = s.union([s.literal("none"), s.object({ 42: s.string() })])
  const r = await parseFormData(s.object({ stock }), formData([["stock.42", "x"]]))
  assert.deepEqual(r, { values: { stock: { 42: "x" } }, errors: {} })
})

test("parseFormData: a field named like an inherited member keeps its value and its error", async () => {
  const schema = s.object({ toString: s.string().min(3, "Too short") })
  const bad = await parseFormData(schema, formData([["toString", "x"]]))
  assert.equal(bad.errors.toString.message, "Too short")
  const good = await parseFormData(schema, formData([["toString", "long"]]))
  assert.deepEqual(good, { values: { toString: "long" }, errors: {} })
})

test("parseFormData: names that cannot nest together fail, and no field is lost silently", async () => {
  const any = foreign((value) => ({ value }))
  const tags = s.object({ tags: s.array(s.string()) })
  const file = new File(["x"], "a.txt")
  for (const [schema, entries] of [
    [any, [["qty.1", "a"], ["qty.note", "b"]]],
    [any, [["a.b", "x"], ["a", "y"]]],
    [any, [["photo", file], ["photo.path", "/etc/passwd"]]],
    [tags, [["tags", "a"], ["tags.0", "b"]]],
  ]) {
    const r = await parseFormData(schema, formData(entries))
    assert.deepEqual(r.values, {}, entries[0][0])
    assert.equal(r.errors.root?.type, "invalid_name", entries[0][0])
  }
  assert.equal(file.path, undefined)
})

test("parseFormData: a beside a.b fails at root with an s schema", async () => {
  const r = await parseFormData(s.object({ a: s.string() }), formData([["a", "x"], ["a.b", "y"]]))
  assert.deepEqual(r.values, {})
  assert.equal(r.errors.root?.type, "invalid_name")
})

test("parseFormData: an undeclared name below a sent field of an s schema fails at root", async () => {
  const schema = s.object({ tags: s.array(s.string()), note: s.string().optional() })
  for (const entries of [
    [["tags", "a"], ["tags.x", "b"]],
    [["tags.0", "a"], ["tags.0.x", "b"]],
    [["note", "a"], ["note.deep.er", "b"]],
  ]) {
    const r = await parseFormData(schema, formData(entries))
    assert.equal(r.errors.root?.type, "invalid_name", entries[1][0])
  }
  const alone = await parseFormData(schema, formData([["tags", "a"], ["extra.x", "b"], ["note.x", "c"]]))
  assert.deepEqual(alone, { values: { tags: ["a"] }, errors: {} })
})

test("parseFormData: an unsafe name is dropped even where the schema declares it", async () => {
  const sent = formData([["name", "a"], ["constructor", "c"]])
  const optional = s.object({ name: s.string(), constructor: s.string().optional() })
  assert.deepEqual(await parseFormData(optional, sent), { values: { name: "a" }, errors: {} })
  const required = await parseFormData(s.object({ constructor: s.string() }), sent)
  assert.deepEqual(required.values, {})
  assert.equal(required.errors.root.message, "Expected string, received undefined")
})

test("parseFormData: another library's schema never sees an unsafe name", async () => {
  const r = await parseFormData(
    foreign((value) => ({ value })),
    formData([["name", "a"], ["__proto__.polluted", "1"], ["a.constructor", "1"]])
  )
  assert.deepEqual(r, { values: { name: "a" }, errors: {} })
  assert.equal({}.polluted, undefined)
})

test("parseFormData: gaps multiplied across nested arrays fail whatever the schema accepts", async () => {
  const accepting = foreign((value) => ({ value }))
  const wide = formData([["rows.0.tags.9999", "x"], ["rows.1.tags.9999", "x"]])
  const r = await parseFormData(accepting, wide)
  assert.deepEqual(r.values, {})
  assert.equal(r.errors.root.type, "too_sparse")
  const one = await parseFormData(accepting, formData([["rows.0.tags.9999", "x"]]))
  assert.equal(one.values.rows[0].tags.length, 10000)
})

test("parseFormData: a name nested deeper than the call stack is stripped", async () => {
  const deep = Array(100_000).fill("a").join(".")
  const r = await parseFormData(s.object({ name: s.string() }), formData([["name", "x"], [deep, "y"]]))
  assert.deepEqual(r, { values: { name: "x" }, errors: {} })
})

test("parseFormData: takes a foreign Standard Schema", async () => {
  const r = await parseFormData(
    foreign((value) => ({ value })),
    formData([["tags", "a"], ["tags", "b"], ["name", "x"]])
  )
  assert.deepEqual(r, { values: { tags: ["a", "b"], name: "x" }, errors: {} })
})

test("regex: a global regex gives the same answer every time", () => {
  const digits = s.string().regex(/^\d+$/g)
  assert.deepEqual([1, 2, 3].map(() => digits.safeParse("12").success), [true, true, true])
  assert.equal(digits.safeParse("x").success, false)
})

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

for (const [name, fn] of tests) {
  try {
    await fn()
    passed++
  } catch (e) {
    failed++
    console.error(`FAIL: ${name}`)
    console.error("  ", e.message)
  }
}

console.log(`\nschema: ${passed}/${passed + failed} passed`)
if (failed) process.exit(1)
