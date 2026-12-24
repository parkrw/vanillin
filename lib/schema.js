/**
 * s — zero-dependency, zod-shaped runtime validation.
 *
 * Deliberately a subset of zod's surface — the part real forms use:
 *
 *   s.string()  s.number()  s.boolean()  s.date()
 *   s.literal(value)  s.enum([...])
 *   s.object(shape)  s.array(element)  s.union([...])
 *   .optional()  .nullable()  (also s.optional(x) / s.nullable(x))
 *   .min() .max() .length() .regex() .email() .url() .int() .positive()
 *   .refine(fn, message)  .transform(fn)   — the escape hatches
 *   s.coerce.string/number/boolean/date    — opt-in coercion
 *   .parse(v)      throws SchemaError on failure
 *   .safeParse(v)  returns { success, data } or { success, error }
 *   schema["~standard"]              Standard Schema v1 (standardschema.dev)
 *   schemaResolver(schema)           the use-form resolver for a schema
 *   parseFormData(schema, formData)  that resolver's answer for a FormData,
 *                                    for a server action
 *
 * schemaResolver and parseFormData take these schemas or any other
 * Standard Schema. Verified once against zod 4.6.7 and valibot 1.6.0 on
 * 2026-12-19. Neither package is a dependency of this repo.
 *
 * Coercion divergences from zod, chosen for data integrity: coerced
 * number/date leave "" / null / undefined un-coerced (an empty input is
 * not zero, and null is not 1970), and coerced number a whitespace-only
 * string too; coerced string leaves null/undefined un-coerced (never
 * "null"). All then fail the type check. Boolean coercion is Boolean(v) —
 * note "false" is truthy, like zod. No coercion takes an array or a file,
 * so a form field sent twice, or a file sent for text, never passes as a
 * value.
 *
 * Out of scope (deliberate, do not add piecemeal): intersections,
 * discriminated unions, recursive/lazy schemas, branded types, codecs,
 * async refinements, .catch(), error maps. A small correct subset beats
 * a large half-right one. There is also no static type inference — this
 * repo is JSDoc-typed JSX, not TypeScript, so this is runtime validation
 * only; nothing here corresponds to zod's `z.infer<>`.
 *
 * Issues are { path, code, message } with *dotted string* paths
 * ("items.0.name"), matching the resolver contract documented in
 * lib/use-form.js. schemaResolver(schema) adapts a schema to that
 * contract: async (values, context, options) => { values, errors },
 * errors nested by dotted path, each leaf { type, message }. This file
 * stays standalone by design — no imports — so it is usable outside the
 * form layer, and use-form keeps working with any third-party resolver.
 *
 * Coercion is opt-in, never implicit: s.number() rejects the string
 * "42" from an <input>.
 */

/* ================================================================== */
/*  Issue helpers                                                      */
/* ================================================================== */

/** An array index as a key: "0" and "42", never "007" or an unsafe integer. */
const INDEX_RE = /^(0|[1-9]\d{0,14})$/

/**
 * A dotted path's keys, with each array index as a number. `trail` is what
 * schema._at answered for those keys; without one, every key written like an
 * index counts as one.
 */
function toSegments(keys, trail) {
  return keys.map((k, i) =>
    INDEX_RE.test(k) && !(trail?.[i] instanceof ObjectSchema) ? Number(k) : k
  )
}

/** A value no coercion may turn into a string, number or boolean. */
function isUncoercible(v) {
  return Array.isArray(v) || v instanceof Blob
}

/** Sentinel returned by _base when the type check failed. */
const INVALID = Symbol("invalid")

function joinPath(path, key) {
  return path ? `${path}.${key}` : String(key)
}

function typeNameOf(v) {
  if (v === null) return "null"
  if (Array.isArray(v)) return "array"
  if (v instanceof Date) return "date"
  return typeof v
}

/** Accept a custom message as a string or { message }, else fall back. */
function messageOf(message, fallback) {
  if (typeof message === "string") return message
  if (message && typeof message.message === "string") return message.message
  return fallback
}

export class SchemaError extends Error {
  constructor(issues) {
    super(
      issues
        .map((i) => (i.path ? `${i.path}: ${i.message}` : i.message))
        .join("; ")
    )
    this.name = "SchemaError"
    this.issues = issues
  }
}

/* ================================================================== */
/*  Base schema — parse / safeParse                                    */
/* ================================================================== */

class Schema {
  /**
   * Subclasses implement _parse(value, path, issues) => parsedValue,
   * pushing { path, code, message } issues on failure.
   */
  safeParse(data) {
    const issues = []
    const value = this._parse(data, "", issues)
    if (issues.length) return { success: false, error: new SchemaError(issues) }
    return { success: true, data: value }
  }

  parse(data) {
    const result = this.safeParse(data)
    if (!result.success) throw result.error
    return result.data
  }

  get "~standard"() {
    return {
      version: 1,
      vendor: "vanillin",
      validate: (value) => {
        const result = this.safeParse(value)
        if (result.success) return { value: result.data }
        return {
          issues: result.error.issues.map(({ path, code, message }) => {
            const keys = path ? path.split(".") : []
            return { message, code, path: toSegments(keys, this._at(keys)) }
          }),
        }
      },
    }
  }

  /**
   * The schemas a dotted path's keys pass through, wrappers removed: the
   * container of each key, then the schema the path lands on. Null when the
   * path leaves the shape.
   */
  _at(keys) {
    if (this._inner) return this._inner._at(keys)
    return keys.length ? null : [this]
  }

  optional() {
    return new WrappedSchema(this, "undefined")
  }

  nullable() {
    return new WrappedSchema(this, "null")
  }

  /**
   * Custom sync predicate; fn(value) falsy => a "custom" issue. message
   * is a string or { message, path } — path is a dotted string relative
   * to this schema, for targeting a sibling field (password confirm).
   */
  refine(fn, message) {
    return new RefinedSchema(this, fn, message)
  }

  /** Map the parsed value. Runs only when validation passed; the result
   *  is not re-validated. */
  transform(fn) {
    return new TransformedSchema(this, fn)
  }
}

/* ================================================================== */
/*  Primitives                                                         */
/* ================================================================== */

/**
 * Shared base for types that carry chainable refinement checks. Each
 * check is (value) => null | { code, message }; the first failure per
 * value is reported. Chaining is immutable — every refinement returns
 * a new schema via _clone.
 */
class CheckedSchema extends Schema {
  constructor(checks = []) {
    super()
    this._checks = checks
  }

  _with(check) {
    return this._clone(this._checks.concat(check))
  }

  _parse(value, path, issues) {
    const v = this._base(value, path, issues)
    if (v === INVALID) return value
    for (const check of this._checks) {
      const failed = check(v)
      if (failed) {
        issues.push({ path, code: failed.code, message: failed.message })
        return v
      }
    }
    return v
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@][^\s@.]*\.[^\s@]+$/

// `URL.canParse` shipped in Safari 17 and Node 18.17. Calling it bare makes the
// *validator* throw on anything older, so a bad URL crashes the form instead of
// failing its check — the one thing a validator must never do.
const canParseUrl =
  typeof URL !== "undefined" && typeof URL.canParse === "function"
    ? (value) => URL.canParse(value)
    : (value) => {
        try {
          new URL(value)
          return true
        } catch {
          return false
        }
      }

class StringSchema extends CheckedSchema {
  constructor(checks = [], coerce = false) {
    super(checks)
    this._coerce = coerce
  }

  _clone(checks) {
    return new StringSchema(checks, this._coerce)
  }

  _base(value, path, issues) {
    if (this._coerce && value != null && !isUncoercible(value)) value = String(value)
    if (typeof value !== "string") {
      issues.push({
        path,
        code: "invalid_type",
        message: `Expected string, received ${typeNameOf(value)}`,
      })
      return INVALID
    }
    return value
  }

  min(n, message) {
    return this._with((v) =>
      v.length >= n
        ? null
        : {
            code: "too_small",
            message: messageOf(message, `Must be at least ${n} character${n === 1 ? "" : "s"}`),
          }
    )
  }

  max(n, message) {
    return this._with((v) =>
      v.length <= n
        ? null
        : {
            code: "too_big",
            message: messageOf(message, `Must be at most ${n} character${n === 1 ? "" : "s"}`),
          }
    )
  }

  length(n, message) {
    return this._with((v) =>
      v.length === n
        ? null
        : {
            code: "invalid_length",
            message: messageOf(message, `Must be exactly ${n} character${n === 1 ? "" : "s"}`),
          }
    )
  }

  regex(re, message) {
    return this._with((v) =>
      v.search(re) >= 0
        ? null
        : { code: "invalid_string", message: messageOf(message, "Invalid format") }
    )
  }

  email(message) {
    return this._with((v) =>
      EMAIL_RE.test(v)
        ? null
        : { code: "invalid_string", message: messageOf(message, "Invalid email") }
    )
  }

  url(message) {
    return this._with((v) =>
      canParseUrl(v)
        ? null
        : { code: "invalid_string", message: messageOf(message, "Invalid URL") }
    )
  }
}

class NumberSchema extends CheckedSchema {
  constructor(checks = [], coerce = false) {
    super(checks)
    this._coerce = coerce
  }

  _clone(checks) {
    return new NumberSchema(checks, this._coerce)
  }

  _base(value, path, issues) {
    // Coercion deliberately skips a blank string and null: Number("  ") === 0
    // and Number(null) === 0 would turn an empty input into a valid zero.
    if (
      this._coerce &&
      value != null &&
      typeof value !== "number" &&
      !(typeof value === "string" && value.trim() === "") &&
      !isUncoercible(value)
    ) {
      value = Number(value)
    }
    if (typeof value !== "number") {
      issues.push({
        path,
        code: "invalid_type",
        message: `Expected number, received ${typeNameOf(value)}`,
      })
      return INVALID
    }
    if (!Number.isFinite(value)) {
      issues.push({
        path,
        code: "invalid_type",
        message: "Expected a finite number",
      })
      return INVALID
    }
    return value
  }

  min(n, message) {
    return this._with((v) =>
      v >= n
        ? null
        : { code: "too_small", message: messageOf(message, `Must be at least ${n}`) }
    )
  }

  max(n, message) {
    return this._with((v) =>
      v <= n
        ? null
        : { code: "too_big", message: messageOf(message, `Must be at most ${n}`) }
    )
  }

  int(message) {
    return this._with((v) =>
      Number.isInteger(v)
        ? null
        : { code: "not_integer", message: messageOf(message, "Must be an integer") }
    )
  }

  positive(message) {
    return this._with((v) =>
      v > 0
        ? null
        : { code: "too_small", message: messageOf(message, "Must be positive") }
    )
  }
}

class BooleanSchema extends CheckedSchema {
  constructor(checks = [], coerce = false) {
    super(checks)
    this._coerce = coerce
  }

  _clone(checks) {
    return new BooleanSchema(checks, this._coerce)
  }

  _base(value, path, issues) {
    if (this._coerce && !isUncoercible(value)) value = Boolean(value)
    if (typeof value !== "boolean") {
      issues.push({
        path,
        code: "invalid_type",
        message: `Expected boolean, received ${typeNameOf(value)}`,
      })
      return INVALID
    }
    return value
  }
}

class DateSchema extends CheckedSchema {
  constructor(checks = [], coerce = false) {
    super(checks)
    this._coerce = coerce
  }

  _clone(checks) {
    return new DateSchema(checks, this._coerce)
  }

  _base(value, path, issues) {
    // Skips "" and null: new Date(null) is 1970 and new Date("") is
    // invalid — neither is what an empty input means.
    if (
      this._coerce &&
      value != null &&
      value !== "" &&
      !(value instanceof Date) &&
      (typeof value === "string" || typeof value === "number")
    ) {
      value = new Date(value)
    }
    if (!(value instanceof Date)) {
      issues.push({
        path,
        code: "invalid_type",
        message: `Expected date, received ${typeNameOf(value)}`,
      })
      return INVALID
    }
    if (Number.isNaN(value.getTime())) {
      issues.push({ path, code: "invalid_date", message: "Invalid date" })
      return INVALID
    }
    return value
  }

  min(d, message) {
    return this._with((v) =>
      v.getTime() >= d.getTime()
        ? null
        : { code: "too_small", message: messageOf(message, `Must be on or after ${d.toISOString()}`) }
    )
  }

  max(d, message) {
    return this._with((v) =>
      v.getTime() <= d.getTime()
        ? null
        : { code: "too_big", message: messageOf(message, `Must be on or before ${d.toISOString()}`) }
    )
  }
}

class LiteralSchema extends Schema {
  constructor(expected) {
    super()
    this._expected = expected
  }

  _parse(value, path, issues) {
    if (value !== this._expected) {
      issues.push({
        path,
        code: "invalid_literal",
        message: `Expected ${JSON.stringify(this._expected)}`,
      })
    }
    return value
  }
}

class EnumSchema extends Schema {
  constructor(values) {
    super()
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error("s.enum requires a non-empty array of values")
    }
    this._values = values
  }

  _parse(value, path, issues) {
    if (!this._values.includes(value)) {
      issues.push({
        path,
        code: "invalid_enum_value",
        message: `Expected one of: ${this._values.join(", ")}`,
      })
    }
    return value
  }
}

/* ================================================================== */
/*  Composites                                                         */
/* ================================================================== */

/** optional()/nullable() wrapper — passes the sentinel value through. */
class WrappedSchema extends Schema {
  constructor(inner, kind) {
    super()
    this._inner = inner
    this._kind = kind
  }

  _parse(value, path, issues) {
    if (value === undefined && this._kind === "undefined") return value
    if (value === null && this._kind === "null") return value
    return this._inner._parse(value, path, issues)
  }
}

class ObjectSchema extends Schema {
  constructor(shape) {
    super()
    if (shape == null || typeof shape !== "object" || Array.isArray(shape)) {
      throw new Error("s.object requires a shape object")
    }
    this._shape = shape
  }

  _parse(value, path, issues) {
    if (
      value === null ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      value instanceof Date
    ) {
      issues.push({
        path,
        code: "invalid_type",
        message: `Expected object, received ${typeNameOf(value)}`,
      })
      return value
    }
    // Unknown keys are stripped (zod's default).
    const out = {}
    for (const key of Object.keys(this._shape)) {
      const own = Object.hasOwn(value, key)
      const parsed = this._shape[key]._parse(own ? value[key] : undefined, joinPath(path, key), issues)
      if (parsed !== undefined || own) out[key] = parsed
    }
    return out
  }

  _at([key, ...rest]) {
    if (key === undefined) return [this]
    const below = Object.hasOwn(this._shape, key) ? this._shape[key]._at(rest) : null
    return below && [this, ...below]
  }
}

class ArraySchema extends CheckedSchema {
  constructor(element, checks = []) {
    super(checks)
    if (!(element instanceof Schema)) {
      throw new Error("s.array requires an element schema")
    }
    this._element = element
  }

  _clone(checks) {
    return new ArraySchema(this._element, checks)
  }

  _parse(value, path, issues) {
    if (!Array.isArray(value)) {
      issues.push({
        path,
        code: "invalid_type",
        message: `Expected array, received ${typeNameOf(value)}`,
      })
      return value
    }
    for (const check of this._checks) {
      const failed = check(value)
      if (failed) {
        issues.push({ path, code: failed.code, message: failed.message })
        break
      }
    }
    // Array.from visits a hole as undefined; map would skip it unvalidated.
    return Array.from(value, (item, i) =>
      this._element._parse(item, joinPath(path, i), issues)
    )
  }

  _at([key, ...rest]) {
    if (key === undefined) return [this]
    const below = INDEX_RE.test(key) ? this._element._at(rest) : null
    return below && [this, ...below]
  }

  min(n, message) {
    return this._with((v) =>
      v.length >= n
        ? null
        : {
            code: "too_small",
            message: messageOf(message, `Must contain at least ${n} item${n === 1 ? "" : "s"}`),
          }
    )
  }

  max(n, message) {
    return this._with((v) =>
      v.length <= n
        ? null
        : {
            code: "too_big",
            message: messageOf(message, `Must contain at most ${n} item${n === 1 ? "" : "s"}`),
          }
    )
  }

  length(n, message) {
    return this._with((v) =>
      v.length === n
        ? null
        : {
            code: "invalid_length",
            message: messageOf(message, `Must contain exactly ${n} item${n === 1 ? "" : "s"}`),
          }
    )
  }
}

class UnionSchema extends Schema {
  constructor(options) {
    super()
    if (!Array.isArray(options) || options.length === 0) {
      throw new Error("s.union requires a non-empty array of schemas")
    }
    this._options = options
  }

  _parse(value, path, issues) {
    for (const option of this._options) {
      const scratch = []
      const parsed = option._parse(value, path, scratch)
      if (scratch.length === 0) return parsed
    }
    issues.push({ path, code: "invalid_union", message: "Invalid input" })
    return value
  }

  _at(keys) {
    for (const option of this._options) {
      const found = option._at(keys)
      if (found) return found
    }
    return null
  }
}

/* ================================================================== */
/*  Effects — refine / transform                                       */
/* ================================================================== */

class RefinedSchema extends Schema {
  constructor(inner, fn, message) {
    super()
    this._inner = inner
    this._fn = fn
    this._message = message
  }

  _parse(value, path, issues) {
    const before = issues.length
    const parsed = this._inner._parse(value, path, issues)
    if (issues.length > before) return parsed
    if (!this._fn(parsed)) {
      const at =
        this._message && typeof this._message.path === "string"
          ? joinPath(path, this._message.path)
          : path
      issues.push({
        path: at,
        code: "custom",
        message: messageOf(this._message, "Invalid value"),
      })
    }
    return parsed
  }
}

class TransformedSchema extends Schema {
  constructor(inner, fn) {
    super()
    this._inner = inner
    this._fn = fn
  }

  _parse(value, path, issues) {
    const before = issues.length
    const parsed = this._inner._parse(value, path, issues)
    if (issues.length > before) return parsed
    return this._fn(parsed)
  }
}

/* ================================================================== */
/*  Public namespace                                                   */
/* ================================================================== */

export const s = {
  string: () => new StringSchema(),
  number: () => new NumberSchema(),
  boolean: () => new BooleanSchema(),
  date: () => new DateSchema(),
  literal: (value) => new LiteralSchema(value),
  enum: (values) => new EnumSchema(values),
  object: (shape) => new ObjectSchema(shape),
  array: (element) => new ArraySchema(element),
  union: (options) => new UnionSchema(options),
  optional: (schema) => schema.optional(),
  nullable: (schema) => schema.nullable(),
  coerce: {
    string: () => new StringSchema([], true),
    number: () => new NumberSchema([], true),
    boolean: () => new BooleanSchema([], true),
    date: () => new DateSchema([], true),
  },
}

/* ================================================================== */
/*  schemaResolver — adapter for the use-form resolver contract        */
/* ================================================================== */

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"])
const MAX_GAPS = 10_000

/**
 * Nest a value at a list of segments, mirroring how use-form reads errors
 * back with getByPath ("items.0.name" => errors.items[0].name). A number
 * segment is an array index and a string one a field, so a numeric field
 * ("stock.42") nests in an object. First value per path wins (criteriaMode
 * "firstError"); an occupied leaf is never overwritten.
 *
 * FormData names, and a foreign validator's issue paths, come from the
 * request. A path through __proto__, constructor or prototype would
 * write to Object.prototype, and a named key on an array to its length,
 * so both are refused: the value is not written and the answer is false.
 * So is a path through a text value or an uploaded file. An inherited name
 * ("toString") counts as free, or its error would vanish.
 *
 * With form, an occupied leaf is refused too, form.gaps counts the array
 * indexes missing so far, and a write that takes it past MAX_GAPS is
 * refused before the array grows.
 */
function setAtPath(target, segments, value, form) {
  if (segments.some((k) => UNSAFE_KEYS.has(k))) return false
  let cur = target
  for (let i = 0; i < segments.length; i++) {
    const k = segments[i]
    if (Array.isArray(cur)) {
      if (typeof k !== "number") return false
      if (form && !Object.hasOwn(cur, k)) {
        form.gaps += k < cur.length ? -1 : k - cur.length
        if (form.gaps > MAX_GAPS) return false
      }
    }
    const held = Object.hasOwn(cur, k) ? cur[k] : null
    if (i === segments.length - 1) {
      if (held == null) cur[k] = value
      else if (form) return false
    } else {
      if (held == null) cur[k] = typeof segments[i + 1] === "number" ? [] : {}
      else if (typeof held !== "object" || held instanceof Blob) return false
      cur = cur[k]
    }
  }
  return true
}

/**
 * `process` does not exist in a browser with no bundler, and a validator
 * must not throw there, so the whole check sits in a try.
 */
function warnUnknownNames(schema, names, warned) {
  try {
    if (process.env.NODE_ENV !== "production") {
      for (const name of names) {
        if (warned.has(name) || schema._at(name.split("."))) continue
        warned.add(name)
        console.warn(
          `schemaResolver: "${name}" is registered but the schema has no such field; its value never reaches onValid.`
        )
      }
    }
  } catch {}
}

/**
 * Adapt a schema to the resolver contract in lib/use-form.js:
 *   async (values, context, options) => { values, errors }
 * On success, values is the parsed (possibly transformed/coerced)
 * output. On failure, values is {} and errors carries { type, message }
 * leaves at each issue's dotted path. Issues with an empty path (a
 * failed object-level refine without { path }) land under "root", as
 * does one whose path setAtPath refuses.
 */
export function schemaResolver(schema) {
  const standard = schema?.["~standard"]
  if (typeof standard?.validate !== "function") {
    throw new Error("schemaResolver requires an s.* schema or another Standard Schema")
  }
  const warned = new Set()
  return async (values, _context, options) => {
    if (schema instanceof Schema) {
      warnUnknownNames(schema, options?.names ?? [], warned)
    }
    const result = await standard.validate(values)
    if (!result.issues) return { values: result.value, errors: {} }
    // A failure that names no issue must still block the submit.
    const issues = result.issues.length
      ? result.issues
      : [{ message: "Invalid input" }]
    const errors = {}
    for (const issue of issues) {
      const path = (issue.path ?? []).flatMap((seg) => {
        const key = seg !== null && typeof seg === "object" ? seg.key : seg
        return typeof key === "number" ? key : String(key).split(".")
      })
      const error = { type: issue.code ?? "custom", message: issue.message }
      if (!setAtPath(errors, path.length ? path : ["root"], error)) {
        setAtPath(errors, ["root"], error)
      }
    }
    return { values: {}, errors }
  }
}

/**
 * The resolver's { values, errors } for a FormData, for a server action
 * whose state feeds <Form action>. Dotted names nest as use-form's do.
 * A field the schema declares as an array takes every value sent under
 * its name; in a union, the first option that has the field decides.
 * Any other name sent more than once also arrives as an array, so the
 * schema rejects it where FormData.get would pick one. A name an s.*
 * schema does not declare is skipped, since validation would strip it,
 * unless the deepest name it nests under was sent too.
 * Each missing index costs a validation, and nested arrays multiply them
 * from a few short names, so a request missing too many fails unread.
 */
export async function parseFormData(schema, formData) {
  const resolve = schemaResolver(schema)
  // One pass: getAll scans every entry, so calling it per name is quadratic.
  const sent = new Map()
  for (const [name, value] of formData) {
    if (sent.has(name)) sent.get(name).push(value)
    else sent.set(name, [value])
  }
  const values = {}
  const form = { gaps: 0 }
  const conflict = { type: "invalid_name", message: "Two form fields have conflicting names" }
  // Rows in index order, so form.gaps never counts one that is still to come.
  const { compare } = new Intl.Collator("en", { numeric: true })
  for (const [name, all] of [...sent].sort(([a], [b]) => compare(a, b))) {
    const keys = name.split(".")
    if (keys.some((k) => UNSAFE_KEYS.has(k))) continue
    const trail = schema instanceof Schema ? schema._at(keys) : undefined
    if (trail === null) {
      let declared = 1
      while (schema._at(keys.slice(0, declared))) declared++
      if (declared > 1 && sent.has(keys.slice(0, declared - 1).join("."))) {
        return { values: {}, errors: { root: conflict } }
      }
      continue
    }
    const segments = toSegments(keys, trail)
    // An index this large makes a sparse array that every check walks.
    if (segments.some((k, i) => i > 0 && typeof k === "number" && k > 9999)) continue
    const isList = trail?.[keys.length] instanceof ArraySchema
    if (!setAtPath(values, segments, isList || all.length > 1 ? all : all[0], form)) {
      const error =
        form.gaps > MAX_GAPS
          ? { type: "too_sparse", message: "Too many missing array items" }
          : conflict
      return { values: {}, errors: { root: error } }
    }
  }
  return resolve(values)
}
