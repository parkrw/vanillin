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
/*  Summary                                                           */
/* ------------------------------------------------------------------ */

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total`)
if (failed > 0) process.exit(1)
