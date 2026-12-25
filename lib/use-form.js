import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useInsertionEffect,
  useRef,
  useState,
} from "react"

/**
 * Zero-dep form engine shaped like react-hook-form. Mirrors the RHF
 * surface consumers actually reach for:
 *
 *   useForm         main hook — defaultValues, mode, reValidateMode, resolver
 *   register        uncontrolled binding — { name, ref, onChange, onBlur }
 *   handleSubmit    (onValid, onInvalid?) => event handler
 *   watch           subscribe to field value changes (triggers re-render)
 *   getValues       read values without subscribing
 *   setValue        imperatively set a field value
 *   reset           restore form to default values
 *   setError        manually set a field error
 *   clearErrors     clear one, some, or all errors
 *   trigger         run validation without submitting
 *   formState       { errors, isDirty, dirtyFields, touchedFields,
 *                     isSubmitting, isSubmitted, isValid, submitCount }
 *   control         pass to Controller / useFieldArray / FormProvider
 *   Controller      controlled-component escape hatch (for components
 *                   that own their state, e.g. our Select, Combobox,
 *                   Calendar, Checkbox — all useControllableState-based)
 *   FormProvider    context provider wrapping a form
 *   useFormContext  read form methods from context
 *   useFieldArray   dynamic arrays — append, prepend, remove, insert,
 *                   swap, move, update, replace
 *
 * Resolver contract: async (values, context, options) => { values, errors }
 *   options = { fields, names, criteriaMode, shouldUseNativeValidation }
 *   errors keyed by dotted path, each { type, message }.
 *   Compatible with @hookform/resolvers — verified once against
 *   @hookform/resolvers 5.5.3 + zod 4.4.3 on 2026-07-26. Neither
 *   package is a dependency of this repo.
 *
 * Performance property: register is uncontrolled — typing in one field
 * does NOT re-render siblings. Values are stored in a mutable ref, not
 * React state. Only watch and formState access trigger re-renders, and
 * only for the slices actually read (proxy-tracked for formState).
 *
 * Out of scope (deliberate divergences from RHF):
 *   shouldUnregister, criteriaMode "all", setFocus,
 *   getFieldState subscriptions, delayError, devtools, native validation.
 *
 * getByPath is exported for reuse. setByPath and unsetByPath are internal
 * to the kit: any release may rename or remove them.
 */

/* ================================================================== */
/*  Path helpers — dotted-path get / set / unset for nested objects     */
/* ================================================================== */

/**
 * Read a value at a dotted path.
 *   getByPath({ a: { b: [1, 2] } }, "a.b.1") => 2
 */
export function getByPath(obj, path) {
  if (obj == null) return undefined
  if (!path) return obj
  const keys = path.split(".")
  let cur = obj
  for (const k of keys) {
    if (cur == null) return undefined
    cur = cur[k]
  }
  return cur
}

/**
 * Set a value at a dotted path (mutates `obj` in place).
 * Creates intermediate objects or arrays depending on whether the next
 * segment is numeric.
 *   const o = {}; setByPath(o, "a.0.b", 1) => o = { a: [{ b: 1 }] }
 */
export function setByPath(obj, path, value) {
  if (!path || obj == null) return
  const keys = path.split(".")
  let cur = obj
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i]
    if (cur[k] == null || typeof cur[k] !== "object") {
      cur[k] = /^\d+$/.test(keys[i + 1]) ? [] : {}
    }
    cur = cur[k]
  }
  cur[keys[keys.length - 1]] = value
}

/**
 * Like setByPath, but every plain object and array on the way to the value is
 * replaced by a copy; only `obj` itself is written to. Whoever holds one of
 * them, a submit in flight or the caller that set it, keeps what it had. A
 * class instance cannot be rebuilt from its keys and is written in place.
 */
function replaceByPath(obj, path, value) {
  const at = path.lastIndexOf(".")
  if (at < 0) {
    obj[path] = value
    return
  }
  const parent = getByPath(obj, path.slice(0, at))
  const key = path.slice(at + 1)
  let next = parent
  if (parent == null || typeof parent !== "object") next = /^\d+$/.test(key) ? [] : {}
  else if (Array.isArray(parent)) next = parent.slice()
  else if (isKeyedObject(parent)) next = { ...parent }
  next[key] = value
  replaceByPath(obj, path.slice(0, at), next)
}

/**
 * Delete a value at a dotted path (mutates). Prunes empty ancestors so
 * `unsetByPath({ a: { b: 1 } }, "a.b")` leaves `{}`, not `{ a: {} }`.
 */
export function unsetByPath(obj, path) {
  if (!path || obj == null) return
  const keys = path.split(".")
  const stack = [obj]
  let cur = obj
  for (let i = 0; i < keys.length - 1; i++) {
    if (cur[keys[i]] == null || typeof cur[keys[i]] !== "object") return
    cur = cur[keys[i]]
    stack.push(cur)
  }
  delete cur[keys[keys.length - 1]]
  // Prune empty ancestors
  for (let i = keys.length - 2; i >= 0; i--) {
    const child = stack[i][keys[i]]
    if (child && typeof child === "object" && Object.keys(child).length === 0) {
      delete stack[i][keys[i]]
    } else break
  }
}

/* ================================================================== */
/*  Internal utilities                                                 */
/* ================================================================== */

/**
 * True for values whose own enumerable keys describe them completely: plain
 * objects, null-prototype objects and arrays. A Date, Map, Set, File or class
 * instance has no such keys, so comparing two of them key-wise calls every
 * pair equal.
 */
function isKeyedObject(v) {
  if (Array.isArray(v)) return true
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

function deepClone(v) {
  if (v == null || typeof v !== "object") return v
  if (v instanceof Date) return new Date(v)
  if (v instanceof RegExp) return new RegExp(v.source, v.flags)
  if (v instanceof Set) return new Set([...v].map(deepClone))
  if (v instanceof Map)
    return new Map([...v].map(([k, val]) => [deepClone(k), deepClone(val)]))
  // A File, Blob or class instance cannot be rebuilt from its keys — copying
  // one key-wise hands the form an empty object, which then never matches the
  // live value and reports the field permanently dirty. Share the reference.
  if (!isKeyedObject(v)) return v
  // An array's named keys count too: a list's own error is errors.rows.root.
  const out = Array.isArray(v) ? new Array(v.length) : {}
  for (const k of Object.keys(v)) out[k] = deepClone(v[k])
  return out
}

function deepEqual(a, b) {
  if (Object.is(a, b)) return true
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object")
    return false
  if (a instanceof Date || b instanceof Date)
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
  if (a instanceof RegExp || b instanceof RegExp)
    return (
      a instanceof RegExp &&
      b instanceof RegExp &&
      a.source === b.source &&
      a.flags === b.flags
    )
  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set && b instanceof Set) || a.size !== b.size)
      return false
    // Members may be objects, so match them by value rather than by has().
    const rest = [...b]
    for (const v of a) {
      const i = rest.findIndex((w) => deepEqual(v, w))
      if (i === -1) return false
      rest.splice(i, 1)
    }
    return true
  }
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map && b instanceof Map) || a.size !== b.size)
      return false
    for (const [k, v] of a) {
      if (!b.has(k) || !deepEqual(v, b.get(k))) return false
    }
    return true
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false
  // Object.is already said no and neither side is described by its keys.
  if (!isKeyedObject(a) || !isKeyedObject(b)) return false
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  return ka.every((k) => deepEqual(a[k], b[k]))
}

/** Whether a change at one path can change what is read at the other. */
function overlaps(a, b) {
  return a === b || a.startsWith(`${b}.`) || b.startsWith(`${a}.`)
}

/** True when the errors object contains no leaf error nodes. */
function isEmptyErrors(errors) {
  if (!errors || typeof errors !== "object") return true
  for (const key of Object.keys(errors)) {
    const val = errors[key]
    if (val != null && typeof val === "object") {
      if ("type" in val && "message" in val) return false
      if (!isEmptyErrors(val)) return false
    }
  }
  return true
}

function snapshotState(s) {
  return {
    errors: deepClone(s.errors),
    isDirty: s.isDirty,
    dirtyFields: deepClone(s.dirtyFields),
    touchedFields: deepClone(s.touchedFields),
    isSubmitting: s.isSubmitting,
    isSubmitted: s.isSubmitted,
    isValid: s.isValid,
    submitCount: s.submitCount,
  }
}

/* ================================================================== */
/*  createFormControl — the engine behind useForm                      */
/* ================================================================== */

/**
 * The engine behind `useForm`, with no React attached. Exported so the parts
 * that need no renderer — dirty tracking, validation, the async-validation
 * tokens — can be driven directly from a test.
 */
export function createFormControl(opts = {}) {
  const {
    defaultValues: rawDefaults = {},
    mode = "onSubmit",
    reValidateMode = "onChange",
    resolver,
    context,
  } = opts

  /* ── mutable internal stores (never React state) ───────────── */

  const _defaultValues = deepClone(rawDefaults)
  const _values = deepClone(rawDefaults)
  const _fields = {} // { [name]: { _ref, _options } }
  // True at `${name}.` where setValue left no value: the empty last key lets a
  // registered group and a field inside it each hold a mark.
  const _clearedFields = {}
  const _formState = {
    errors: {},
    isDirty: false,
    dirtyFields: {},
    touchedFields: {},
    isSubmitting: false,
    isSubmitted: false,
    // An untouched form has not been validated, so it is not known to be
    // valid. Starting at true leaves `disabled={!isValid}` enabled on an
    // empty required form.
    isValid: false,
    submitCount: 0,
  }

  /* ── subscription channels ─────────────────────────────────── */

  const _valueListeners = new Set()
  const _stateListeners = new Set()
  const _notifyValues = (name) => _valueListeners.forEach((fn) => fn(name))
  const _notifyState = () => _stateListeners.forEach((fn) => fn())

  /* ── DOM ref helpers ───────────────────────────────────────── */

  function _getRefValue(ref, options = {}) {
    if (!ref) return undefined
    if (ref.type === "checkbox") return ref.checked
    if (ref.type === "file") return ref.files
    if (ref.type === "select-multiple")
      return [...ref.selectedOptions].map((o) =>
        options.valueAsNumber ? Number(o.value) : o.value
      )
    if (options.valueAsNumber)
      return Number.isFinite(ref.valueAsNumber)
        ? ref.valueAsNumber
        : /^\s*$/.test(ref.value)
          ? NaN
          : Number(ref.value)
    if (options.valueAsDate) return ref.valueAsDate
    return ref.value
  }

  function _setRefValue(ref, value, options = {}) {
    if (!ref) return
    if (ref.type === "checkbox") ref.checked = !!value
    else if (ref.type === "radio")
      ref.checked = value != null && ref.value === String(value)
    else if (ref.type === "file") {
      // Setting value to "" empties the list in place, and a submit may hold it.
      ref.files = value instanceof FileList ? value : new DataTransfer().files
    } else if (ref.type === "select-multiple") {
      const picked = [value ?? []].flat().map(String)
      for (const o of ref.options) o.selected = picked.includes(o.value)
    } else if (
      options.valueAsDate &&
      value instanceof Date &&
      /^(date|month|week|time)$/.test(ref.type)
    )
      ref.valueAsDate = value
    else ref.value = value ?? ""
  }

  function _setFieldValue(field, value) {
    for (const ref of field._radios?.size ? field._radios : [field._ref])
      _setRefValue(ref, value, field._options)
  }

  /* ── dirty tracking ────────────────────────────────────────── */

  function _updateDirty(name) {
    const cur = getByPath(_values, name)
    const def = getByPath(_defaultValues, name)
    if (!deepEqual(cur, def)) setByPath(_formState.dirtyFields, name, true)
    else unsetByPath(_formState.dirtyFields, name)
    _formState.isDirty = !deepEqual(_values, _defaultValues)
  }

  /* ── validation-mode predicates ────────────────────────────── */

  function _shouldValidateOnChange(name) {
    if (_formState.isSubmitted) return reValidateMode === "onChange"
    if (mode === "onChange" || mode === "all") return true
    if (mode === "onTouched" && getByPath(_formState.touchedFields, name))
      return true
    return false
  }

  function _shouldValidateOnBlur(name) {
    if (_formState.isSubmitted) return reValidateMode === "onBlur"
    return mode === "onBlur" || mode === "all" || mode === "onTouched"
  }

  /* ── read latest values off every registered DOM ref ────────── */

  function _readField(field) {
    // Controller manages its own value
    if (field._controlled || !field._ref?.nodeName) return undefined
    const ref =
      field._ref.type === "radio"
        ? [...(field._radios ?? [field._ref])].find((r) => r.checked)
        : field._ref
    return _getRefValue(ref, field._options)
  }

  function _readValuesFromDOM() {
    for (const [name, field] of Object.entries(_fields)) {
      const val = _readField(field)
      if (val !== undefined) replaceByPath(_values, name, val)
    }
  }

  /* ── validation engine ─────────────────────────────────────── */

  async function _runResolver() {
    if (!resolver) return null
    return resolver(deepClone(_values), context, {
      criteriaMode: "firstError",
      fields: _fields,
      names: Object.keys(_fields),
      shouldUseNativeValidation: false,
    })
  }

  /*
   * Async validation overlaps: two keystrokes on one field, or a slow run for
   * one field landing after a fast run for another. Every run takes a token
   * and drops its answer when a newer run has started since. The resolver
   * replaces the whole errors object, so its token is form-wide; built-in
   * rules write a single field, so theirs is per name and also expires when a
   * form-wide run clears errors.
   */
  let _resolverSeq = 0
  let _formGen = 0
  // The newest run in flight per field name, and under "" the form-wide one.
  const _running = new Map()
  function _track(key, run) {
    _running.set(key, run)
    const done = () => _running.get(key) === run && _running.delete(key)
    run.then(done, done)
    return run
  }
  const _fieldSeq = new Map()
  // Each field's last run to answer; a field whose _fieldSeq is ahead of this
  // has a run still in flight.
  const _fieldLanded = new Map()
  // reset() replaces the values a submit in flight was judging, so that
  // submit must not hand them to onValid or onInvalid.
  let _resetGen = 0
  // A silent validity check (_settleValid) is superseded by any validation or
  // check that starts after it.
  let _checkSeq = 0

  /**
   * Run the resolver and write its answer, unless a run started after it —
   * submit, trigger, typing or reset alike — has since taken the token. The
   * caller gets its own answer either way, so a submit overtaken by a newer
   * run still decides on what it validated.
   */
  async function _applyResolver() {
    const seq = ++_resolverSeq
    _checkSeq++
    const result = await _track("", _runResolver())
    if (seq !== _resolverSeq) return { applied: false, result }
    _formState.errors = result.errors || {}
    _formState.isValid = isEmptyErrors(_formState.errors)
    return { applied: true, result }
  }

  /** A rule given as a bare limit or as { value, message }: [limit, message]. */
  function _ruleOf(rule, fallback) {
    return typeof rule === "object" && "value" in rule
      ? [rule.value, rule.message]
      : [rule, fallback(rule)]
  }

  /**
   * A date, or the text a date, month, week, time or datetime-local input
   * holds, as the timestamp its valueAsDate would have: in UTC, a week at its
   * Monday, a time on 1 January 1970.
   */
  function _timeOf(v) {
    if (typeof v !== "string") return Number(v)
    const week = /^(\d{4})-W(\d\d)$/.exec(v)
    if (week) {
      // 4 January is always in week 1.
      const start = new Date(Date.UTC(week[1], 0, 4))
      const sinceMonday = (start.getUTCDay() + 6) % 7
      return start.setUTCDate(4 - sinceMonday + 7 * (week[2] - 1))
    }
    if (/^\d\d:\d\d/.test(v)) return Date.parse(`1970-01-01T${v}Z`)
    return Date.parse(/T[\d:.]+$/.test(v) ? `${v}Z` : v)
  }

  /** value - limit; NaN, which fails neither min nor max, when they do not compare. */
  function _compare(value, limit, type) {
    if (!(limit instanceof Date) && !Number.isNaN(Number(limit))) {
      const isTime = typeof value === "string" && /^(\d{4}-W?\d\d|\d\d:\d\d)\b/.test(value)
      return (isTime ? _timeOf(value) : Number(value)) - Number(limit)
    }
    const at = _timeOf(limit)
    // A month input's valueAsNumber counts months since January 1970.
    if (type === "month" && typeof value === "number") {
      const month = new Date(at)
      return value - (month.getUTCFullYear() - 1970) * 12 - month.getUTCMonth()
    }
    return _timeOf(value) - at
  }

  /** What a field holds before anyone fills it in, whatever its input reads. */
  function _isBlank(value) {
    return (
      value == null ||
      value === false ||
      value.length === 0 ||
      Number.isNaN(value)
    )
  }

  /** The first failing rule other than `validate`, or null. Synchronous. */
  function _staticError({ _options: rules = {}, _ref: ref }, value) {
    if (rules.required) {
      const [isRequired, message] = _ruleOf(rules.required, (rule) =>
        typeof rule === "string" ? rule : undefined
      )
      if (isRequired && _isBlank(value))
        return { type: "required", message: message ?? "This field is required" }
    }

    const empty = value == null || value === ""

    if (rules.minLength != null && typeof value === "string" && !empty) {
      const [limit, message] = _ruleOf(rules.minLength, (n) => `Min length is ${n}`)
      if (value.length < limit) return { type: "minLength", message }
    }

    if (rules.maxLength != null && typeof value === "string") {
      const [limit, message] = _ruleOf(rules.maxLength, (n) => `Max length is ${n}`)
      if (value.length > limit) return { type: "maxLength", message }
    }

    if (rules.min != null && !empty) {
      const [limit, message] = _ruleOf(rules.min, (n) => `Minimum is ${n}`)
      if (_compare(value, limit, ref?.type) < 0) return { type: "min", message }
    }

    if (rules.max != null && !empty) {
      const [limit, message] = _ruleOf(rules.max, (n) => `Maximum is ${n}`)
      if (_compare(value, limit, ref?.type) > 0) return { type: "max", message }
    }

    if (rules.pattern && typeof value === "string" && !empty) {
      const [pattern, message] = _ruleOf(rules.pattern, () => "Invalid format")
      if (value.search(pattern) < 0) return { type: "pattern", message }
    }

    return null
  }

  /** The first failing rule for a field, or null when every rule passes. */
  async function _firstError(field, value, values = _values) {
    const rules = field._options || {}
    const staticError = _staticError(field, value)
    if (staticError) return staticError

    // validate (function or object of functions)
    if (rules.validate) {
      if (typeof rules.validate === "function") {
        const r = await rules.validate(value, values)
        if (r !== true && r != null)
          return {
            type: "validate",
            message: typeof r === "string" ? r : "Validation failed",
          }
      } else if (typeof rules.validate === "object") {
        for (const [vk, fn] of Object.entries(rules.validate)) {
          const r = await fn(value, values)
          if (r !== true && r != null)
            return {
              type: vk,
              message: typeof r === "string" ? r : "Validation failed",
            }
        }
      }
    }

    return null
  }

  /**
   * Run a field's built-in rules: the first failing rule or null, and whether
   * the field has held the judged value since. The answer replaces the field's
   * last error while `isStale` says no newer run for that field has started; an
   * error about a value the field no longer holds is not shown.
   */
  async function _validateBuiltIn(name, field, isStale, values = _values) {
    const value = getByPath(values, name)
    const holds = _holds(name, field, value)
    const error = await _firstError(field, value, values)
    const stood = holds()
    if (_fields[name] === field && !isStale()) {
      if (error && stood) setByPath(_formState.errors, name, error)
      else unsetByPath(_formState.errors, name)
    }
    return { error, stands: () => stood && holds() }
  }

  /**
   * A check that a field is still registered and still holds `value`. Reading
   * the inputs again stores what this one shows now, such as "" for null, "5"
   * for 5 or a Date for its text, which is no edit.
   */
  function _holds(name, field, value) {
    const held = deepEqual(value, getByPath(_values, name))
    const shown = held ? _readField(field) : undefined
    return () => {
      if (_fields[name] !== field) return false
      const now = getByPath(_values, name)
      return deepEqual(value, now) || (shown !== undefined && deepEqual(shown, now))
    }
  }

  /** One field's built-in rules, as a run that a newer one can overtake. */
  async function _runField(name) {
    _checkSeq++
    const seq = (_fieldSeq.get(name) ?? 0) + 1
    _fieldSeq.set(name, seq)
    const gen = _formGen
    const isStale = () => _fieldSeq.get(name) !== seq || _formGen !== gen
    const field = _fields[name]
    const { error, stands } = field
      ? await _validateBuiltIn(name, field, isStale)
      : { error: null, stands: () => !_fields[name] }
    if (_fieldSeq.get(name) === seq) _fieldLanded.set(name, seq)
    return { name, error, isStale, stands }
  }

  /**
   * Validate the named fields and say whether they all pass. Errors are
   * written for those fields only, but isValid covers the whole form: one
   * valid field must not enable a submit while another still fails; when
   * another field's rule has to be awaited, isValid settles after this
   * returns. With a resolver, its one run answers for every field.
   */
  async function _validateFields(names) {
    if (resolver) {
      const { result } = await _applyResolver()
      return names.every((n) => !getByPath(result.errors, n))
    }
    const runs = []
    // A name given twice would overtake its own first run.
    for (const name of new Set(names)) runs.push(await _track(name, _runField(name)))
    // Other fields' slow rules answer later, with a notify of their own: these
    // fields' errors, and the consumer's onChange and onBlur after them, do
    // not wait on rules that are not theirs.
    if (runs.every((r) => !r.isStale())) {
      const judged = runs.filter((r) => r.stands()).map((r) => r.name)
      _settleValid(judged)?.then(_notifyState)
    }
    return runs.every((r) => !r.error)
  }

  function _validateField(name) {
    return _validateFields([name])
  }

  /**
   * Before a list edit moves rows, make the runs still judging them stale: they
   * would answer under the names the rows had. Marks those fields in `halted`,
   * which the edit then moves like any other mark, and returns it, or nothing
   * when no run was in flight.
   */
  function _haltRuns(list, halted) {
    const all = _running.has("")
    for (const n of Object.keys(_fields)) {
      if (!n.startsWith(`${list}.`)) continue
      if (!all && !_running.delete(n)) continue
      setByPath((halted ??= {}), `${n}.`, true)
      const seq = (_fieldSeq.get(n) ?? 0) + 1
      _fieldSeq.set(n, seq)
      _fieldLanded.set(n, seq)
    }
    if (resolver && all) {
      _running.delete("")
      _resolverSeq++
      halted ??= {}
    }
    return halted
  }

  /**
   * Validate every registered field — the run submit and trigger() start.
   * `ok` and `errors` are this run's own answer; `errors` is the live object
   * while no newer run has replaced any of it. `values` is the resolver's
   * output. Built-in rules judge `judged`: submit passes the values as they
   * stood, so an edit made while a rule is awaited waits for the next submit.
   */
  async function _validateAll(judged = _values) {
    if (resolver) {
      const { applied, result } = await _applyResolver()
      return {
        ok: isEmptyErrors(result.errors),
        errors: applied ? _formState.errors : result.errors || {},
        values: result.values,
      }
    }
    const gen = ++_formGen
    _checkSeq++
    // A per-field run started after this one is newer for its field.
    const fieldSeq = new Map(_fieldSeq)
    _formState.errors = {}
    const errors = {}
    const stands = []
    for (const [name, sent] of Object.entries(_fields)) {
      const isStale = () =>
        _formGen !== gen || _fieldSeq.get(name) !== fieldSeq.get(name)
      // A submit judges the fields it was sent with; trigger() skips one that
      // has left the page since.
      const field = judged === _values ? _fields[name] : sent
      if (!field) continue
      const { error, stands: holds } = await _validateBuiltIn(name, field, isStale, judged)
      stands.push(holds)
      if (error) setByPath(errors, name, error)
    }
    const current = _formGen === gen
    const overtaken = [..._fieldSeq].filter(([n, s]) => s !== fieldSeq.get(n))
    const edited = stands.some((holds) => !holds())
    if (current && edited) {
      _settleValid()?.then(_notifyState)
    } else if (current) {
      // Validity is unknown until a field run that overtook this one answers.
      const pending = overtaken.some(([n, s]) => _fieldLanded.get(n) !== s)
      _formState.isValid = !pending && isEmptyErrors(_formState.errors)
    }
    return {
      ok: isEmptyErrors(errors),
      errors: current && !edited && !overtaken.length ? _formState.errors : errors,
      values: undefined,
    }
  }

  /**
   * Whether the current values pass every rule, written nowhere: true, false,
   * or a promise of one when a resolver or a `validate` rule has to be
   * awaited. Without the promise a rule set that needs no awaiting answers
   * before the caller notifies, so `disabled={!isValid}` never flickers.
   * Built-in rules skip the fields named in `skip`, whose run just passed.
   */
  function _valuesPass(skip = []) {
    if (resolver) return _runResolver().then((r) => isEmptyErrors(r?.errors))
    const entries = Object.entries(_fields).filter(([n]) => !skip.includes(n))
    for (const [name, field] of entries) {
      if (_staticError(field, getByPath(_values, name)))
        return false
    }
    if (!entries.some(([, field]) => field._options?.validate)) return true
    return (async () => {
      for (const [name, field] of entries) {
        if (await _firstError(field, getByPath(_values, name))) return false
      }
      return true
    })()
  }

  /**
   * Set isValid from every registered field without writing an error: true
   * only while the values pass every rule and no error is showing. A check
   * that has to await leaves isValid as it was until it answers, so a slow
   * rule on another field does not blink a gated submit on every keystroke;
   * its answer is dropped when a validation or another check has started
   * since. Returns that answer's promise, or nothing when the check needed no
   * awaiting.
   */
  function _settleValid(skip) {
    const seq = ++_checkSeq
    if (!isEmptyErrors(_formState.errors)) {
      _formState.isValid = false
      return
    }
    const pass = _valuesPass(skip)
    if (typeof pass === "boolean") {
      _formState.isValid = pass
      return
    }
    const settle = (ok) => {
      if (seq !== _checkSeq) return
      // An error set while the check was awaited still counts.
      _formState.isValid = ok && isEmptyErrors(_formState.errors)
    }
    // A rule that throws cannot vouch for the form; nobody awaiting this check
    // is owed the throw.
    return pass.then(settle, () => settle(false))
  }

  /* ── fields whose input left the page ──────────────────────── */

  const _leaving = new Map()

  /**
   * Drop a field once the commit that detached it is over, unless something
   * took it back by then. A re-render hands each input a fresh ref callback,
   * and React detaches the old one before it attaches the new; StrictMode
   * unmounts and remounts once. Neither should cost the field its rules.
   */
  function _unregister(name, field) {
    if (!_leaving.size) queueMicrotask(_dropLeaving)
    _leaving.set(name, field)
  }

  function _dropLeaving() {
    let dropped = false
    for (const [name, field] of _leaving) {
      if (_fields[name] !== field || field._ref || field._controlled) continue
      delete _fields[name]
      // A field that is gone can neither show its error nor clear it.
      unsetByPath(_formState.errors, name)
      unsetByPath(_clearedFields, `${name}.`)
      dropped = true
    }
    _leaving.clear()
    if (!dropped) return
    const answer = _settleValid()
    _notifyState()
    answer?.then(_notifyState)
  }

  /* ── a Controller's defaultValue ───────────────────────────── */

  /**
   * Whether setting `name` in `store` adds a key without creating an array
   * entry. Creating one would bring back a field array item that is gone, or
   * leave a hole in the defaults reset() restores.
   */
  function _canSeed(store, name) {
    const dot = name.lastIndexOf(".")
    const parent = dot < 0 ? store : getByPath(store, name.slice(0, dot))
    if (parent === undefined) return !/(^|\.)\d+(\.|$)/.test(name)
    return parent !== null && typeof parent === "object" && !Array.isArray(parent)
  }

  /**
   * Give `name` a value where the form holds none: the form's default if it
   * has one, else `value`, which also becomes the default so the dirty check
   * and reset() agree with the field. Says whether a value was written.
   */
  function _seed(name, value) {
    if (value === undefined || getByPath(_values, name) !== undefined) return false
    if (!_canSeed(_values, name)) return false
    const fromDefaults = getByPath(_defaultValues, name)
    replaceByPath(_values, name, deepClone(fromDefaults ?? value))
    if (fromDefaults === undefined && _canSeed(_defaultValues, name))
      setByPath(_defaultValues, name, deepClone(value))
    return true
  }

  /* ── public API ────────────────────────────────────────────── */

  function register(name, options = {}) {
    if (!_fields[name]) _fields[name] = { _ref: null, _options: options }
    else _fields[name]._options = options

    // Seed value from defaults or explicit option, unless setValue took it away
    if (!getByPath(_clearedFields, `${name}.`) && getByPath(_values, name) === undefined) {
      const v = options.value ?? getByPath(_defaultValues, name)
      if (v !== undefined) replaceByPath(_values, name, v)
    }

    const attached = []
    function detach(el) {
      const i = attached.lastIndexOf(el)
      if (i >= 0) attached.splice(i, 1)
      const field = _fields[name]
      field?._radios?.delete(el)
      // Another input under this name may hold the field by now.
      if (field && field._ref === el) {
        field._ref = field._radios?.values().next().value ?? null
        if (!field._ref) _unregister(name, field)
      }
    }
    return {
      name,
      ref(el) {
        // React passes null when the input unmounts. Ignoring it kept a
        // detached node alive and let _readValuesFromDOM read a field that is
        // no longer on the page; keeping the field kept its rules failing
        // every submit.
        if (!el) return detach(attached.at(-1) ?? null)
        attached.push(el)
        // A field dropped while its input was hidden comes back with it.
        const field = (_fields[name] ??= { _ref: null, _options: options })
        field._ref = el
        if (el.type === "radio") (field._radios ??= new Set()).add(el)
        const v = getByPath(_values, name)
        // Every render attaches a fresh ref. Rewriting an input that already
        // reads as the stored value drops what the value cannot carry, such as
        // the "1." on the way to 1.05. A radio reads its own value, checked or
        // not, so it is always written.
        if (v != null && (el.type === "radio" || !deepEqual(_getRefValue(el, options), v)))
          _setRefValue(el, v, options)
        return () => detach(el)
      },
      onChange: async (e) => {
        replaceByPath(_values, name, _getRefValue(e.target, options))
        _updateDirty(name)
        _notifyValues(name)
        if (_shouldValidateOnChange(name)) {
          await _validateField(name)
        }
        _notifyState()
        options.onChange?.(e)
      },
      onBlur: async (e) => {
        setByPath(_formState.touchedFields, name, true)
        if (_shouldValidateOnBlur(name)) {
          await _validateField(name)
        }
        _notifyState()
        options.onBlur?.(e)
      },
      ...(options.disabled ? { disabled: true } : {}),
    }
  }

  const _unshown = new Set()

  /**
   * Name each error that blocks a submit where no registered field can show
   * it: a schema key with no input, or a misspelled register name. An error
   * on an array or object is left alone, since a form renders those by hand.
   * `process` does not exist in a browser with no bundler, and a warning must
   * not keep onInvalid from running, so the whole check sits in a try.
   */
  function _warnUnshown(errors, prefix = "") {
    try {
      if (process.env.NODE_ENV !== "production") {
        for (const [key, error] of Object.entries(errors || {})) {
          if (error == null || typeof error !== "object") continue
          const isList = !prefix || Array.isArray(getByPath(_values, prefix))
          if (key === "root" && isList) continue
          const path = prefix ? `${prefix}.${key}` : key
          if (!("type" in error && "message" in error)) {
            _warnUnshown(error, path)
            continue
          }
          const held = getByPath(_values, path)
          if (_unshown.has(path) || (held != null && typeof held === "object")) continue
          const names = Object.keys(_fields)
          if (names.some((n) => n === path || n.startsWith(`${path}.`))) continue
          _unshown.add(path)
          console.warn(
            `useForm: submit is blocked by "${error.message}" at "${path}", and no field is registered under that name to show it.`
          )
        }
      }
    } catch {}
  }

  function handleSubmit(onValid, onInvalid) {
    return async (e) => {
      e?.preventDefault?.()
      _readValuesFromDOM()
      const resetGen = _resetGen
      _formState.isSubmitting = true
      _formState.submitCount++
      _notifyState()

      try {
        // Shallow is enough: every write goes through replaceByPath, which
        // shares only class instances.
        const submitted = { ..._values }
        const { ok, errors, values } = await _track("", _validateAll(submitted))
        // A reset during validation discards the values being submitted.
        if (resetGen !== _resetGen) return
        _formState.isSubmitted = true
        if (ok) {
          await onValid(values ?? deepClone(submitted), e)
        } else {
          _warnUnshown(errors)
          await onInvalid?.(errors, e)
        }
      } finally {
        _formState.isSubmitting = false
        _notifyState()
      }
    }
  }

  function getValues(name) {
    if (name === undefined) return deepClone(_values)
    if (Array.isArray(name)) return name.map((n) => getByPath(_values, n))
    return getByPath(_values, name)
  }

  function setValue(name, value, options = {}) {
    const inside = Object.keys(_fields).filter((n) => n.startsWith(`${name}.`))
    replaceByPath(_values, name, value)
    for (const n of [name, ...inside]) {
      if (!_fields[n]) continue
      const held = getByPath(_values, n)
      if (held === undefined) setByPath(_clearedFields, `${n}.`, true)
      else unsetByPath(_clearedFields, `${n}.`)
      _setFieldValue(_fields[n], held)
    }
    if (options.shouldDirty) _updateDirty(name)
    _notifyValues(name)
    if (options.shouldValidate) {
      _validateFields([name, ...inside]).then(() => _notifyState())
    } else if (options.shouldDirty) {
      _notifyState()
    }
  }

  function reset(values, options = {}) {
    const next =
      values !== undefined ? deepClone(values) : deepClone(_defaultValues)
    // Replace _values in place (keep reference)
    for (const k of Object.keys(_values)) delete _values[k]
    Object.assign(_values, next)
    if (!options.keepDefaultValues) {
      for (const k of Object.keys(_defaultValues)) delete _defaultValues[k]
      Object.assign(_defaultValues, deepClone(next))
    }
    for (const k of Object.keys(_clearedFields)) delete _clearedFields[k]
    for (const [n, f] of Object.entries(_fields)) {
      // A Controller still shows its defaultValue where the new values have
      // none, so the form holds it again, as at registration.
      _seed(n, f._default)
      _setFieldValue(f, getByPath(_values, n))
    }
    if (!options.keepErrors) _formState.errors = {}
    if (!options.keepDirty) {
      _formState.isDirty = false
      _formState.dirtyFields = {}
    }
    if (!options.keepTouched) _formState.touchedFields = {}
    if (!options.keepIsSubmitted) _formState.isSubmitted = false
    _resetGen++
    _formGen++
    _resolverSeq++
    _running.clear()
    const answer = _settleValid()
    if (answer) {
      // Every value may have changed, so the last answer covers none of them.
      _formState.isValid = false
      answer.then(_notifyState)
    }
    _notifyState()
    _notifyValues("_all")
  }

  function setError(name, error) {
    setByPath(_formState.errors, name, {
      type: error.type ?? "manual",
      message: error.message ?? "",
      ...(error.ref ? { ref: error.ref } : {}),
    })
    _formState.isValid = false
    _notifyState()
  }

  function clearErrors(name) {
    if (name === undefined) _formState.errors = {}
    else if (Array.isArray(name))
      name.forEach((n) => unsetByPath(_formState.errors, n))
    else unsetByPath(_formState.errors, name)
    // Clearing a message does not make its field pass.
    _settleValid()?.then(_notifyState)
    _notifyState()
  }

  async function trigger(name) {
    _readValuesFromDOM()
    let result
    if (name === undefined) {
      result = (await _track("", _validateAll())).ok
    } else {
      result = await _validateFields(Array.isArray(name) ? name : [name])
    }
    _notifyState()
    return result
  }

  /* ── control object ────────────────────────────────────────── */

  return {
    _values,
    _defaultValues,
    _fields,
    _clearedFields,
    _formState,
    _valueListeners,
    _stateListeners,
    _notifyValues,
    _notifyState,
    _settleValid,
    _validateField,
    _validateFields,
    _haltRuns,
    _unregister,
    _seed,
    _updateDirty,
    _shouldValidateOnChange,
    _shouldValidateOnBlur,
    _options: opts,
    register,
    handleSubmit,
    getValues,
    setValue,
    reset,
    setError,
    clearErrors,
    trigger,
  }
}

/* ================================================================== */
/*  useForm                                                            */
/* ================================================================== */

/**
 * `watch` for one component instance — the one that called useForm, or one
 * that called useFormContext. Each instance keeps its own watched names and
 * callbacks and re-renders itself, so a memoised consumer that skips a render
 * of the form's host still gets its updates, and loses them only on unmount.
 *
 * watch(name) and watch(callback) are render-phase calls, made again on every
 * render with a fresh closure, so identity cannot dedupe them. A render
 * collects its calls into a frame; the commit swaps the frame's names in and
 * maps its callbacks positionally onto standing subscriptions, the way hooks
 * map onto their slots. A callback registered after the commit, from an
 * effect or a handler, subscribes at once and lasts until unsubscribe or
 * unmount; a name read there counts until the next render.
 */
function useWatchScope(control, { renderOnReset }) {
  const [, bump] = useState(0)
  const scopeRef = useRef(null)
  if (!scopeRef.current)
    scopeRef.current = { names: new Set(), slots: [], subs: new Set() }
  const scope = scopeRef.current
  const frame = { names: new Set(), cbs: [], committed: false }

  // An insertion effect runs before every layout and passive effect in the
  // commit, so a child that subscribes from its own effect already sees this
  // render as committed and gets a lasting subscription, not a slot.
  useInsertionEffect(() => {
    frame.committed = true
    scope.names = frame.names
    frame.cbs.forEach((cb, i) => {
      if (scope.slots[i]) scope.slots[i].cb = cb
      else scope.subs.add((scope.slots[i] = { cb }))
    })
    for (const sub of scope.slots.splice(frame.cbs.length)) scope.subs.delete(sub)
  })

  // Subscriptions live on the scope, not on control: unmount detaches the one
  // listener that reaches them, and a StrictMode remount re-attaches it with
  // every subscription still in registration order.
  useEffect(() => {
    if (!control) return
    const onValue = (name) => {
      for (const sub of [...scope.subs])
        sub.cb?.(deepClone(control._values), { name, type: "change" })
      const { names } = scope
      if (
        names.has("_all") ||
        (name === "_all"
          ? renderOnReset || names.size > 0
          : [...names].some((n) => overlaps(n, name)))
      ) {
        bump((c) => c + 1)
      }
    }
    control._valueListeners.add(onValue)
    return () => control._valueListeners.delete(onValue)
  }, [control])

  return function watch(nameOrNames, defaultValue) {
    // Callback form: watch((values, { name }) => { ... })
    if (typeof nameOrNames === "function") {
      if (frame.committed) {
        const sub = { cb: nameOrNames }
        scope.subs.add(sub)
        return { unsubscribe: () => scope.subs.delete(sub) }
      }
      const slot = frame.cbs.push(nameOrNames) - 1
      return {
        // Lasts until the next render declares the callback again.
        unsubscribe() {
          if (scope.slots[slot]) scope.slots[slot].cb = null
        },
      }
    }
    const names = frame.committed ? scope.names : frame.names
    // No argument: watch everything
    if (nameOrNames === undefined) {
      names.add("_all")
      return deepClone(control._values)
    }
    // Array of names
    if (Array.isArray(nameOrNames)) {
      for (const n of nameOrNames) names.add(n)
      return nameOrNames.map((n) => getByPath(control._values, n))
    }
    // Single name
    names.add(nameOrNames)
    const v = getByPath(control._values, nameOrNames)
    return v !== undefined ? v : defaultValue
  }
}

export function useForm(options = {}) {
  const controlRef = useRef(null)
  if (!controlRef.current) controlRef.current = createFormControl(options)
  const control = controlRef.current

  // Track which formState properties the consumer reads (via proxy)
  const readRef = useRef({})
  // Snapshot for diffing formState changes
  const snapRef = useRef(snapshotState(control._formState))
  const [, bump] = useState(0)
  const watch = useWatchScope(control, { renderOnReset: true })

  useEffect(() => {
    const onState = () => {
      const prev = snapRef.current
      const cur = control._formState
      for (const key of Object.keys(readRef.current)) {
        if (!readRef.current[key]) continue
        if (
          key === "errors" ||
          key === "dirtyFields" ||
          key === "touchedFields"
        ) {
          if (!deepEqual(prev[key], cur[key])) {
            snapRef.current = snapshotState(cur)
            bump((c) => c + 1)
            return
          }
        } else if (prev[key] !== cur[key]) {
          snapRef.current = snapshotState(cur)
          bump((c) => c + 1)
          return
        }
      }
    }
    control._stateListeners.add(onState)
    return () => control._stateListeners.delete(onState)
  }, [control])

  const formState = new Proxy(control._formState, {
    get(target, prop) {
      if (typeof prop === "string") readRef.current[prop] = true
      return target[prop]
    },
  })

  return {
    register: control.register,
    handleSubmit: control.handleSubmit,
    watch,
    setValue: control.setValue,
    getValues: control.getValues,
    reset: control.reset,
    setError: control.setError,
    clearErrors: control.clearErrors,
    trigger: control.trigger,
    control,
    formState,
  }
}

/* ================================================================== */
/*  Controller — controlled-component escape hatch                     */
/* ================================================================== */

export function Controller({ name, control, render, defaultValue, rules }) {
  const [, bump] = useState(0)
  // `rules` is nearly always an inline object, so a fresh identity every
  // render. Keeping it out of the deps below stops the resubscribe; the second
  // effect refreshes the registered options instead.
  const rulesRef = useRef(rules)
  rulesRef.current = rules

  useEffect(() => {
    const registered = (control._fields[name] ??= {
      _ref: null,
      _options: rulesRef.current || {},
    })
    registered._controlled = true
    // The render falls back to defaultValue, but validation, submit and reset
    // read the form's values.
    registered._default = defaultValue
    // Effects run child first, so a host watching this name subscribes after
    // this one has run; tell it once the commit's effects are done.
    if (control._seed(name, defaultValue))
      queueMicrotask(() => control._notifyValues(name))
    const onValue = (n) => {
      if (n === "_all" || overlaps(n, name)) bump((c) => c + 1)
    }
    const onState = () => bump((c) => c + 1)
    control._valueListeners.add(onValue)
    control._stateListeners.add(onState)
    return () => {
      control._valueListeners.delete(onValue)
      control._stateListeners.delete(onState)
      // A field left behind is validated forever, long after its control went.
      registered._controlled = false
      control._unregister(name, registered)
    }
  }, [control, name])

  useEffect(() => {
    if (control._fields[name]) control._fields[name]._options = rules || {}
  })

  const value = getByPath(control._values, name) ?? defaultValue

  const field = {
    name,
    value,
    onChange(eventOrValue) {
      const v = eventOrValue?.target?.nodeName
        ? eventOrValue.target.type === "checkbox"
          ? eventOrValue.target.checked
          : eventOrValue.target.value
        : eventOrValue
      replaceByPath(control._values, name, v)
      control._updateDirty(name)
      control._notifyValues(name)
      if (control._shouldValidateOnChange(name)) {
        control._validateField(name).then(() => control._notifyState())
      } else {
        control._notifyState()
      }
    },
    onBlur() {
      setByPath(control._formState.touchedFields, name, true)
      if (control._shouldValidateOnBlur(name)) {
        control._validateField(name).then(() => control._notifyState())
      } else {
        control._notifyState()
      }
    },
    ref(el) {
      const field = control._fields[name]
      if (field) field._ref = el || null
    },
  }

  const fieldState = {
    error: getByPath(control._formState.errors, name),
    isDirty: !!getByPath(control._formState.dirtyFields, name),
    isTouched: !!getByPath(control._formState.touchedFields, name),
    invalid: !!getByPath(control._formState.errors, name),
  }

  return render({ field, fieldState, formState: control._formState })
}

/* ================================================================== */
/*  FormProvider / useFormContext                                       */
/* ================================================================== */

export const FormContext = createContext(null)

export function FormProvider({ children, ...methods }) {
  return createElement(FormContext.Provider, { value: methods }, children)
}

/** The provider's methods, with a `watch` that re-renders this consumer. */
function useScopedContext() {
  const ctx = useContext(FormContext)
  const watch = useWatchScope(ctx?.control, { renderOnReset: false })
  return ctx && { ...ctx, watch }
}

export function useFormContext() {
  const ctx = useScopedContext()
  if (!ctx)
    throw new Error("useFormContext must be used within a FormProvider")
  return ctx
}

/**
 * Returns `null` outside a provider instead of throwing, for components that
 * take an explicit `control` prop as an alternative to context.
 */
export function useFormContextSafe() {
  return useScopedContext()
}

/* ================================================================== */
/*  useFieldArray                                                      */
/* ================================================================== */

let _faId = 0

export function useFieldArray({ control, name, keyName = "id" }) {
  const [, bump] = useState(0)
  const idsRef = useRef([])
  const recheckRef = useRef(false)
  const haltedRef = useRef()

  function getArr() {
    return getByPath(control._values, name) || []
  }

  function syncIds() {
    const arr = getArr()
    while (idsRef.current.length < arr.length)
      idsRef.current.push(`_fa_${++_faId}`)
    idsRef.current.length = arr.length
  }
  syncIds()

  useEffect(() => {
    const listener = (n) => {
      // A reset ends the runs an edit halted, so nothing restarts them.
      if (n === "_all") haltedRef.current = undefined
      if (n === "_all" || overlaps(n, name)) {
        // A list above this one may have moved it: the render syncs the ids
        // under the name it has then.
        if (!name.startsWith(`${n}.`)) syncIds()
        bump((c) => c + 1)
      }
    }
    control._valueListeners.add(listener)
    return () => control._valueListeners.delete(listener)
  }, [control, name])

  // An edit can add a row that fails, take away the error that made the form
  // invalid, or halt a run that was judging its rows. Settled once the rows have
  // registered under their new names, so the added ones count.
  useEffect(() => {
    const halted = haltedRef.current
    if (!halted && !recheckRef.current) return
    haltedRef.current = undefined
    recheckRef.current = false
    if (halted) {
      const names = Object.keys(control._fields).filter((n) => getByPath(halted, `${n}.`))
      control._validateFields(names).then(control._notifyState, control._notifyState)
    } else control._settleValid()?.then(control._notifyState)
    control._notifyState()
  })

  function _commit(arr) {
    recheckRef.current ||= !control._options.resolver
    replaceByPath(control._values, name, arr)
    control._updateDirty(name)
    syncIds()
    control._notifyValues(name)
    control._notifyState()
  }

  const fields = getArr().map((item, i) => ({
    ...(typeof item === "object" && item !== null ? item : {}),
    [keyName]: idsRef.current[i],
  }))

  /**
   * Run one list edit on the values, and the same edit on the row ids, errors,
   * touched and cleared marks, so each row keeps its own. `op` gets the list
   * and the entries it adds.
   */
  function _edit(op, added = []) {
    const arr = [...getArr()]
    const { length } = arr
    recheckRef.current ||= getByPath(control._formState.errors, name) !== undefined
    op(arr, added.map(deepClone))
    op(idsRef.current, added.map(() => `_fa_${++_faId}`))
    const { errors, touchedFields } = control._formState
    haltedRef.current = control._haltRuns(name, haltedRef.current)
    for (const store of [errors, touchedFields, control._clearedFields, haltedRef.current]) {
      const held = getByPath(store, name)
      if (held === null || typeof held !== "object") continue
      // A list whose own error came first is held as an object: that error, or
      // { root }, with the rows' errors beside it.
      const rows = Array.isArray(held) ? held : Object.assign([], held)
      setByPath(store, name, rows)
      rows.length = length
      op(rows, added.map(() => undefined))
      // A row with nothing to say is a hole, or its key keeps the list from
      // being pruned when the last real entry goes.
      rows.forEach((row, i) => row === undefined && delete rows[i])
      // Not some(): a resolver hangs the list's own error on the array, as "root".
      if (!Object.values(rows).some(Boolean)) unsetByPath(store, name)
    }
    _commit(arr)
  }

  const listOf = (value) => (Array.isArray(value) ? value : [value])

  function append(value) {
    _edit((list, added) => list.push(...added), listOf(value))
  }

  function prepend(value) {
    _edit((list, added) => list.unshift(...added), listOf(value))
  }

  function remove(index) {
    if (index === undefined) return replace([])
    const fromLast = [...listOf(index)].sort((a, b) => b - a)
    _edit((list) => fromLast.forEach((i) => list.splice(i, 1)))
  }

  function insert(index, value) {
    _edit((list, added) => list.splice(index, 0, ...added), listOf(value))
  }

  function swap(from, to) {
    _edit((list) => {
      ;[list[from], list[to]] = [list[to], list[from]]
    })
  }

  function move(from, to) {
    _edit((list) => list.splice(to, 0, ...list.splice(from, 1)))
  }

  function update(index, value) {
    const arr = [...getArr()]
    arr[index] = deepClone(value)
    _commit(arr)
  }

  function replace(values) {
    _edit((list, added) => list.splice(0, list.length, ...added), values)
  }

  return {
    fields,
    append,
    prepend,
    remove,
    insert,
    swap,
    move,
    update,
    replace,
  }
}
