import { createFormControl } from "../lib/use-form.js"

/**
 * Pure-Node tests for the engine behind useForm — no browser, no renderer.
 * Run with plain `node tests/use-form.unit.mjs`. The React-level behaviour
 * (watch, Controller, watched-name pruning) lives in tests/use-form.test.mjs,
 * which mounts a probe component in the page.
 */

let passed = 0
let failed = 0

async function test(name, fn) {
  try {
    await fn()
    passed++
  } catch (e) {
    failed++
    console.error(`FAIL: ${name}\n  ${e.message}`)
  }
}

function eq(actual, expected, label = "") {
  if (!Object.is(actual, expected)) {
    throw new Error(
      `${label ? label + ": " : ""}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    )
  }
}

function ok(value, label) {
  if (!value) throw new Error(`${label}: expected a truthy value, got ${value}`)
}

/** A deferred whose resolve is captured, so a test can order two async runs. */
function gate() {
  let release
  const promise = new Promise((r) => (release = r))
  return { promise, release }
}

/* ------------------------------------------------------------------ */
/*  Dirty tracking: deepEqual must not equate two boxed values         */
/* ------------------------------------------------------------------ */

/**
 * `same` is a distinct value that should still count as unchanged; `other` is
 * a genuinely different one. Asserting both is the point: a deepEqual that
 * calls every Date equal passes the "unchanged" half on its own.
 */
async function dirtyCase(label, defaultValue, same, other) {
  await test(`dirty tracking: ${label}`, () => {
    const control = createFormControl({ defaultValues: { f: defaultValue } })
    control.register("f")
    ok(control._fields.f, `${label}: field registered`)

    control.setValue("f", same, { shouldDirty: true })
    eq(!!control._formState.dirtyFields.f, false, `${label}: equal value is clean`)
    eq(control._formState.isDirty, false, `${label}: form clean`)

    control.setValue("f", other, { shouldDirty: true })
    eq(!!control._formState.dirtyFields.f, true, `${label}: different value is dirty`)
    eq(control._formState.isDirty, true, `${label}: form dirty`)
  })
}

await dirtyCase("Date", new Date(2020, 0, 1), new Date(2020, 0, 1), new Date(2024, 0, 1))
await dirtyCase("Set", new Set(["a"]), new Set(["a"]), new Set(["b"]))
await dirtyCase(
  "Map",
  new Map([["a", 1]]),
  new Map([["a", 1]]),
  new Map([["a", 2]])
)
await dirtyCase("RegExp", /ab/g, /ab/g, /ab/i)
await dirtyCase(
  "nested Date",
  { d: new Date(2020, 0, 1) },
  { d: new Date(2020, 0, 1) },
  { d: new Date(2024, 0, 1) }
)

// A File cannot be rebuilt from its keys, so identity is the only honest
// answer: the same handle is unchanged, a different one is a new upload.
class FakeFile {
  constructor(name) {
    this.name = name
  }
}
const upload = new FakeFile("a.png")
await dirtyCase("File-like", upload, upload, new FakeFile("a.png"))

await test("boxed defaults survive cloning", () => {
  const defaults = {
    d: new Date(2020, 0, 1),
    s: new Set([1, 2]),
    m: new Map([["k", 1]]),
    r: /ab/gi,
  }
  const control = createFormControl({ defaultValues: defaults })
  const cloned = control._defaultValues

  ok(cloned.s instanceof Set, "Set default stays a Set")
  ok(cloned.s !== defaults.s, "Set default is a copy, not the same handle")
  eq([...cloned.s].join(","), "1,2", "Set members survive")
  ok(cloned.m instanceof Map, "Map default stays a Map")
  eq(cloned.m.get("k"), 1, "Map entries survive")
  ok(cloned.d instanceof Date, "Date default stays a Date")
  eq(cloned.d.getTime(), defaults.d.getTime(), "Date value survives")
  ok(cloned.r instanceof RegExp, "RegExp default stays a RegExp")
  eq(cloned.r.flags, "gi", "RegExp flags survive")

  const read = control.getValues()
  ok(read.s instanceof Set, "getValues returns a Set, not a bare object")
  eq(read.s.size, 2, "getValues keeps the Set members")
})

/* ------------------------------------------------------------------ */
/*  register: the ref callback must honour null                        */
/* ------------------------------------------------------------------ */

await test("register ref releases the node on unmount", async () => {
  const control = createFormControl({ defaultValues: { city: "Oslo" } })
  const reg = control.register("city")
  const el = { nodeName: "INPUT", type: "text", value: "" }

  reg.ref(el)
  eq(control._fields.city._ref, el, "ref attached")
  eq(el.value, "Oslo", "attached node seeded from defaults")

  // While attached, the DOM node is what submit reads.
  el.value = "Bergen"
  let submitted = null
  await control.handleSubmit((d) => {
    submitted = d
  })()
  eq(submitted.city, "Bergen", "attached node feeds the submit")

  reg.ref(null)
  eq(control._fields.city._ref, null, "ref released")

  el.value = "ghost"
  await control.handleSubmit((d) => {
    submitted = d
  })()
  eq(submitted.city, "Bergen", "detached node no longer feeds the submit")
})

/* ------------------------------------------------------------------ */
/*  isValid starts false                                               */
/* ------------------------------------------------------------------ */

await test("an empty required form starts invalid", async () => {
  const control = createFormControl({ defaultValues: { name: "" } })
  control.register("name", { required: "Required" })

  eq(control._formState.isValid, false, "isValid before any validation")
  eq(await control.trigger(), false, "empty required field fails validation")
  eq(control._formState.isValid, false, "still invalid after validating")

  control.setValue("name", "Ada")
  eq(await control.trigger(), true, "filled field passes")
  eq(control._formState.isValid, true, "isValid once the rule passes")
})

/* ------------------------------------------------------------------ */
/*  Async validation races                                             */
/* ------------------------------------------------------------------ */

await test("a slow resolver run cannot overwrite a newer answer", async () => {
  const gates = []
  let calls = 0
  const resolver = async (values) => {
    const n = ++calls
    const g = gate()
    gates.push(g)
    await g.promise
    return n === 1
      ? { values, errors: { email: { type: "stale", message: "old" } } }
      : { values, errors: {} }
  }
  const control = createFormControl({
    defaultValues: { email: "" },
    mode: "onChange",
    resolver,
  })
  control.register("email")

  const first = control._validateField("email")
  const second = control._validateField("email")
  eq(gates.length, 2, "both resolver runs started")

  gates[1].release()
  await second
  eq(control._formState.errors.email, undefined, "newer answer applied")

  gates[0].release()
  await first
  eq(control._formState.errors.email, undefined, "stale answer dropped")
  eq(control._formState.isValid, true, "isValid follows the newer answer")
})

await test("a newer resolver error survives a late clean answer", async () => {
  const gates = []
  let calls = 0
  const resolver = async (values) => {
    const n = ++calls
    const g = gate()
    gates.push(g)
    await g.promise
    return n === 1
      ? { values, errors: {} }
      : { values, errors: { email: { type: "taken", message: "in use" } } }
  }
  const control = createFormControl({
    defaultValues: { email: "" },
    mode: "onChange",
    resolver,
  })
  control.register("email")

  const first = control._validateField("email")
  const second = control._validateField("email")
  eq(gates.length, 2, "both resolver runs started")

  gates[1].release()
  await second
  eq(control._formState.errors.email?.message, "in use", "newer error applied")

  gates[0].release()
  await first
  eq(control._formState.errors.email?.message, "in use", "late clean answer dropped")
  eq(control._formState.isValid, false, "isValid follows the newer answer")
})

await test("a slow built-in validate cannot overwrite a newer answer", async () => {
  const gates = []
  const control = createFormControl({
    defaultValues: { a: "" },
    mode: "onChange",
  })
  control.register("a", {
    validate: async (v) => {
      const g = gate()
      gates.push(g)
      await g.promise
      return v === "good" ? true : "bad value"
    },
  })

  control.setValue("a", "bad")
  const first = control._validateField("a")
  control.setValue("a", "good")
  const second = control._validateField("a")
  eq(gates.length, 2, "both validate runs started")

  gates[1].release()
  await second
  eq(control._formState.errors.a, undefined, "newer answer applied")

  gates[0].release()
  await first
  eq(control._formState.errors.a, undefined, "stale answer dropped")
  eq(control._formState.isValid, true, "isValid follows the newer answer")
})

/**
 * A resolver whose every run waits on its own gate and answers with the
 * errors `answers` holds for that run's number (1-based).
 */
function gatedResolver(answers) {
  const gates = []
  const resolver = async (values) => {
    const g = gate()
    gates.push(g)
    const n = gates.length
    await g.promise
    return { values, errors: answers[n] ?? {} }
  }
  return { gates, resolver }
}

const taken = { email: { type: "taken", message: "in use" } }

await test("of two trigger() runs, the later-started one's answer stands", async () => {
  const { gates, resolver } = gatedResolver({ 1: {}, 2: taken })
  const control = createFormControl({ defaultValues: { email: "" }, resolver })
  control.register("email")

  const first = control.trigger()
  const second = control.trigger()
  eq(gates.length, 2, "both resolver runs started")

  gates[1].release()
  eq(await second, false, "second trigger returns its own answer")
  eq(control._formState.errors.email?.message, "in use", "second answer applied")

  gates[0].release()
  eq(await first, true, "first trigger still returns its own answer")
  eq(control._formState.errors.email?.message, "in use", "first answer dropped")
  eq(control._formState.isValid, false, "isValid follows the second answer")
})

await test("a submit started during a slower trigger decides and stands", async () => {
  const { gates, resolver } = gatedResolver({ 1: {}, 2: taken })
  const control = createFormControl({ defaultValues: { email: "" }, resolver })
  control.register("email")

  const outcome = []
  const triggered = control.trigger()
  const submitting = control.handleSubmit(
    () => outcome.push("valid"),
    (errors) => outcome.push(errors.email?.message)
  )()
  eq(gates.length, 2, "trigger and submit runs started")

  gates[1].release()
  await submitting
  eq(outcome.join(), "in use", "submit decided on its own answer")

  gates[0].release()
  eq(await triggered, true, "trigger returns its own answer")
  eq(control._formState.errors.email?.message, "in use", "submit's errors stand")
  eq(control._formState.isValid, false, "isValid follows the submit")
})

await test("a submit overtaken by a newer trigger still decides on its own answer", async () => {
  const { gates, resolver } = gatedResolver({ 1: taken, 2: {} })
  const control = createFormControl({ defaultValues: { email: "" }, resolver })
  control.register("email")

  const outcome = []
  const submitting = control.handleSubmit(
    () => outcome.push("valid"),
    (errors) => outcome.push(errors.email?.message)
  )()
  const triggered = control.trigger()
  eq(gates.length, 2, "submit and trigger runs started")

  gates[1].release()
  eq(await triggered, true, "trigger returns its own answer")
  eq(control._formState.isValid, true, "trigger's answer applied")

  gates[0].release()
  await submitting
  eq(outcome.join(), "in use", "submit called onInvalid with its own errors")
  eq(control._formState.isValid, true, "the newer trigger's answer stands")
  eq(control._formState.errors.email, undefined, "submit's errors not written")
  eq(control._formState.isSubmitted, true, "the submit still completed")
  eq(control._formState.isSubmitting, false, "submitting cleared")
})

/** A form whose one field has an async validate that waits on a gate per run. */
function gatedValidateForm() {
  const gates = []
  const control = createFormControl({ defaultValues: { a: "" } })
  control.register("a", {
    validate: async (v) => {
      const g = gate()
      gates.push(g)
      await g.promise
      return v === "good" ? true : "bad value"
    },
  })
  return { gates, control }
}

await test("built-in rules: of two trigger() runs, the later-started one's answer stands", async () => {
  const { gates, control } = gatedValidateForm()

  control.setValue("a", "bad")
  const first = control.trigger()
  control.setValue("a", "good")
  const second = control.trigger()
  eq(gates.length, 2, "both validate runs started")

  gates[1].release()
  eq(await second, true, "second trigger returns its own answer")
  eq(control._formState.isValid, true, "second answer applied")

  gates[0].release()
  eq(await first, false, "first trigger returns its own answer")
  eq(control._formState.errors.a, undefined, "first error dropped")
  eq(control._formState.isValid, true, "isValid follows the second answer")
})

await test("built-in rules: a field run started during trigger() beats it for that field", async () => {
  const { gates, control } = gatedValidateForm()

  control.setValue("a", "bad")
  const triggered = control.trigger()
  control.setValue("a", "good")
  const field = control._validateField("a")
  eq(gates.length, 2, "trigger and field runs started")

  gates[1].release()
  eq(await field, true, "field run answers")
  eq(control._formState.isValid, true, "field answer applied")

  gates[0].release()
  eq(await triggered, false, "trigger returns its own answer")
  eq(control._formState.errors.a, undefined, "trigger's error for the field dropped")
  eq(control._formState.isValid, true, "isValid follows the field run")
})

await test("built-in rules: trigger() leaves isValid false while a field run that overtook it is pending", async () => {
  const { gates, control } = gatedValidateForm()

  control.setValue("a", "good")
  const triggered = control.trigger()
  control.setValue("a", "bad")
  const field = control._validateField("a")
  eq(gates.length, 2, "trigger and field runs started")

  gates[0].release()
  eq(await triggered, true, "trigger returns its own answer")
  eq(control._formState.isValid, false, "validity unknown until the field run answers")

  gates[1].release()
  eq(await field, false, "field run answers")
  eq(control._formState.errors.a?.message, "bad value", "field run's error applied")
  eq(control._formState.isValid, false, "isValid follows the field run")
})

await test("built-in rules: a submit overtaken on a field hands onInvalid its own errors", async () => {
  const { gates, control } = gatedValidateForm()

  control.setValue("a", "bad")
  let received = null
  const submitting = control.handleSubmit(
    () => (received = "valid"),
    (errors) => (received = errors.a?.message ?? "no error")
  )()
  control.setValue("a", "good")
  const field = control._validateField("a")
  eq(gates.length, 2, "submit and field runs started")

  gates[0].release()
  await submitting
  eq(received, "bad value", "onInvalid got the submit's own error")
  eq(control._formState.isValid, false, "validity unknown until the field run answers")

  gates[1].release()
  eq(await field, true, "field run answers")
  eq(control._formState.isValid, true, "isValid follows the field run")
})

/* ------------------------------------------------------------------ */
/*  reset() recomputes isValid from the rules                          */
/* ------------------------------------------------------------------ */

/** Resolves once a state notification finds isValid settled to `want`. */
function settledValid(control, want) {
  return new Promise((resolve) => {
    if (control._formState.isValid === want) return resolve()
    const fn = () => {
      if (control._formState.isValid !== want) return
      control._stateListeners.delete(fn)
      resolve()
    }
    control._stateListeners.add(fn)
  })
}

await test("reset after a failed submit leaves an empty required form invalid", async () => {
  const control = createFormControl({ defaultValues: { name: "" } })
  control.register("name", { required: "Required" })

  let invalid = 0
  await control.handleSubmit(() => {}, () => invalid++)()
  eq(invalid, 1, "submit failed")
  ok(control._formState.errors.name, "required error shown before reset")

  control.reset()
  eq(control._formState.isValid, false, "isValid after reset")
  eq(Object.keys(control._formState.errors).length, 0, "no errors after reset")
  eq(control._formState.isSubmitted, false, "isSubmitted cleared")
  eq(Object.keys(control._formState.touchedFields).length, 0, "nothing touched")
})

await test("reset to defaults that pass every rule makes the form valid", async () => {
  const control = createFormControl({ defaultValues: { name: "Ada" } })
  control.register("name", { required: "Required", minLength: 2 })

  eq(control._formState.isValid, false, "unvalidated form starts invalid")
  control.reset()
  eq(control._formState.isValid, true, "isValid after reset")
  eq(Object.keys(control._formState.errors).length, 0, "no errors written")
})

await test("reset(values) judges the values it was given", async () => {
  const control = createFormControl({ defaultValues: { name: "Ada" } })
  control.register("name", { required: "Required", minLength: 2 })

  control.reset({ name: "A" })
  eq(control._formState.isValid, false, "too-short value is invalid")
  eq(control._formState.errors.name, undefined, "no error shown for it")

  control.reset({ name: "Grace" })
  eq(control._formState.isValid, true, "valid value is valid")
})

await test("reset with keepErrors stays invalid while the kept errors stand", async () => {
  const control = createFormControl({ defaultValues: { name: "" } })
  control.register("name", { required: "Required" })
  await control.handleSubmit(() => {})()

  control.setValue("name", "Ada")
  control.reset({ name: "Ada" }, { keepErrors: true })
  eq(control._formState.errors.name?.message, "Required", "error kept")
  eq(control._formState.isValid, false, "kept error keeps the form invalid")
})

await test("reset on a form with no rules makes it valid", async () => {
  const control = createFormControl({ defaultValues: { note: "" } })
  control.register("note")

  control.reset()
  eq(control._formState.isValid, true, "isValid after reset")
})

await test("an async validate rule settles isValid after reset without errors", async () => {
  const control = createFormControl({ defaultValues: { code: "" } })
  control.register("code", {
    validate: async (v) => (v === "ok" ? true : "Wrong code"),
  })

  control.reset({ code: "ok" })
  eq(control._formState.isValid, false, "invalid until the rule answers")
  await settledValid(control, true)
  eq(control._formState.isValid, true, "valid once the rule passes")

  control.reset({ code: "nope" })
  await new Promise((r) => setImmediate(r))
  eq(control._formState.isValid, false, "failing rule leaves it invalid")
  eq(control._formState.errors.code, undefined, "no error shown")
})

await test("a trigger in flight when reset runs cannot overwrite the reset's answer", async () => {
  const gates = []
  const resolver = async (values) => {
    const g = gate()
    gates.push(g)
    await g.promise
    return values.email
      ? { values, errors: {} }
      : { values, errors: { email: { type: "required", message: "Required" } } }
  }
  const control = createFormControl({ defaultValues: { email: "" }, resolver })
  control.register("email")

  const triggered = control.trigger()
  eq(gates.length, 1, "trigger's resolver run started")
  control.reset({ email: "ada@example.com" })
  eq(gates.length, 2, "reset's check started")

  gates[1].release()
  await settledValid(control, true)
  eq(control._formState.isValid, true, "reset's values pass")

  gates[0].release()
  await triggered
  eq(control._formState.isValid, true, "stale trigger answer dropped")
  eq(control._formState.errors.email, undefined, "stale trigger error dropped")
})

await test("a validation started after reset supersedes the reset's check", async () => {
  const gates = []
  const resolver = async (values) => {
    const g = gate()
    gates.push(g)
    await g.promise
    return values.email
      ? { values, errors: {} }
      : { values, errors: { email: { type: "required", message: "Required" } } }
  }
  const control = createFormControl({ defaultValues: { email: "" }, resolver })
  control.register("email")

  control.reset({ email: "ada@example.com" })
  control.setValue("email", "")
  const triggered = control.trigger()
  eq(gates.length, 2, "reset check and trigger both started")

  gates[1].release()
  await triggered
  eq(control._formState.isValid, false, "trigger's answer applied")

  gates[0].release()
  await new Promise((r) => setImmediate(r))
  eq(control._formState.isValid, false, "late reset check dropped")
  eq(control._formState.errors.email?.message, "Required", "trigger error kept")
})

await test("a submit in flight when reset runs neither submits nor marks submitted", async () => {
  const gates = []
  const resolver = async (values) => {
    const g = gate()
    gates.push(g)
    await g.promise
    return { values, errors: {} }
  }
  const control = createFormControl({ defaultValues: { email: "old" }, resolver })
  control.register("email")

  let submitted = null
  const submitting = control.handleSubmit((data) => (submitted = data))()
  control.reset({ email: "new" })
  gates.forEach((g) => g.release())
  await submitting
  await new Promise((r) => setImmediate(r))

  eq(submitted, null, "stale values not submitted")
  eq(control._formState.isSubmitted, false, "reset's isSubmitted kept")
  eq(control._formState.isSubmitting, false, "submitting cleared")
  eq(control._formState.isValid, true, "reset's answer stands")
})

await test("a reset check that throws leaves the form invalid", async () => {
  let rejected = null
  const onRejection = (e) => (rejected = e)
  process.on("unhandledRejection", onRejection)
  try {
    const control = createFormControl({
      defaultValues: { email: "ok" },
      resolver: async () => {
        throw new Error("resolver down")
      },
    })
    control.register("email")

    control.reset()
    await new Promise((r) => setImmediate(r))
    eq(control._formState.isValid, false, "isValid after a throwing check")
    eq(Object.keys(control._formState.errors).length, 0, "no errors written")
    eq(rejected, null, "no unhandled rejection")
  } finally {
    process.off("unhandledRejection", onRejection)
  }
})

await test("only the last of two quick resets sets isValid", async () => {
  const gates = []
  const control = createFormControl({ defaultValues: { code: "" } })
  control.register("code", {
    validate: async (v) => {
      const g = gate()
      gates.push(g)
      await g.promise
      return v === "ok" ? true : "Wrong code"
    },
  })

  control.reset({ code: "ok" })
  control.reset({ code: "nope" })
  eq(gates.length, 2, "both checks started")

  gates[1].release()
  gates[0].release()
  await new Promise((r) => setImmediate(r))
  eq(control._formState.isValid, false, "first reset's pass dropped")
})

/* ------------------------------------------------------------------ */
/*  A per-field run sets isValid across the whole form                 */
/* ------------------------------------------------------------------ */

/** Types `value` into a registered field the way an input event would. */
function type(reg, value) {
  return reg.onChange({ target: { type: "text", value } })
}

await test("onChange: one valid field leaves isValid false while another fails", async () => {
  const control = createFormControl({
    defaultValues: { a: "", b: "" },
    mode: "onChange",
  })
  const a = control.register("a", { required: "A required" })
  const b = control.register("b", { required: "B required" })

  await type(a, "x")
  eq(control._formState.errors.a, undefined, "a passes")
  eq(control._formState.isValid, false, "b is still empty")
  eq(control._formState.errors.b, undefined, "b's error not written")

  await type(b, "y")
  eq(control._formState.isValid, true, "both filled")

  await type(a, "")
  eq(control._formState.errors.a?.message, "A required", "a fails again")
  eq(control._formState.isValid, false, "clearing one makes it invalid")
})

await test("trigger(name) judges the form but writes only that field's error", async () => {
  const control = createFormControl({ defaultValues: { a: "x", b: "" } })
  control.register("a", { required: true })
  control.register("b", { required: true })

  eq(await control.trigger("a"), true, "a passes")
  eq(control._formState.isValid, false, "b still fails")
  eq(control._formState.errors.b, undefined, "b's error not written")

  control.setValue("b", "y")
  await control.trigger("a")
  eq(control._formState.isValid, true, "valid once b passes too")
})

await test("trigger([names]) judges the form but writes only those fields' errors", async () => {
  const control = createFormControl({ defaultValues: { a: "x", b: "y", c: "" } })
  for (const n of ["a", "b", "c"]) control.register(n, { required: true })

  eq(await control.trigger(["a", "b"]), true, "a and b pass")
  eq(control._formState.isValid, false, "c still fails")
  eq(control._formState.errors.c, undefined, "c's error not written")

  control.setValue("c", "z")
  await control.trigger(["a", "b"])
  eq(control._formState.isValid, true, "valid once c passes too")
})

await test("the whole-form check does not re-run the rule of the field that ran", async () => {
  let calls = 0
  const control = createFormControl({ defaultValues: { a: "" }, mode: "onChange" })
  const a = control.register("a", {
    validate: async (v) => {
      calls++
      return v === "ok" || "bad"
    },
  })
  control.register("b")

  await type(a, "ok")
  eq(calls, 1, "a's validate ran once")
  eq(control._formState.isValid, true, "form valid")
})

await test("the whole-form check awaits another field's async rule, newest check wins", async () => {
  const gates = []
  const answers = []
  const control = createFormControl({ defaultValues: { a: "", b: "" }, mode: "onChange" })
  const a = control.register("a", { required: true })
  control.register("b", {
    validate: async () => {
      const g = gate()
      gates.push(g)
      await g.promise
      return answers[gates.indexOf(g)]
    },
  })
  answers.push("b taken", true)

  const first = type(a, "x")
  await new Promise((r) => setImmediate(r))
  const second = type(a, "xy")
  await new Promise((r) => setImmediate(r))
  eq(gates.length, 2, "each run checked b")
  eq(control._formState.isValid, false, "keeps its last answer while b's rule is pending")

  gates[1].release()
  await second
  await new Promise((r) => setImmediate(r))
  eq(control._formState.isValid, true, "the newer check passed")

  gates[0].release()
  await first
  await new Promise((r) => setImmediate(r))
  eq(control._formState.isValid, true, "the older check's failure is dropped")
  eq(control._formState.errors.b, undefined, "the check wrote no error")
})

await test("a rule that throws during the whole-form check leaves the form invalid", async () => {
  const control = createFormControl({ defaultValues: { a: "", b: "" }, mode: "onChange" })
  const a = control.register("a", { required: true })
  control.register("b", {
    validate: async () => {
      throw new Error("service down")
    },
  })

  await type(a, "x")
  eq(control._formState.isValid, false, "no answer from b, so not valid")
  eq(control._formState.errors.a, undefined, "a's own run still landed")
})

await test("a field's own error shows before another field's slow rule answers", async () => {
  const g = gate()
  const control = createFormControl({ defaultValues: { a: "", b: "" }, mode: "onChange" })
  const a = control.register("a", { required: "A required" })
  control.register("b", { validate: () => g.promise })
  await type(a, "")
  eq(control._formState.errors.a?.message, "A required", "a fails first")

  const seen = []
  control._stateListeners.add(() =>
    seen.push(`${control._formState.errors.a ? "error" : "clear"}:${control._formState.isValid}`)
  )
  const typing = type(a, "x")
  await new Promise((r) => setImmediate(r))
  eq(seen.join(), "clear:false", "a's error cleared while b's rule is pending")

  g.release(true)
  await typing
  await new Promise((r) => setImmediate(r))
  eq(seen.at(-1), "clear:true", "isValid follows once b answers, with its own notify")
})

await test("a field's own onChange callback does not wait on another field's slow rule", async () => {
  const g = gate()
  const control = createFormControl({ defaultValues: { a: "", b: "" }, mode: "onChange" })
  let called = 0
  const a = control.register("a", { onChange: () => called++ })
  control.register("b", { validate: () => g.promise })
  const typing = a.onChange({ target: { type: "text", value: "x" } })
  await new Promise((r) => setImmediate(r))
  eq(called, 1, "a's onChange ran once a's own rules answered")
  g.release(true)
  await typing
})

await test("a validity check keeps the last answer while it waits", async () => {
  const g = gate()
  const control = createFormControl({ defaultValues: { a: "x", b: "y" }, mode: "onChange" })
  const a = control.register("a", { required: true })
  control.register("b", { validate: () => g.promise })
  g.release(true)
  await control.trigger()
  eq(control._formState.isValid, true, "valid to start")

  const slow = gate()
  control.register("b", { validate: () => slow.promise })
  const typing = type(a, "xy")
  await new Promise((r) => setImmediate(r))
  eq(control._formState.isValid, true, "no blink to false while b is re-checked")
  slow.release(true)
  await typing
  eq(control._formState.isValid, true, "still valid")
})

await test("trigger() with a name given twice still settles isValid", async () => {
  const control = createFormControl({ defaultValues: { a: "x", b: "" } })
  control.register("a", { required: true })
  control.register("b", { required: true })
  control.setValue("b", "y")

  eq(await control.trigger(["a", "a"]), true, "a passes")
  eq(control._formState.isValid, true, "isValid settled")
})

await test("clearErrors does not make a failing form valid", async () => {
  const control = createFormControl({ defaultValues: { a: "", b: "" } })
  control.register("a", { required: true })
  control.register("b", { required: true })
  await control.trigger()
  eq(control._formState.isValid, false, "both fail")

  control.clearErrors()
  eq(Object.keys(control._formState.errors).length, 0, "messages cleared")
  eq(control._formState.isValid, false, "still invalid")

  control.setValue("a", "x")
  control.setValue("b", "y")
  control.clearErrors("a")
  eq(control._formState.isValid, true, "valid once the values pass")
})

/* ------------------------------------------------------------------ */
/*  A field leaves with its input                                      */
/* ------------------------------------------------------------------ */

/** Lets the microtask that drops detached fields run. */
const afterCommit = () => new Promise((r) => setImmediate(r))

const input = () => ({ nodeName: "INPUT", type: "text", value: "" })

await test("a field whose input unmounts stops being validated", async () => {
  const control = createFormControl({ defaultValues: { a: "", b: "y" } })
  const a = control.register("a", { required: "A required" })
  control.register("b", { required: true })
  a.ref(input())

  let outcome = null
  const submit = control.handleSubmit(
    () => (outcome = "valid"),
    (errors) => (outcome = Object.keys(errors).join())
  )
  await submit()
  eq(outcome, "a", "a's rule blocks the submit while it is mounted")

  a.ref(null)
  await afterCommit()
  eq(control._fields.a, undefined, "the field is dropped")
  eq(control._formState.errors.a, undefined, "its error went with it")
  eq(control._formState.isValid, true, "the rest of the form is valid")
  eq(control.getValues("a"), "", "its value stays")

  await submit()
  eq(outcome, "valid", "the submit passes without it")
})

await test("a rule still running when its input unmounts writes no error", async () => {
  const g = gate()
  const control = createFormControl({ defaultValues: { a: "", b: "y" }, mode: "onChange" })
  const a = control.register("a", { validate: () => g.promise })
  control.register("b", { required: true })
  a.ref(input())

  const typing = type(a, "bad")
  a.ref(null)
  await afterCommit()
  eq(control._fields.a, undefined, "dropped mid-run")

  g.release("bad value")
  await typing
  eq(control._formState.errors.a, undefined, "no error for a field that is gone")
  eq(control._formState.isValid, true, "the rest of the form is valid")
})

await test("an input that comes back brings its rules back", async () => {
  const control = createFormControl({ defaultValues: { a: "" } })
  const shown = control.register("a", { required: "A required" })
  shown.ref(input())
  shown.ref(null)
  await afterCommit()
  eq(control._fields.a, undefined, "dropped while hidden")

  control.register("a", { required: "A required" }).ref(input())
  await afterCommit()
  eq(await control.trigger(), false, "a's rule applies again")
  eq(control._formState.errors.a?.message, "A required", "with its message")
})

await test("a re-render's ref swap keeps the field, its rules and its place", async () => {
  const control = createFormControl({ defaultValues: { a: "", b: "" } })
  const el = input()
  const before = control.register("a", { required: true })
  before.ref(el)
  control.register("b").ref(input())

  // React detaches the old callback, then attaches the new one, in one commit.
  const after = control.register("a", { required: true })
  before.ref(null)
  after.ref(el)
  await afterCommit()

  eq(control._fields.a?._ref, el, "still registered and attached")
  eq(Object.keys(control._fields).join(), "a,b", "order kept")
  eq(await control.trigger(), false, "a's rule still applies")
})

await test("a detached ref that the field no longer holds leaves it alone", async () => {
  const control = createFormControl({ defaultValues: { color: "" } })
  const first = control.register("color", { required: true })
  const second = control.register("color", { required: true })
  first.ref(input())
  const kept = input()
  second.ref(kept)

  first.ref(null)
  await afterCommit()
  eq(control._fields.color?._ref, kept, "the other input still holds the field")
})

await test("dropping the only failing field notifies a valid form", async () => {
  const control = createFormControl({ defaultValues: { a: "", b: "y" }, mode: "onChange" })
  const a = control.register("a", { required: true })
  const b = control.register("b", { required: true })
  a.ref(input())
  b.ref(input())
  await type(a, "")
  eq(control._formState.isValid, false, "a fails")

  let notified = false
  control._stateListeners.add(() => (notified = control._formState.isValid))
  a.ref(null)
  await afterCommit()
  eq(notified, true, "listeners saw isValid turn true")
})

/* ------------------------------------------------------------------ */
/*  Native radio groups                                               */
/* ------------------------------------------------------------------ */

const radio = (value) => ({ nodeName: "INPUT", type: "radio", value, checked: false })

/** Registers one radio per value under "color", as `{...register("color", options)}` on each. */
function radioGroup(control, values, options) {
  return values.map((value) => {
    const reg = control.register("color", options)
    const el = radio(value)
    reg.ref(el)
    return { reg, el }
  })
}

/** What a click does in the browser: checks one radio, unchecks the rest, fires change on it. */
function pick(group, i) {
  group.forEach((r, j) => (r.el.checked = i === j))
  return group[i].reg.onChange({ target: group[i].el })
}

async function submitted(control) {
  let values
  await control.handleSubmit((v) => (values = v))()
  return values
}

await test("radio group: registering keeps each value and checks the default", () => {
  const control = createFormControl({ defaultValues: { color: "b" } })
  const group = radioGroup(control, ["a", "b", "c"])
  eq(group.map((r) => r.el.value).join(), "a,b,c", "values untouched")
  eq(group.map((r) => r.el.checked).join(), "false,true,false", "default checked")
})

await test("radio group: submit sends the radio the user picked", async () => {
  const control = createFormControl({ defaultValues: { color: "b" } })
  const group = radioGroup(control, ["a", "b", "c"])
  await pick(group, 0)
  eq((await submitted(control)).color, "a")
})

await test("radio group: none checked submits the form's value", async () => {
  const control = createFormControl({ defaultValues: { color: "" } })
  radioGroup(control, ["a", "b"])
  eq((await submitted(control)).color, "")
})

await test("radio group: setValue and reset check the matching radio", () => {
  const control = createFormControl({ defaultValues: { color: 2 } })
  const group = radioGroup(control, ["1", "2", "3"])
  eq(group[1].el.checked, true, "a number default checks its radio")
  control.setValue("color", "1")
  eq(group.map((r) => r.el.checked).join(), "true,false,false", "setValue")
  control.reset()
  eq(group.map((r) => r.el.checked).join(), "false,true,false", "reset")
  control.reset({ color: null })
  eq(group.some((r) => r.el.checked), false, "null unchecks all")
})

await test("radio group: a re-render's detach and reattach keeps the field", async () => {
  const control = createFormControl({ defaultValues: { color: "a" } })
  const group = radioGroup(control, ["a", "b", "c"])
  for (const r of group) r.reg.ref(null)
  for (const r of group) r.reg.ref(r.el)
  await afterCommit()
  ok(control._fields.color, "field kept")
  control.setValue("color", "c")
  eq(group.map((r) => r.el.checked).join(), "false,false,true", "every radio still driven")
})

await test("radio group: unmounting the last radio keeps the field on the rest", async () => {
  const control = createFormControl({ defaultValues: { color: "" } })
  const group = radioGroup(control, ["a", "b", "c"])
  group[2].reg.ref(null)
  await afterCommit()
  ok(control._fields.color, "field kept")
  control.setValue("color", "b")
  eq(group[1].el.checked, true, "remaining radios still driven")
  for (const r of group.slice(0, 2)) r.reg.ref(null)
  await afterCommit()
  eq(control._fields.color, undefined, "dropped once every radio is gone")
})

await test("radio group: one shared register() drops the field when every radio unmounts", async () => {
  const control = createFormControl({ defaultValues: { color: "" } })
  const reg = control.register("color", { required: "pick one" })
  reg.ref(radio("a"))
  reg.ref(radio("b"))
  reg.ref(null)
  reg.ref(null)
  await afterCommit()
  eq(control._fields.color, undefined, "dropped once every radio is gone")
  let called = false
  await control.handleSubmit(() => (called = true))()
  eq(called, true, "an unmounted group no longer blocks submit")
})

await test("radio group: a shared register() keeps the radio still mounted when another unmounts", async () => {
  const control = createFormControl({ defaultValues: { color: "a" } })
  const reg = control.register("color")
  const a = radio("a")
  const b = radio("b")
  const dropA = reg.ref(a)
  reg.ref(b)
  eq(a.checked, true, "default checked")
  // React 19 calls a stable ref's returned cleanup for the one node that left, instead of ref(null).
  dropA()
  await afterCommit()
  b.checked = true
  await reg.onChange({ target: b })
  eq((await submitted(control)).color, "b", "submit sends the mounted pick")
  control.setValue("color", "b")
  eq(b.checked, true, "setValue still drives the mounted radio")
})

await test("radio group: valueAsNumber stores the picked radio's number on change and submit", async () => {
  const control = createFormControl({ defaultValues: { color: 1 } })
  const group = radioGroup(control, ["1", "2", "3"], { valueAsNumber: true })
  eq(group[0].el.checked, true, "a number default checks its radio")
  await pick(group, 1)
  eq(control.getValues("color"), 2, "change")
  eq((await submitted(control)).color, 2, "submit")
})

await test("radio group: valueAsNumber with none checked submits the form's value", async () => {
  const control = createFormControl({ defaultValues: { color: null } })
  radioGroup(control, ["1", "2"], { valueAsNumber: true })
  eq((await submitted(control)).color, null)
})

await test("valueAsNumber: a number input submits its number, and NaN when empty", async () => {
  const control = createFormControl({ defaultValues: { age: 0 } })
  const reg = control.register("age", { valueAsNumber: true })
  const el = { nodeName: "INPUT", type: "number" }
  reg.ref(el)
  Object.assign(el, { value: "42", valueAsNumber: 42 })
  eq((await submitted(control)).age, 42, "submit reads the typed number")
  Object.assign(el, { value: "", valueAsNumber: NaN })
  await reg.onChange({ target: el })
  eq(control.getValues("age"), NaN, "change on an empty input")
  eq((await submitted(control)).age, NaN, "submit of an empty input")
})

await test("radio group: valueAsNumber reads a radio with an empty value as NaN, not 0", async () => {
  const control = createFormControl({ defaultValues: { color: 1 } })
  const group = radioGroup(control, ["", "1"], { valueAsNumber: true })
  await pick(group, 0)
  eq((await submitted(control)).color, NaN)
})

await test("valueAsNumber: required rejects an empty number input on change and submit, min skips it", async () => {
  const control = createFormControl({ mode: "onChange", defaultValues: { age: 30 } })
  const reg = control.register("age", { valueAsNumber: true, required: "Required", min: 18 })
  const el = { nodeName: "INPUT", type: "number" }
  reg.ref(el)
  Object.assign(el, { value: "", valueAsNumber: NaN })
  await reg.onChange({ target: el })
  eq(control._formState.errors.age?.type, "required", "change")
  let called = false
  await control.handleSubmit(() => (called = true))()
  eq(called, false, "submit blocked")
  eq(control._formState.errors.age?.type, "required", "submit")

  const optional = createFormControl({ defaultValues: { age: NaN } })
  optional.register("age", { valueAsNumber: true, min: 18 })
  eq(await optional.trigger("age"), true, "an empty optional field passes min")
})

await test("valueAsNumber: a filled text input passes required and submits its number", async () => {
  const control = createFormControl({ defaultValues: { age: 0 } })
  const reg = control.register("age", { valueAsNumber: true, required: "Required" })
  const el = { nodeName: "INPUT", type: "text", valueAsNumber: NaN }
  reg.ref(el)
  el.value = "42"
  await reg.onChange({ target: el })
  let values
  await control.handleSubmit((v) => (values = v))()
  eq(control._formState.errors.age?.type, undefined, "no required error")
  eq(values?.age, 42, "submit")
})

await test("valueAsNumber: a whitespace-only text input reads as NaN, not 0", async () => {
  const control = createFormControl({ defaultValues: { age: 0 } })
  const reg = control.register("age", { valueAsNumber: true, required: "Required" })
  const el = { nodeName: "INPUT", type: "text", value: "", valueAsNumber: NaN }
  reg.ref(el)
  el.value = "   "
  await reg.onChange({ target: el })
  eq(Number.isNaN(control.getValues("age")), true, "change")
  let called = false
  await control.handleSubmit(() => (called = true))()
  eq(called, false, "submit blocked")
  eq(control._formState.errors.age?.type, "required", "submit")
})

await test("valueAsNumber: a date input keeps its timestamp and passes required", async () => {
  const control = createFormControl({ defaultValues: { day: null } })
  const reg = control.register("day", { valueAsNumber: true, required: "Required" })
  const el = { nodeName: "INPUT", type: "date", value: "", valueAsNumber: NaN }
  reg.ref(el)
  const day = Date.UTC(2026, 11, 14)
  Object.assign(el, { value: "2026-12-14", valueAsNumber: day })
  await reg.onChange({ target: el })
  eq(control.getValues("day"), day, "change")
  let values
  await control.handleSubmit((v) => (values = v))()
  eq(control._formState.errors.day?.type, undefined, "no required error")
  eq(values?.day, day, "submit")
})

await test("valueAsNumber: a select submits the picked option's number", async () => {
  const control = createFormControl({ defaultValues: { n: 1 } })
  const reg = control.register("n", { valueAsNumber: true })
  const el = { nodeName: "SELECT", type: "select-one", value: "1" }
  reg.ref(el)
  el.value = "2"
  await reg.onChange({ target: el })
  eq((await submitted(control)).n, 2)
})

await test("valueAsNumber: a checkbox stores its checked state on change and submit", async () => {
  const control = createFormControl({ defaultValues: { agree: false } })
  const reg = control.register("agree", { valueAsNumber: true })
  const el = { nodeName: "INPUT", type: "checkbox", checked: false, value: "on", valueAsNumber: NaN }
  reg.ref(el)
  el.checked = true
  await reg.onChange({ target: el })
  eq(control.getValues("agree"), true, "change")
  eq((await submitted(control)).agree, true, "submit")
})

await test("valueAsDate: a date input submits its Date", async () => {
  const control = createFormControl({ defaultValues: { day: null } })
  const day = new Date(Date.UTC(2026, 11, 14))
  control.register("day", { valueAsDate: true }).ref({ nodeName: "INPUT", type: "date", value: "2026-12-14", valueAsDate: day })
  eq((await submitted(control)).day?.getTime(), day.getTime())
})

await test("min and max: an empty optional field passes both", async () => {
  for (const value of ["", null, undefined]) {
    const control = createFormControl({ defaultValues: { age: value } })
    control.register("age", { min: 18, max: { value: 99, message: "Too old" } })
    eq(await control.trigger("age"), true, `trigger for ${JSON.stringify(value)}`)
    eq(control._formState.errors.age, undefined, `no error for ${JSON.stringify(value)}`)
    control.reset()
    eq(control._formState.isValid, true, `isValid for ${JSON.stringify(value)}`)
  }
})

await test("min and max: a value outside the range fails with the rule's message", async () => {
  const control = createFormControl({ defaultValues: { age: "17" } })
  control.register("age", { min: 18, max: { value: 99, message: "Too old" } })
  eq(await control.trigger("age"), false, "below min")
  eq(control._formState.errors.age?.message, "Minimum is 18")

  control.setValue("age", "100")
  eq(await control.trigger("age"), false, "above max")
  eq(control._formState.errors.age?.message, "Too old")

  control.setValue("age", "0")
  eq(await control.trigger("age"), false, "zero is a value, not empty")
  eq(control._formState.errors.age?.type, "min")
})

await test("min with required: an empty field fails as required", async () => {
  const control = createFormControl({ defaultValues: { age: "" } })
  control.register("age", { required: "Required", min: 18 })
  eq(await control.trigger("age"), false)
  eq(control._formState.errors.age?.type, "required")
})

await test("minLength: an empty optional field passes", async () => {
  for (const value of ["", null, undefined]) {
    const control = createFormControl({ defaultValues: { name: value } })
    control.register("name", { minLength: 3 })
    eq(await control.trigger("name"), true, `trigger for ${JSON.stringify(value)}`)
    eq(control._formState.errors.name, undefined, `no error for ${JSON.stringify(value)}`)
    control.reset()
    eq(control._formState.isValid, true, `isValid for ${JSON.stringify(value)}`)
  }
})

await test("minLength: a short value fails with the rule's message", async () => {
  const control = createFormControl({ defaultValues: { name: "a" } })
  control.register("name", { minLength: 3 })
  eq(await control.trigger("name"), false, "default message")
  eq(control._formState.errors.name?.message, "Min length is 3")

  control.setValue("name", "abc")
  eq(await control.trigger("name"), true, "a value at the limit passes")

  const custom = createFormControl({ defaultValues: { name: " " } })
  custom.register("name", { minLength: { value: 3, message: "Too short" } })
  eq(await custom.trigger("name"), false, "whitespace is a value, not empty")
  eq(custom._formState.errors.name?.message, "Too short")
})

await test("minLength with required: an empty field fails as required", async () => {
  const control = createFormControl({ defaultValues: { name: "" } })
  control.register("name", { required: "Required", minLength: 3 })
  eq(await control.trigger("name"), false)
  eq(control._formState.errors.name?.type, "required")
})

/* ------------------------------------------------------------------ */
/*  Development warning: an error no registered field shows           */
/* ------------------------------------------------------------------ */

function unshownControl() {
  const control = createFormControl({
    defaultValues: { emial: "", name: "", pets: [] },
    resolver: async () => ({
      values: {},
      errors: {
        email: { type: "too_small", message: "Email required" },
        name: { type: "too_small", message: "Name required" },
        pets: { type: "too_small", message: "Add a pet" },
        root: { type: "custom", message: "Fix the form" },
      },
    }),
  })
  control.register("emial")
  control.register("name")
  return control
}

async function submitWarnings(control, times = 1) {
  const warn = console.warn
  const seen = []
  console.warn = (message) => seen.push(message)
  try {
    for (let i = 0; i < times; i++) await control.handleSubmit(() => {})()
  } finally {
    console.warn = warn
  }
  return seen
}

await test("an invalid submit warns once about an error no registered field shows", async () => {
  const seen = await submitWarnings(unshownControl(), 2)
  eq(seen.length, 1, "one warning: registered, array-valued and root errors are left alone")
  ok(seen[0].includes('"email"') && seen[0].includes("Email required"), "names the path and message")
})

await test("the unshown-error warning names a nested path, and a registered child stands for its parent", async () => {
  const control = createFormControl({
    resolver: async () => ({
      values: {},
      errors: {
        address: { city: { type: "too_small", message: "City required" } },
        range: { type: "custom", message: "End before start" },
      },
    }),
  })
  control.register("range.start")
  const seen = await submitWarnings(control)
  eq(seen.length, 1)
  ok(seen[0].includes('"address.city"'), "names the dotted path")
})

await test("an array-level error under root is left alone, a field named root is not", async () => {
  const control = createFormControl({
    defaultValues: { pets: [{ tag: "rex" }], tree: {} },
    resolver: async () => ({
      values: {},
      errors: {
        pets: { root: { type: "too_small", message: "Add a second pet" } },
        tree: { root: { type: "too_small", message: "Root required" } },
      },
    }),
  })
  control.register("pets.0.tag")
  const seen = await submitWarnings(control)
  eq(seen.length, 1)
  ok(seen[0].includes('"tree.root"'))
})

await test("the unshown-error warning is silent in production", async () => {
  const env = process.env.NODE_ENV
  process.env.NODE_ENV = "production"
  try {
    eq((await submitWarnings(unshownControl())).length, 0)
  } finally {
    if (env === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = env
  }
})

await test("an invalid submit reaches onInvalid where process does not exist", async () => {
  const held = Object.getOwnPropertyDescriptor(globalThis, "process")
  let got
  Object.defineProperty(globalThis, "process", { value: undefined, configurable: true })
  try {
    await unshownControl().handleSubmit(() => {}, (errors) => (got = errors))()
  } finally {
    Object.defineProperty(globalThis, "process", held)
  }
  eq(got?.email?.message, "Email required")
})

await test("a fresh ref leaves a half-typed number alone", async () => {
  const control = createFormControl({ defaultValues: { price: 0 } })
  const options = { valueAsNumber: true }
  const el = { nodeName: "INPUT", type: "number", value: "0", valueAsNumber: 0 }
  control.register("price", options).ref(el)
  Object.assign(el, { value: "1.", valueAsNumber: 1 })
  const reg = control.register("price", options)
  await reg.onChange({ target: el })
  eq(control.getValues("price"), 1, "the stored value has no decimal point")
  reg.ref(el)
  eq(el.value, "1.", "the input keeps it")

  Object.assign(el, { type: "text", value: "", valueAsNumber: NaN })
  await reg.onChange({ target: el })
  reg.ref(el)
  eq(el.value, "", "a cleared text input does not turn into NaN")
})

await test("a fresh ref still writes a value the input does not show", () => {
  const control = createFormControl({ defaultValues: { name: "Ada" } })
  const el = { nodeName: "INPUT", type: "text", value: "" }
  control.register("name").ref(el)
  eq(el.value, "Ada")
})

await test("valueAsDate: a Date default, setValue and reset reach the input as a date", () => {
  const first = new Date("2026-12-14")
  const second = new Date("2026-12-15")
  const control = createFormControl({ defaultValues: { day: first } })
  const el = { nodeName: "INPUT", type: "date", value: "", valueAsDate: null }
  control.register("day", { valueAsDate: true }).ref(el)
  eq(el.valueAsDate?.getTime(), first.getTime(), "default")
  control.setValue("day", second)
  eq(el.valueAsDate?.getTime(), second.getTime(), "setValue")
  control.reset()
  eq(el.valueAsDate?.getTime(), first.getTime(), "reset")
  eq(el.value, "", "no Date was written as text")
})

await test("submit hands over the values its rules judged, not a later edit", async () => {
  const control = createFormControl({ defaultValues: { email: "free@x.io", code: "1" } })
  const slow = gate()
  const seen = []
  control.register("email", { validate: () => slow.promise })
  control.register("code", { validate: (value, values) => seen.push(value, values.email) > 0 })
  let sent
  const submit = control.handleSubmit((v) => (sent = v))()
  control.setValue("email", "taken@x.io")
  control.setValue("code", "2")
  slow.release(true)
  await submit
  eq(sent?.email, "free@x.io", "the approved email")
  eq(sent?.code, "1", "and the code it was submitted with")
  eq(seen.slice(0, 2).join(), "1,free@x.io", "a later rule judges the same copy, before any check of the edit")
  eq(control.getValues("email"), "taken@x.io", "the edit stays in the form")
})

await test("setValue on a group updates, validates and submits the inputs inside it", async () => {
  const control = createFormControl({ defaultValues: { address: { city: "Old", zip: "1" } } })
  const city = { nodeName: "INPUT", type: "text", value: "" }
  const zip = { nodeName: "INPUT", type: "text", value: "" }
  control.register("address.city").ref(city)
  control.register("address.zip", { required: "Zip" }).ref(zip)
  eq(city.value, "Old", "precondition")
  control.setValue("address", { city: "New" }, { shouldValidate: true })
  await new Promise((r) => setTimeout(r))
  eq(city.value, "New", "input inside the group")
  eq(zip.value, "", "an input the new group leaves out is emptied")
  eq(control._formState.errors.address?.zip?.message, "Zip", "shouldValidate reaches the group's fields")
  control.setValue("address.zip", "2")
  eq((await submitted(control)).address.city, "New", "submit")
})

await test("an input a group setValue empties stays empty after a render", async () => {
  for (const value of [{ city: "New" }, null]) {
    const control = createFormControl({ defaultValues: { address: { city: "Old", zip: "1" } } })
    const zip = { nodeName: "INPUT", type: "text", value: "" }
    control.register("address.zip").ref(zip)
    control.setValue("address", value)
    eq(zip.value, "", "precondition: emptied")
    control.register("address.zip").ref(zip)
    eq(zip.value, "", "still empty after the next render")
    eq((await submitted(control)).address.zip, "", "and submitted empty")
  }
})

await test("an input a list setValue empties stays empty after a render", async () => {
  for (const [value, sent] of [[["x"], '["x",""]'], [null, '[null,""]']]) {
    const control = createFormControl({ defaultValues: { tags: ["a", "b"] } })
    const el = { nodeName: "INPUT", type: "text", value: "" }
    control.register("tags.1").ref(el)
    eq(el.value, "b", "precondition: the default is shown")
    control.setValue("tags", value)
    eq(el.value, "", "precondition: emptied")
    control.register("tags.1").ref(el)
    eq(el.value, "", "still empty after the next render")
    eq(JSON.stringify((await submitted(control)).tags), sent, "the input on the page is what submit reads")
  }
})

await test("a field setValue cleared is not seeded again", () => {
  const control = createFormControl({ defaultValues: { a: "A" } })
  const el = { nodeName: "INPUT", type: "text", value: "" }
  control.register("b", { value: "B" }).ref(el)
  eq(el.value, "B")
  control.setValue("b", undefined)
  control.register("b", { value: "B" }).ref(el)
  eq(el.value, "")
  control.setValue("b", "C")
  control.register("b", { value: "B" }).ref(el)
  eq(el.value, "C", "and takes the next value")
})

await test("a registered group setValue clears stays cleared after a render", async () => {
  const control = createFormControl({ defaultValues: { address: { city: "Old" } } })
  const city = { nodeName: "INPUT", type: "text", value: "" }
  const render = () => {
    control.register("address")
    control.register("address.city").ref(city)
  }
  render()
  eq(city.value, "Old", "precondition: the default is shown")
  control.setValue("address", undefined)
  eq(city.value, "", "precondition: setValue emptied it")
  render()
  eq(city.value, "", "still empty after the next render")
  eq((await submitted(control)).address.city, "", "and submitted empty")
})

await test("a row added where one was dropped is seeded like any other", async () => {
  const control = createFormControl({ defaultValues: { rows: [{ id: "a" }, { id: "b" }] } })
  const mount = (i) => {
    const el = { nodeName: "INPUT", type: "text", value: "" }
    const detach = control.register(`rows.${i}.qty`, { value: "1" }).ref(el)
    return { el, detach }
  }
  mount(0)
  const second = mount(1)
  eq(second.el.value, "1", "precondition: a new row is seeded")
  control.setValue("rows", control.getValues("rows").slice(0, 1))
  second.detach()
  await Promise.resolve()
  eq("rows.1.qty" in control._fields, false, "precondition: the dropped row's field is gone")
  control.setValue("rows", [...control.getValues("rows"), { id: "c" }])
  eq(mount(1).el.value, "1", "the added row is seeded too")
  eq((await submitted(control)).rows[1].qty, "1", "and submits its value")
})

await test("trigger() on another field keeps a text-default date's pending error", async () => {
  const control = createFormControl({ mode: "onBlur", defaultValues: { day: "2026-05-04", note: "" } })
  const slow = gate()
  const day = control.register("day", {
    valueAsDate: true,
    validate: async () => ((await slow.promise), "Wrong"),
  })
  day.ref({ nodeName: "INPUT", type: "date", value: "2026-05-04", valueAsDate: new Date("2026-05-04") })
  control.register("note").ref({ nodeName: "INPUT", type: "text", value: "" })
  const blurred = day.onBlur()
  await control.trigger("note")
  slow.release()
  await blurred
  eq(control._formState.errors.day?.message, "Wrong")
})

await test("a field edited while a submit awaits an earlier one shows no error for its old value", async () => {
  const control = createFormControl({ defaultValues: { a: "", b: "" } })
  const slow = gate()
  const el = { nodeName: "INPUT", type: "text", value: "" }
  control.register("a", { validate: () => slow.promise })
  const b = control.register("b", { validate: (v) => v !== "" || "Empty" })
  b.ref(el)
  let judged
  const submit = control.handleSubmit(() => {}, (errors) => (judged = errors.b?.message))()
  el.value = "filled"
  await b.onChange({ target: el })
  slow.release(true)
  await submit
  eq(judged, "Empty", "precondition: the submit judged the old value")
  eq(control._formState.errors.b, undefined)
})

await test("an edit its own handler rewrites clears the error it fixed", async () => {
  const control = createFormControl({ mode: "onChange", defaultValues: { code: "" } })
  const el = { nodeName: "INPUT", type: "text", value: "" }
  const reg = control.register("code", { required: "Required" })
  reg.ref(el)
  await reg.onChange({ target: el })
  eq(control._formState.errors.code?.message, "Required", "precondition: the empty field shows its error")
  el.value = "ab"
  const change = reg.onChange({ target: el })
  control.setValue("code", el.value.toUpperCase())
  await change
  await new Promise((r) => setTimeout(r))
  eq(control.getValues("code"), "AB", "precondition: the field holds the rewritten value")
  eq(control._formState.errors.code?.message, undefined, "the old error is gone")
  eq(control._formState.isValid, true, "and the form is valid")
})

await test("an edit its handler rewrites drops the old error even when the first draft fails", async () => {
  const control = createFormControl({ mode: "onChange", defaultValues: { code: "" } })
  const el = { nodeName: "INPUT", type: "text", value: "" }
  const reg = control.register("code", { required: "Required", pattern: /^[A-Z]+$/ })
  reg.ref(el)
  await reg.onChange({ target: el })
  eq(control._formState.errors.code?.message, "Required", "precondition: the empty field shows its error")
  el.value = "ab"
  const change = reg.onChange({ target: el })
  control.setValue("code", "AB")
  await change
  eq(control._formState.errors.code, undefined)
  eq(control._formState.isValid, true)
})

await test("min: a date field's text is held to a timestamp limit", async () => {
  const control = createFormControl({ defaultValues: { day: "2020-01-01" } })
  control.register("day", { min: Date.parse("2026-01-01") })
  await control.trigger("day")
  eq(control._formState.errors.day?.type, "min")
})

await test("reset and late data still seed a registered field", async () => {
  const input = () => ({ nodeName: "INPUT", type: "text", value: "" })
  const control = createFormControl()
  const id = input()
  control.register("id", { value: "42" }).ref(id)
  eq(id.value, "42", "precondition: seeded on first render")
  control.setValue("id", undefined)
  control.reset()
  control.register("id", { value: "42" }).ref(id)
  eq(id.value, "42", "value option after reset")
  eq((await submitted(control)).id, "42", "submitted after reset")

  const kept = createFormControl({ defaultValues: { a: "A", b: "B" } })
  const b = input()
  kept.register("b").ref(b)
  kept.reset({ a: "X" }, { keepDefaultValues: true })
  kept.register("b").ref(b)
  eq(b.value, "B", "kept default after reset(values)")

  const late = createFormControl()
  const name = input()
  late.register("name", { value: undefined }).ref(name)
  late.register("name", { value: "Ada" }).ref(name)
  eq(name.value, "Ada", "value that arrives after the first render")
})

await test("a group setValue leaves the caller's object alone and no radio picked", async () => {
  const control = createFormControl({ defaultValues: { pick: { color: "a", name: "x" } } })
  const radio = { nodeName: "INPUT", type: "radio", value: "a", checked: false }
  control.register("pick.color").ref(radio)
  eq(radio.checked, true, "precondition: the default is picked")
  const next = { name: "y" }
  control.setValue("pick", next)
  control.register("pick.color").ref(radio)
  eq(radio.checked, false)
  eq((await submitted(control)).pick.color, undefined)
  eq(Object.keys(next).join(), "name")
})

await test("setValue on a list drops the rows it no longer has", async () => {
  const control = createFormControl({ defaultValues: { rows: [{ n: "a" }, { n: "b" }] } })
  for (const i of [0, 1]) control.register(`rows.${i}.n`).ref({ nodeName: "INPUT", type: "text", value: "" })
  control.setValue("rows", [{ n: "c" }])
  eq(JSON.stringify(control.getValues("rows")), '[{"n":"c"}]')
})

await test("setValue on a list of plain values drops the rows it no longer has", () => {
  for (const [value, stored] of [[["x"], '["x"]'], [[], "[]"], [null, "null"]]) {
    const control = createFormControl({ defaultValues: { tags: ["a", "b"] } })
    for (const i of [0, 1])
      control.register(`tags.${i}`).ref({ nodeName: "INPUT", type: "text", value: "" })
    control.setValue("tags", value)
    eq(JSON.stringify(control.getValues("tags")), stored)
  }
})

await test("a group setValue empties a field with a number for a name", () => {
  const control = createFormControl({ defaultValues: { stock: { 42: "5", 43: "6" } } })
  const el = { nodeName: "INPUT", type: "text", value: "" }
  control.register("stock.42").ref(el)
  control.setValue("stock", { 43: "7" })
  control.register("stock.42").ref(el)
  eq(el.value, "")
})

await test("a rule that passes in trigger() passes on submit for an object value", async () => {
  const PRO = { id: "pro" }
  const PLANS = [PRO]
  const control = createFormControl({ defaultValues: { plan: null } })
  control.register("plan", { validate: (v) => PLANS.includes(v) || "Pick a plan" })
  control.setValue("plan", PRO)
  eq(await control.trigger("plan"), true, "precondition: the rule passes")
  const sent = await submitted(control)
  eq(sent?.plan?.id, "pro", "submit passes too")
  eq(sent.plan === PRO, false, "onValid gets a copy it may change")
})

await test("setValue inside an object a field holds stays out of a submit already running", async () => {
  const caller = { id: "pro", seats: 1 }
  const control = createFormControl({ defaultValues: { plan: null } })
  control.setValue("plan", caller)
  const slow = gate()
  control.register("plan", { validate: () => slow.promise })
  let sent
  const submit = control.handleSubmit((v) => (sent = v))()
  control.setValue("plan.seats", 500)
  slow.release(true)
  await submit
  eq(sent.plan.seats, 1, "the value the rule judged")
  eq(control.getValues("plan.seats"), 500, "the edit stays in the form")
  eq(caller.seats, 1, "and never reaches the object the caller set")
})

await test("min and max: a time equal to its limit passes with or without seconds", async () => {
  const cases = [
    ["09:00", { min: "09:00:00" }],
    ["17:00:00", { max: "17:00" }],
    ["2026-01-01T09:00", { min: "2026-01-01T09:00:00.000" }],
  ]
  for (const [value, rules] of cases) {
    const control = createFormControl({ defaultValues: { at: value } })
    control.register("at", rules)
    await control.trigger("at")
    eq(control._formState.errors.at?.type, undefined, `${value} against ${JSON.stringify(rules)}`)
  }
})

await test("min and max: a week limit holds for text and for the Monday valueAsDate gives", async () => {
  // The first Monday of ISO week 1 falls in the year before, in 2026 and 2020.
  const cases = [
    [new Date("2026-01-26"), "2026-W10", "min"],
    [new Date("2026-03-02"), "2026-W10", undefined],
    [new Date("2025-12-29"), "2026-W01", undefined],
    [new Date("2025-12-28"), "2026-W01", "min"],
    ["2026-W09", "2026-W10", "min"],
    ["2020-W53", "2021-W01", "min"],
    ["2026-W10", "2026-W10", undefined],
  ]
  for (const [value, min, type] of cases) {
    const control = createFormControl({ defaultValues: { week: value } })
    control.register("week", { min })
    await control.trigger("week")
    eq(control._formState.errors.week?.type, type, `${value} from ${min}`)
  }
})

await test("max: a datetime-local timestamp is read in the zone its limit is", async () => {
  // valueAsNumber counts a datetime-local value as if it were UTC.
  for (const [minute, type] of [["00", undefined], ["01", "max"]]) {
    const control = createFormControl({ defaultValues: { at: Date.parse(`2026-01-01T09:${minute}Z`) } })
    control.register("at", { max: "2026-01-01T09:00" })
    await control.trigger("at")
    eq(control._formState.errors.at?.type, type, minute)
  }
})

await test("a row removed while a rule runs never reaches onValid unchecked", async () => {
  const control = createFormControl({ defaultValues: { rows: [{ n: "a" }, { n: "" }] } })
  const slow = gate()
  const input = () => ({ nodeName: "INPUT", type: "text", value: "" })
  control.register("rows.0.n", { validate: () => slow.promise }).ref(input())
  const detach = control.register("rows.1.n", { required: "Required" }).ref(input())
  let sent
  let refused
  const submit = control.handleSubmit((v) => (sent = v), (errors) => (refused = JSON.stringify(errors)))()
  control.setValue("rows", [{ n: "a" }])
  detach()
  await Promise.resolve()
  slow.release(true)
  await submit
  eq(sent, undefined, "the submitted rows failed a rule")
  eq(refused, '{"rows":[null,{"n":{"type":"required","message":"Required"}}]}', "onInvalid is told which")
  eq(JSON.stringify(control._formState.errors), "{}", "the row on the page has no error")
  eq(control._formState.isValid, true, "and the form as it stands is valid")
})

await test("a field fixed while a rule runs does not get the old value's error", async () => {
  const control = createFormControl({ defaultValues: { email: "a@x.io", name: "", city: "" } })
  const slow = gate()
  control.register("email", { validate: () => slow.promise })
  control.register("name", { required: "Name" })
  control.register("city", { required: "City" })
  let refused
  const submit = control.handleSubmit(() => {}, (errors) => (refused = Object.keys(errors).join()))()
  control.setValue("name", "Ada")
  slow.release(true)
  await submit
  eq(refused, "name,city", "the submit judged what it was given")
  eq(Object.keys(control._formState.errors).join(), "city", "only the field still empty shows an error")
  eq(control._formState.isValid, false)
})

await test("min and max: a month input read as a number is held to its text limits", async () => {
  // A month input's valueAsNumber counts months since January 1970.
  for (const [value, valueAsNumber, type] of [["2026-03", 674, undefined], ["2025-12", 671, "min"], ["2027-01", 684, "max"]]) {
    const control = createFormControl({ defaultValues: { month: null } })
    const reg = control.register("month", { valueAsNumber: true, min: "2026-01", max: "2026-12" })
    const el = { nodeName: "INPUT", type: "month", value, valueAsNumber }
    reg.ref(el)
    await control.trigger("month")
    eq(control._formState.errors.month?.type, type, value)
  }
})

await test("trigger() during a submit does not hide an unchanged date's error", async () => {
  const control = createFormControl({ defaultValues: { email: "a@x.io", note: "", day: null } })
  const slow = gate()
  const day = {
    nodeName: "INPUT",
    type: "date",
    value: "2020-01-01",
    // A browser returns a new Date on every read.
    get valueAsDate() {
      return new Date("2020-01-01")
    },
  }
  control.register("email", { validate: () => slow.promise })
  control.register("note")
  control.register("day", { valueAsDate: true, min: "2026-01-01" }).ref(day)
  let refused
  const submit = control.handleSubmit(() => {}, (errors) => (refused = errors.day?.type))()
  const other = control.trigger("note")
  slow.release(true)
  await Promise.all([submit, other])
  eq(refused, "min", "precondition: the submit was refused for the date")
  eq(control._formState.errors.day?.type, "min", "and the form shows why")
})

await test("a rule's answer is dropped once the value it judged is gone", async () => {
  for (const names of [["email"], []]) {
    const control = createFormControl({ defaultValues: { email: "taken@x.io" } })
    const slow = gate()
    control.register("email", {
      validate: async (v) => {
        await slow.promise
        return v !== "taken@x.io" || "Taken"
      },
    })
    const run = control.trigger(...names)
    control.setValue("email", "free@x.io")
    slow.release()
    eq(await run, false, "the run's own answer")
    await new Promise((r) => setTimeout(r))
    eq(control._formState.errors.email?.message, undefined, "no error on the new value")
    eq(control._formState.isValid, true, "which passes")
  }
})

await test("trigger() on another field keeps an unedited field's pending error", async () => {
  // It reads every input again, and an input holds text where a default need not.
  const cases = [
    [null, { type: "text", value: "" }, {}],
    [5, { type: "text", value: "5" }, {}],
    [null, { type: "number", value: "", valueAsNumber: NaN }, { valueAsNumber: true }],
    [undefined, { type: "checkbox", checked: false }, {}],
  ]
  for (const [value, input, options] of cases) {
    const control = createFormControl({ mode: "onBlur", defaultValues: { code: value, note: "" } })
    const slow = gate()
    const code = control.register("code", { ...options, validate: async () => ((await slow.promise), "Wrong") })
    code.ref({ nodeName: "INPUT", ...input })
    control.register("note").ref({ nodeName: "INPUT", type: "text", value: "" })
    const blurred = code.onBlur()
    await control.trigger("note")
    slow.release()
    await blurred
    eq(control._formState.errors.code?.message, "Wrong", `${input.type} from ${value}`)
  }
})

await test("a value that turned bad while its rule ran does not count as passed", async () => {
  const control = createFormControl({ defaultValues: { email: "free@x.io" } })
  const slow = gate()
  control.register("email", {
    validate: async (v) => {
      await slow.promise
      return v !== "taken@x.io" || "Taken"
    },
  })
  const run = control.trigger("email")
  control.setValue("email", "taken@x.io")
  slow.release()
  await run
  await new Promise((r) => setTimeout(r))
  eq(control._formState.isValid, false)
})

await test("an edit undone while another rule runs does not lose the error", async () => {
  let refused
  const starts = {
    submit: (c) => c.handleSubmit(() => {}, (errors) => (refused = JSON.stringify(errors)))(),
    trigger: (c) => c.trigger(["user", "email"]),
    "trigger all": (c) => c.trigger(),
  }
  for (const [name, start] of Object.entries(starts)) {
    const control = createFormControl({ defaultValues: { user: "taken", email: "a@x.io" } })
    const first = gate()
    const second = gate()
    control.register("user", {
      validate: async (v) => {
        await first.promise
        return v !== "taken" || "Taken"
      },
    })
    control.register("email", { validate: () => second.promise })
    const run = start(control)
    control.setValue("user", "takenx")
    first.release()
    await new Promise((r) => setTimeout(r))
    control.setValue("user", "taken")
    second.release(true)
    await run
    await new Promise((r) => setTimeout(r))
    eq(control._formState.isValid, false, `${name}: the form still holds a value that fails`)
  }
  eq(refused, '{"user":{"type":"validate","message":"Taken"}}', "onInvalid is told why")
})

await test("min and max: a month input read as a number is held to Date limits", async () => {
  const cases = [
    ["2026-03", 674, { min: new Date("2026-01-01") }, undefined],
    ["2027-01", 684, { max: new Date("2026-12-01") }, "max"],
    ["2026-03", 674, { min: 675 }, "min"],
  ]
  for (const [value, valueAsNumber, rules, type] of cases) {
    const control = createFormControl({ defaultValues: { month: null } })
    const el = { nodeName: "INPUT", type: "month", value, valueAsNumber }
    control.register("month", { valueAsNumber: true, ...rules }).ref(el)
    await control.trigger("month")
    eq(control._formState.errors.month?.type, type, value)
  }
})

await test("a field inside a registered group stays out of a submit already running", async () => {
  const control = createFormControl({ defaultValues: { address: { city: "Old" } } })
  const slow = gate()
  let seen
  control.register("address", { validate: async (v) => ((await slow.promise), (seen ??= v.city), true) })
  control.register("address.city")
  let sent
  const submit = control.handleSubmit((v) => (sent = v))()
  control.setValue("address.city", "New")
  slow.release()
  await submit
  eq(seen, "Old", "the rule")
  eq(sent.address.city, "Old", "onValid")
})

await test("valueAsNumber: a multiple select stores and submits numbers", async () => {
  const control = createFormControl({ defaultValues: { ids: [1] } })
  const options = ["1", "2", "3"].map((value) => ({ value, selected: false }))
  const el = {
    nodeName: "SELECT",
    type: "select-multiple",
    options,
    get selectedOptions() {
      return options.filter((o) => o.selected)
    },
  }
  const reg = control.register("ids", { valueAsNumber: true })
  reg.ref(el)
  eq(options[0].selected, true, "a number default picks its option")
  options[2].selected = true
  await reg.onChange({ target: el })
  eq(JSON.stringify(control.getValues("ids")), "[1,3]", "change")
  eq(JSON.stringify((await submitted(control)).ids), "[1,3]", "submit")
})

await test("setValue leaves a field whose name only starts the same", () => {
  const control = createFormControl({ defaultValues: { a: "", ab: "keep" } })
  const el = { nodeName: "INPUT", type: "text", value: "" }
  control.register("ab").ref(el)
  el.value = "typed"
  control.setValue("a", "x")
  eq(el.value, "typed")
})

await test("min and max: date and time limits hold for text, Date and timestamp values", async () => {
  const cases = [
    ["2020-01-01", "2026-01-01", "2026-12-31", "min"],
    ["2027-01-01", "2026-01-01", "2026-12-31", "max"],
    ["2026-06-01", "2026-01-01", "2026-12-31", undefined],
    ["2026-01-01", "2026-01-01", "2026-01-01", undefined],
    ["08:30", "09:00", "17:00", "min"],
    ["17:01", "09:00", "17:00", "max"],
    [new Date("2020-01-01"), "2026-01-01", "2026-12-31", "min"],
    [new Date("2026-06-01"), new Date("2026-01-01"), new Date("2026-12-31"), undefined],
    ["2027-01-01", new Date("2026-01-01"), new Date("2026-12-31"), "max"],
    [Date.parse("2020-01-01"), "2026-01-01", "2026-12-31", "min"],
    [new Date("1970-01-01T08:30Z"), "09:00", "17:00", "min"],
    [NaN, "2026-01-01", "2026-12-31", undefined],
  ]
  for (const [value, min, max, type] of cases) {
    const control = createFormControl({ defaultValues: { day: value } })
    control.register("day", { min, max })
    await control.trigger("day")
    eq(control._formState.errors.day?.type, type, `${value} in ${min}..${max}`)
  }
  const control = createFormControl({ defaultValues: { day: "2020-01-01" } })
  control.register("day", { min: { value: "2026-01-01", message: "Too early" } })
  await control.trigger("day")
  eq(control._formState.errors.day?.message, "Too early")
})

await test("pattern: a global regex gives the same answer every time", async () => {
  const control = createFormControl({ defaultValues: { code: "12" } })
  control.register("code", { pattern: /^\d+$/g })
  for (let i = 0; i < 3; i++) eq(await control.trigger("code"), true, `run ${i}`)
  control.setValue("code", "x")
  eq(await control.trigger("code"), false, "a mismatch still fails")
})

await test("required: an empty list is missing, a filled one is not", async () => {
  const control = createFormControl({ defaultValues: { tags: [] } })
  control.register("tags", { required: "Pick one" })
  eq(await control.trigger("tags"), false)
  control.setValue("tags", ["a"])
  eq(await control.trigger("tags"), true)
})

await test("required: a boolean, a message and { value, message } each decide a submit", async () => {
  const byDefault = "This field is required"
  const cases = [
    [true, "", byDefault],
    ["Name needed", "", "Name needed"],
    [{ value: true, message: "Name needed" }, "", "Name needed"],
    [{ value: true }, "", byDefault],
    [{ value: false, message: "never" }, "", "valid"],
    [false, "", "valid"],
    [null, "", "valid"],
    [{ value: true, message: "Name needed" }, "Ada", "valid"],
    [{ value: true, message: "Name needed" }, [], "Name needed"],
    [{ value: true, message: "Name needed" }, 0, "valid"],
  ]
  for (const [required, name, expected] of cases) {
    const control = createFormControl({ defaultValues: { name } })
    control.register("name", { required })
    const label = `${JSON.stringify(required)} on ${JSON.stringify(name)}`
    let outcome
    await control.handleSubmit(
      () => (outcome = "valid"),
      (errors) => (outcome = errors.name.message)
    )()
    eq(outcome, expected, label)
    eq(control._formState.isValid, expected === "valid", `isValid for ${label}`)
  }
})

/* ------------------------------------------------------------------ */
/*  Summary                                                           */
/* ------------------------------------------------------------------ */

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total`)
if (failed > 0) process.exit(1)
