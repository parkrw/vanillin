import { memo, useId, useRef, useState } from "react"
import {
  useForm,
  Controller,
  FormProvider,
  useFormContext,
  useFormContextSafe,
  useFieldArray,
} from "../../lib/use-form.js"
import { Badge } from "../../ui/badge/badge.jsx"
import { Button } from "../../ui/button/button.jsx"
import { Facts } from "../../ui/facts/facts.jsx"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "../../ui/field/field.jsx"
import { Input } from "../../ui/input/input.jsx"
import { Slider } from "../../ui/slider/slider.jsx"
import "../../ui/badge/badge.css"
import "../../ui/button/button.css"
import "../../ui/facts/facts.css"
import "../../ui/field/field.css"
import "../../ui/input/input.css"
import "../../ui/label/label.css"
import "../../ui/slider/slider.css"
import { CodeBlock, ComponentPreview } from "../code-example.jsx"
import { ApiReference } from "../api-reference.jsx"
import "../code-example.css"
import "../api-reference.css"

const narrow = { inlineSize: "100%", maxInlineSize: "28rem" }
const json = (value) => JSON.stringify(value, null, 2)

function InputField({ label, error, errorPg, ...props }) {
  const id = useId()
  return (
    <Field data-invalid={error ? "" : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
      <FieldError id={`${id}-error`} data-pg={errorPg} errors={[error]} />
    </Field>
  )
}

/* ================================================================== */
/*  Usage                                                              */
/* ================================================================== */

const USAGE = `const { register, handleSubmit } = useForm({
  defaultValues: { email: "" },
})

<form onSubmit={handleSubmit((data) => console.log(data))}>
  <FieldGroup>
    <Field>
      <FieldLabel htmlFor="email">Email</FieldLabel>
      <Input id="email" placeholder="you@example.com" {...register("email")} />
    </Field>
    <Button type="submit">Send</Button>
  </FieldGroup>
</form>`

function UsageDemo() {
  const { register, handleSubmit } = useForm({
    defaultValues: { email: "" },
  })
  const [result, setResult] = useState(null)
  return (
    <div style={narrow}>
      <form onSubmit={handleSubmit((data) => setResult(json(data)))}>
        <FieldGroup>
          <InputField label="Email" placeholder="you@example.com" {...register("email")} />
          <Button type="submit">Send</Button>
        </FieldGroup>
      </form>
      {result && <CodeBlock className="pg-result" code={result} />}
    </div>
  )
}

/* ================================================================== */
/*  Section 1: Render-isolation test                                  */
/* ================================================================== */

const IsolatedField = memo(function IsolatedField({ name, label, register }) {
  const count = useRef(0)
  count.current++
  return (
    <div>
      <InputField label={label} data-pg={`uf-input-${name}`} {...register(name)} />
      <Badge variant="secondary" style={{ marginBlockStart: "var(--space-2)" }}>
        Renders:&nbsp;<span data-pg={`uf-renders-${name}`}>{count.current}</span>
      </Badge>
    </div>
  )
})

function RenderIsolation() {
  const { register, handleSubmit } = useForm({
    defaultValues: { fieldA: "", fieldB: "" },
  })
  const [submitted, setSubmitted] = useState(null)
  return (
    <section className="pg-section" data-pg="uf-isolation">
      <h3>Render isolation</h3>
      <p className="pg-desc">
        Typing in one registered field does not re-render siblings: values live
        in a mutable ref, not React state.
      </p>
      <ComponentPreview code={`const { register, handleSubmit } = useForm({
  defaultValues: { fieldA: "", fieldB: "" },
})

{/* Typing in one field does not re-render siblings */}
<form onSubmit={handleSubmit((data) => setSubmitted(data))}>
  <FieldGroup>
    <Field>
      <FieldLabel htmlFor="a">Field A</FieldLabel>
      <Input id="a" {...register("fieldA")} />
    </Field>
    <Field>
      <FieldLabel htmlFor="b">Field B</FieldLabel>
      <Input id="b" {...register("fieldB")} />
    </Field>
    <Button type="submit">Submit</Button>
  </FieldGroup>
</form>`}>
        <div style={narrow}>
          <form onSubmit={handleSubmit((data) => setSubmitted(data))}>
            <FieldGroup>
              <IsolatedField name="fieldA" label="Field A" register={register} />
              <IsolatedField name="fieldB" label="Field B" register={register} />
              <Button type="submit" data-pg="uf-isolation-submit">
                Submit
              </Button>
            </FieldGroup>
          </form>
          {submitted && (
            <CodeBlock className="pg-result" data-pg="uf-isolation-result" code={json(submitted)} />
          )}
        </div>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Section 2: Built-in validation                                    */
/* ================================================================== */

function BuiltInValidation() {
  const {
    register,
    handleSubmit,
    formState: { errors },
    setError,
    clearErrors,
    trigger,
  } = useForm({
    defaultValues: { username: "", age: "" },
    mode: "onSubmit",
  })
  const [result, setResult] = useState(null)

  return (
    <section className="pg-section" data-pg="uf-builtin">
      <h3>Built-in validation</h3>
      <p className="pg-desc">
        <code>required</code> takes <code>true</code>, a message, or{" "}
        <code>{"{ value, message }"}</code>, where a <code>value</code> of{" "}
        <code>false</code> leaves the field optional.
      </p>
      <ComponentPreview code={`const { register, handleSubmit, formState: { errors },
  setError, clearErrors, trigger,
} = useForm({
  defaultValues: { username: "", age: "" },
  mode: "onSubmit",
})

<form onSubmit={handleSubmit(onValid, onInvalid)}>
  <FieldGroup>
    <Field data-invalid={errors.username ? "" : undefined}>
      <FieldLabel htmlFor="username">Username</FieldLabel>
      <Input id="username" aria-invalid={!!errors.username} {...register("username", {
        required: "Username is required",
        minLength: { value: 3, message: "Min 3 chars" },
      })} />
      <FieldError errors={[errors.username]} />
    </Field>

    <Field data-invalid={errors.age ? "" : undefined}>
      <FieldLabel htmlFor="age">Age</FieldLabel>
      <Input id="age" type="number" aria-invalid={!!errors.age} {...register("age", {
        required: "Age is required",
        min: { value: 1, message: "Min 1" },
        max: { value: 150, message: "Max 150" },
      })} />
      <FieldError errors={[errors.age]} />
    </Field>

    <Button type="submit">Submit</Button>
    <Button type="button" variant="outline"
      onClick={() => setError("username", { type: "manual", message: "Already taken" })}>
      Set error
    </Button>
    <Button type="button" variant="outline" onClick={() => clearErrors("username")}>Clear error</Button>
    <Button type="button" variant="outline" onClick={() => trigger("username")}>Trigger</Button>
  </FieldGroup>
</form>`}>
        <div style={narrow}>
          <form
            onSubmit={handleSubmit(
              (data) => setResult(json(data)),
              (errs) => setResult("invalid:" + json(errs))
            )}
          >
            <FieldGroup>
              <InputField
                label="Username"
                data-pg="uf-builtin-username"
                error={errors.username}
                errorPg="uf-builtin-err-username"
                {...register("username", {
                  required: "Username is required",
                  minLength: { value: 3, message: "Min 3 chars" },
                })}
              />
              <InputField
                label="Age"
                type="number"
                data-pg="uf-builtin-age"
                error={errors.age}
                errorPg="uf-builtin-err-age"
                {...register("age", {
                  required: "Age is required",
                  min: { value: 1, message: "Min 1" },
                  max: { value: 150, message: "Max 150" },
                })}
              />
              <div className="pg-row">
                <Button type="submit" data-pg="uf-builtin-submit">
                  Submit
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-pg="uf-builtin-set-error"
                  onClick={() =>
                    setError("username", {
                      type: "manual",
                      message: "Already taken",
                    })
                  }
                >
                  Set error
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-pg="uf-builtin-clear"
                  onClick={() => clearErrors("username")}
                >
                  Clear error
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-pg="uf-builtin-trigger"
                  onClick={() => trigger("username")}
                >
                  Trigger
                </Button>
              </div>
            </FieldGroup>
          </form>
          {result && <CodeBlock className="pg-result" data-pg="uf-builtin-result" code={result} />}
        </div>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Section 3: Watch + setValue + reset                                */
/* ================================================================== */

function WatchDemo() {
  const { register, watch, setValue, reset, getValues } = useForm({
    defaultValues: { first: "Jane", last: "Doe" },
  })
  const first = watch("first")
  const [read, setRead] = useState("not read yet")
  return (
    <section className="pg-section" data-pg="uf-watch">
      <h3>Watch / setValue / reset</h3>
      <p className="pg-desc">
        <code>watch(name)</code> re-renders the caller when that field, or one
        inside it, changes. <code>setValue</code> on a group also updates the
        inputs registered inside it, and empties one the new value leaves out.
        The callback form <code>watch(callback)</code> returns{" "}
        <code>{"{ unsubscribe }"}</code>; every callback runs on each change,
        in the order registered.
      </p>
      <ComponentPreview code={`const { register, watch, setValue, reset, getValues } = useForm({
  defaultValues: { first: "Jane", last: "Doe" },
})
const first = watch("first")

<Field>
  <FieldLabel htmlFor="first">First name</FieldLabel>
  <Input id="first" {...register("first")} />
</Field>
<Field>
  <FieldLabel htmlFor="last">Last name</FieldLabel>
  <Input id="last" {...register("last")} />
</Field>

<Button variant="outline" onClick={() => setValue("first", "Updated", { shouldDirty: true })}>
  setValue
</Button>
<Button variant="outline" onClick={() => reset()}>Reset</Button>
<Button variant="outline" onClick={() => console.log(getValues())}>getValues</Button>

<Facts verbatim ruled={false} items={[{ label: 'watch("first")', value: first }]} />`}>
        <FieldGroup style={narrow}>
          <InputField label="First name" data-pg="uf-watch-first" {...register("first")} />
          <InputField label="Last name" data-pg="uf-watch-last" {...register("last")} />
          <div className="pg-row">
            <Button
              type="button"
              variant="outline"
              data-pg="uf-watch-setval"
              onClick={() =>
                setValue("first", "Updated", { shouldDirty: true })
              }
            >
              setValue
            </Button>
            <Button
              type="button"
              variant="outline"
              data-pg="uf-watch-reset"
              onClick={() => reset()}
            >
              Reset
            </Button>
            <Button
              type="button"
              variant="outline"
              data-pg="uf-watch-getvals"
              onClick={() => setRead(JSON.stringify(getValues()))}
            >
              getValues
            </Button>
          </div>
          <Facts
            verbatim
            ruled={false}
            items={[
              { label: 'watch("first")', value: <span data-pg="uf-watch-value">{first}</span> },
              { label: "getValues()", value: <span data-pg="uf-watch-getvals-out">{read}</span> },
            ]}
          />
        </FieldGroup>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Section 4: formState (dirty / touched)                             */
/* ================================================================== */

function FormStateDemo() {
  const {
    register,
    formState: { isDirty, dirtyFields, touchedFields },
  } = useForm({ defaultValues: { color: "red" } })
  return (
    <section className="pg-section" data-pg="uf-formstate">
      <h3>formState</h3>
      <ComponentPreview code={`const { register, formState: { isDirty, dirtyFields, touchedFields } } =
  useForm({ defaultValues: { color: "red" } })

<Field>
  <FieldLabel htmlFor="color">Color</FieldLabel>
  <Input id="color" {...register("color")} />
</Field>
<Facts
  verbatim
  ruled={false}
  items={[
    { label: "isDirty", value: String(isDirty) },
    { label: "dirtyFields", value: JSON.stringify(dirtyFields) },
    { label: "touchedFields", value: JSON.stringify(touchedFields) },
  ]}
/>`}>
        <FieldGroup style={narrow}>
          <InputField label="Color" data-pg="uf-formstate-color" {...register("color")} />
          <Facts
            verbatim
            ruled={false}
            items={[
              { label: "isDirty", value: <span data-pg="uf-formstate-dirty">{String(isDirty)}</span> },
              { label: "dirtyFields", value: <span data-pg="uf-formstate-dirtyfields">{JSON.stringify(dirtyFields)}</span> },
              { label: "touchedFields", value: <span data-pg="uf-formstate-touched">{JSON.stringify(touchedFields)}</span> },
            ]}
          />
        </FieldGroup>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Section 5: Controller                                             */
/* ================================================================== */

function ControllerDemo() {
  const { control, handleSubmit } = useForm({
    defaultValues: { rating: 3 },
  })
  const [result, setResult] = useState(null)
  const labelId = useId()
  return (
    <section className="pg-section" data-pg="uf-controller">
      <h3>Controller</h3>
      <p className="pg-desc">
        Escape hatch for controlled components that own their state and don't
        expose a DOM node for <code>register</code> to read.
      </p>
      <ComponentPreview code={`const { control, handleSubmit } = useForm({
  defaultValues: { rating: 3 },
})

<form onSubmit={handleSubmit(onSubmit)}>
  <FieldGroup>
    <Controller
      name="rating"
      control={control}
      render={({ field }) => (
        <Field>
          <FieldTitle id="rating">Rating</FieldTitle>
          <Slider
            aria-labelledby="rating"
            min={1}
            max={5}
            tickStep={1}
            tickLabels
            value={[field.value]}
            onValueChange={([next]) => field.onChange(next)}
            onBlur={field.onBlur}
          />
        </Field>
      )}
    />
    <Button type="submit">Submit</Button>
  </FieldGroup>
</form>`}>
        <div style={narrow}>
          <form onSubmit={handleSubmit((d) => setResult(json(d)))}>
            <FieldGroup>
              <Controller
                name="rating"
                control={control}
                render={({ field }) => (
                  <Field>
                    <FieldTitle id={labelId}>Rating</FieldTitle>
                    <Slider
                      data-pg="uf-controller-rating"
                      aria-labelledby={labelId}
                      min={1}
                      max={5}
                      tickStep={1}
                      tickLabels
                      value={[field.value]}
                      onValueChange={([next]) => field.onChange(next)}
                      onBlur={field.onBlur}
                    />
                  </Field>
                )}
              />
              <Button type="submit" data-pg="uf-controller-submit">
                Submit
              </Button>
            </FieldGroup>
          </form>
          {result && <CodeBlock className="pg-result" data-pg="uf-controller-result" code={result} />}
        </div>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Section 6: FormProvider / useFormContext                           */
/* ================================================================== */

function ContextChild() {
  const { register, formState: { errors } } = useFormContext()
  return (
    <InputField
      label="Email"
      data-pg="uf-ctx-email"
      error={errors.email}
      errorPg="uf-ctx-err"
      {...register("email", { required: "Email required" })}
    />
  )
}

function SafeContextProbe({ hook }) {
  const ctx = useFormContextSafe()
  return <Badge variant="secondary" data-pg={hook}>{ctx === null ? "null" : "methods"}</Badge>
}

function ContextDemo() {
  const methods = useForm({ defaultValues: { email: "" } })
  const [result, setResult] = useState(null)
  return (
    <section className="pg-section" data-pg="uf-context">
      <h3>FormProvider</h3>
      <p className="pg-desc">
        The <code>watch</code> that <code>useFormContext</code> returns
        re-renders the component that called it, so a memoised child keeps
        its watched values current without the form re-rendering.
      </p>
      <ComponentPreview code={`const methods = useForm({ defaultValues: { email: "" } })

<FormProvider {...methods}>
  <form onSubmit={methods.handleSubmit(onSubmit)}>
    <FieldGroup>
      <ContextChild />
      <Button type="submit">Submit</Button>
    </FieldGroup>
  </form>
</FormProvider>

function ContextChild() {
  const { register, formState: { errors } } = useFormContext()
  return (
    <Field data-invalid={errors.email ? "" : undefined}>
      <FieldLabel htmlFor="email">Email</FieldLabel>
      <Input id="email" aria-invalid={!!errors.email} {...register("email", { required: "Email required" })} />
      <FieldError errors={[errors.email]} />
    </Field>
  )
}`}>
        <div style={narrow}>
          <FormProvider {...methods}>
            <form onSubmit={methods.handleSubmit((d) => setResult(json(d)))}>
              <FieldGroup>
                <ContextChild />
                <Button type="submit" data-pg="uf-ctx-submit">Submit</Button>
                <FieldDescription>
                  <code>useFormContextSafe</code> inside the provider:{" "}
                  <SafeContextProbe hook="uf-ctx-safe-inside" />
                </FieldDescription>
              </FieldGroup>
            </form>
          </FormProvider>
          <FieldDescription style={{ marginBlockStart: "var(--space-2)" }}>
            <code>useFormContextSafe</code> outside any provider:{" "}
            <SafeContextProbe hook="uf-ctx-safe-outside" />
          </FieldDescription>
          {result && <CodeBlock className="pg-result" data-pg="uf-ctx-result" code={result} />}
        </div>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Section 7: useFieldArray                                          */
/* ================================================================== */

function FieldArrayDemo() {
  const { control, register, handleSubmit } = useForm({
    defaultValues: { items: [{ name: "first" }] },
  })
  const { fields, append, remove, swap, move, prepend } =
    useFieldArray({ control, name: "items" })
  const [result, setResult] = useState(null)
  return (
    <section className="pg-section" data-pg="uf-fieldarray">
      <h3>useFieldArray</h3>
      <ComponentPreview code={`const { control, register, handleSubmit } = useForm({
  defaultValues: { items: [{ name: "first" }] },
})
const { fields, append, remove, swap, move, prepend } =
  useFieldArray({ control, name: "items" })

<form onSubmit={handleSubmit(onSubmit)}>
  <FieldGroup>
    {fields.map((f, i) => (
      <Field key={f.id} orientation="horizontal">
        <Input aria-label={\`Item \${i + 1}\`} {...register(\`items.\${i}.name\`)} />
        <Button type="button" variant="outline" onClick={() => remove(i)}>Remove</Button>
      </Field>
    ))}
    <Button type="button" variant="outline" onClick={() => append({ name: "" })}>Append</Button>
    <Button type="button" variant="outline" onClick={() => prepend({ name: "prepended" })}>Prepend</Button>
    <Button type="button" variant="outline" disabled={fields.length < 2} onClick={() => swap(0, 1)}>
      Swap first two
    </Button>
    <Button type="button" variant="outline" disabled={fields.length < 2} onClick={() => move(0, fields.length - 1)}>
      First to end
    </Button>
    <Button type="submit">Submit</Button>
  </FieldGroup>
</form>`}>
        <div style={narrow}>
          <form onSubmit={handleSubmit((d) => setResult(json(d)))}>
            <FieldGroup>
              {fields.map((f, i) => (
                <Field key={f.id} orientation="horizontal">
                  <Input
                    aria-label={`Item ${i + 1}`}
                    data-pg={`uf-fa-item-${i}`}
                    {...register(`items.${i}.name`)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Remove item ${i + 1}`}
                    data-pg={`uf-fa-remove-${i}`}
                    onClick={() => remove(i)}
                  >
                    Remove
                  </Button>
                </Field>
              ))}
              <FieldDescription>
                Items: <span data-pg="uf-fa-count">{fields.length}</span>
              </FieldDescription>
              <div className="pg-row">
                <Button
                  type="button"
                  variant="outline"
                  data-pg="uf-fa-append"
                  onClick={() => append({ name: "" })}
                >
                  Append
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-pg="uf-fa-prepend"
                  onClick={() => prepend({ name: "prepended" })}
                >
                  Prepend
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-pg="uf-fa-swap"
                  disabled={fields.length < 2}
                  onClick={() => swap(0, 1)}
                >
                  Swap first two
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-pg="uf-fa-move"
                  disabled={fields.length < 2}
                  onClick={() => move(0, fields.length - 1)}
                >
                  First to end
                </Button>
              </div>
              <Button type="submit" data-pg="uf-fa-submit">
                Submit
              </Button>
            </FieldGroup>
          </form>
          {result && <CodeBlock className="pg-result" data-pg="uf-fa-result" code={result} />}
        </div>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Section 8: Nested paths                                           */
/* ================================================================== */

function NestedPaths() {
  const { register, handleSubmit, setValue } = useForm({
    defaultValues: {
      user: { address: { city: "Portland", zip: "97201" } },
    },
  })
  const [result, setResult] = useState(null)
  return (
    <section className="pg-section" data-pg="uf-nested">
      <h3>Nested paths</h3>
      <ComponentPreview code={`const { register, handleSubmit, setValue } = useForm({
  defaultValues: {
    user: { address: { city: "Portland", zip: "97201" } },
  },
})

<form onSubmit={handleSubmit(onSubmit)}>
  <FieldGroup>
    <Field>
      <FieldLabel htmlFor="city">City</FieldLabel>
      <Input id="city" {...register("user.address.city")} />
    </Field>
    <Field>
      <FieldLabel htmlFor="zip">ZIP code</FieldLabel>
      <Input id="zip" {...register("user.address.zip")} />
    </Field>
    <Button type="submit">Submit</Button>
    <Button type="button" variant="outline"
      onClick={() => setValue("user.address.city", "Seattle", { shouldDirty: true })}>
      Set city
    </Button>
  </FieldGroup>
</form>`}>
        <div style={narrow}>
          <form onSubmit={handleSubmit((d) => setResult(json(d)))}>
            <FieldGroup>
              <InputField label="City" data-pg="uf-nested-city" {...register("user.address.city")} />
              <InputField label="ZIP code" data-pg="uf-nested-zip" {...register("user.address.zip")} />
              <div className="pg-row">
                <Button type="submit" data-pg="uf-nested-submit">
                  Submit
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  data-pg="uf-nested-setval"
                  onClick={() =>
                    setValue("user.address.city", "Seattle", {
                      shouldDirty: true,
                    })
                  }
                >
                  Set city
                </Button>
              </div>
            </FieldGroup>
          </form>
          {result && <CodeBlock className="pg-result" data-pg="uf-nested-result" code={result} />}
        </div>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Section 9: Resolver                                               */
/* ================================================================== */

let lastResolverOptions = null

async function demoResolver(values, _context, options) {
  lastResolverOptions = options
  const errors = {}
  if (!values.email) {
    errors.email = { type: "required", message: "Email required" }
  } else if (!/\S+@\S+\.\S+/.test(values.email)) {
    errors.email = { type: "format", message: "Invalid email" }
  }
  if (values.age === "" || values.age == null) {
    errors.age = { type: "required", message: "Age required" }
  } else if (isNaN(Number(values.age)) || Number(values.age) < 1) {
    errors.age = { type: "min", message: "Min 1" }
  }
  const city = values.address?.city
  if (!city) {
    if (!errors.address) errors.address = {}
    errors.address.city = { type: "required", message: "City required" }
  }

  const hasErrors = Object.keys(errors).length > 0
  if (hasErrors) return { values: {}, errors }
  return {
    values: { ...values, age: Number(values.age) },
    errors: {},
  }
}

function ResolverDemo() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    defaultValues: { email: "", age: "", address: { city: "" } },
    resolver: demoResolver,
  })
  const [result, setResult] = useState(null)
  return (
    <section className="pg-section" data-pg="uf-resolver">
      <h3>Resolver</h3>
      <ComponentPreview code={`async function myResolver(values, _context, options) {
  const errors = {}
  if (!values.email)
    errors.email = { type: "required", message: "Email required" }
  if (Object.keys(errors).length > 0)
    return { values: {}, errors }
  return { values, errors: {} }
}

const { register, handleSubmit, formState: { errors } } = useForm({
  defaultValues: { email: "", age: "", address: { city: "" } },
  resolver: myResolver,
})

<form onSubmit={handleSubmit(onValid, onInvalid)}>
  <FieldGroup>
    <Field data-invalid={errors.email ? "" : undefined}>
      <FieldLabel htmlFor="email">Email</FieldLabel>
      <Input id="email" aria-invalid={!!errors.email} {...register("email")} />
      <FieldError errors={[errors.email]} />
    </Field>
    <Field>
      <FieldLabel htmlFor="age">Age</FieldLabel>
      <Input id="age" {...register("age")} />
    </Field>
    <Field>
      <FieldLabel htmlFor="city">City</FieldLabel>
      <Input id="city" {...register("address.city")} />
    </Field>
    <Button type="submit">Submit</Button>
  </FieldGroup>
</form>`}>
        <div style={narrow}>
          <form
            onSubmit={handleSubmit(
              (data) => setResult("ok:" + json(data)),
              (errs) => setResult("invalid:" + json(errs))
            )}
          >
            <FieldGroup>
              <InputField
                label="Email"
                data-pg="uf-resolver-email"
                error={errors.email}
                errorPg="uf-resolver-err-email"
                {...register("email")}
              />
              <InputField
                label="Age"
                data-pg="uf-resolver-age"
                error={errors.age}
                errorPg="uf-resolver-err-age"
                {...register("age")}
              />
              <InputField
                label="City"
                data-pg="uf-resolver-city"
                error={errors.address?.city}
                errorPg="uf-resolver-err-city"
                {...register("address.city")}
              />
              <Button type="submit" data-pg="uf-resolver-submit">Submit</Button>
            </FieldGroup>
          </form>
          {result && <CodeBlock className="pg-result" data-pg="uf-resolver-result" code={result} />}
          <pre data-pg="uf-resolver-opts" style={{ display: "none" }}>
            {lastResolverOptions ? JSON.stringify({
              hasFields: typeof lastResolverOptions.fields === "object",
              hasNames: Array.isArray(lastResolverOptions.names),
              criteriaMode: lastResolverOptions.criteriaMode,
              shouldUseNativeValidation: lastResolverOptions.shouldUseNativeValidation,
            }) : ""}
          </pre>
        </div>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Section 10: Validation modes                                      */
/* ================================================================== */

function ValidationModes() {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitted, isValid },
  } = useForm({
    defaultValues: { field: "" },
    mode: "onBlur",
    reValidateMode: "onChange",
  })
  return (
    <section className="pg-section" data-pg="uf-modes">
      <h3>Validation modes (onBlur)</h3>
      <ComponentPreview code={`const { register, handleSubmit, formState: { errors, isSubmitted, isValid } } =
  useForm({
    defaultValues: { field: "" },
    mode: "onBlur",
    reValidateMode: "onChange",
  })

<form onSubmit={handleSubmit(() => {})}>
  <FieldGroup>
    <Field data-invalid={errors.field ? "" : undefined}>
      <FieldLabel htmlFor="field">Name</FieldLabel>
      <Input id="field" aria-invalid={!!errors.field} {...register("field", { required: "Required" })} />
      <FieldError errors={[errors.field]} />
    </Field>
    <Facts
      verbatim
      ruled={false}
      items={[
        { label: "isSubmitted", value: String(isSubmitted) },
        { label: "isValid", value: String(isValid) },
      ]}
    />
    <Button type="submit">Submit</Button>
  </FieldGroup>
</form>`}>
        <form style={narrow} onSubmit={handleSubmit(() => {})}>
          <FieldGroup>
            <InputField
              label="Name"
              data-pg="uf-modes-field"
              error={errors.field}
              errorPg="uf-modes-err"
              {...register("field", { required: "Required" })}
            />
            <Facts
              verbatim
              ruled={false}
              items={[
                { label: "isSubmitted", value: <span data-pg="uf-modes-submitted">{String(isSubmitted)}</span> },
                { label: "isValid", value: <span data-pg="uf-modes-valid">{String(isValid)}</span> },
              ]}
            />
            <Button type="submit" data-pg="uf-modes-submit">
              Submit
            </Button>
          </FieldGroup>
        </form>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Submit gated on isValid                                            */
/* ================================================================== */

function GatedSubmit() {
  const {
    register,
    handleSubmit,
    reset,
    formState: { isValid },
  } = useForm({ defaultValues: { name: "", email: "" }, mode: "onChange" })
  return (
    <section className="pg-section" data-pg="uf-gated">
      <h3>Submit gated on isValid</h3>
      <p className="pg-desc">
        The button stays disabled until every rule passes, so filling one
        field leaves it disabled while the other is empty. Reset checks the
        restored values against the rules, so empty required fields keep the
        button disabled.
      </p>
      <ComponentPreview code={`const { register, handleSubmit, reset, formState: { isValid } } =
  useForm({ defaultValues: { name: "", email: "" }, mode: "onChange" })

<form onSubmit={handleSubmit(() => {})}>
  <FieldGroup>
    <Field>
      <FieldLabel htmlFor="name">Name</FieldLabel>
      <Input id="name" {...register("name", { required: "Required" })} />
    </Field>
    <Field>
      <FieldLabel htmlFor="email">Email</FieldLabel>
      <Input id="email" {...register("email", { required: "Required" })} />
    </Field>
    <Button type="submit" disabled={!isValid}>Submit</Button>
    <Button type="button" variant="outline" onClick={() => reset()}>Reset</Button>
  </FieldGroup>
</form>`}>
        <form style={narrow} onSubmit={handleSubmit(() => {})}>
          <FieldGroup>
            <InputField label="Name" data-pg="uf-gated-field" {...register("name", { required: "Required" })} />
            <InputField label="Email" data-pg="uf-gated-email" {...register("email", { required: "Required" })} />
            <div className="pg-row">
              <Button type="submit" data-pg="uf-gated-submit" disabled={!isValid}>
                Submit
              </Button>
              <Button
                type="button"
                variant="outline"
                data-pg="uf-gated-reset"
                onClick={() => reset()}
              >
                Reset
              </Button>
            </div>
          </FieldGroup>
        </form>
      </ComponentPreview>
    </section>
  )
}

/* ================================================================== */
/*  Docs                                                               */
/* ================================================================== */

function Docs() {
  return (
    <>
      <section className="pg-section">
        <h3>Supported API surface</h3>
        <p>
          <code>{"useForm({ defaultValues, mode, reValidateMode, resolver })"}</code>{" "}
          returns: <code>register</code>, <code>handleSubmit</code>,{" "}
          <code>watch</code>, <code>getValues</code>, <code>setValue</code>,{" "}
          <code>reset</code>, <code>setError</code>, <code>clearErrors</code>,{" "}
          <code>trigger</code>, <code>control</code>, <code>formState</code>.
        </p>
        <p>
          <code>formState</code> exposes: <code>errors</code>,{" "}
          <code>isDirty</code>, <code>dirtyFields</code>,{" "}
          <code>touchedFields</code>, <code>isSubmitting</code>,{" "}
          <code>isSubmitted</code>, <code>isValid</code>,{" "}
          <code>submitCount</code>.
        </p>
        <p>
          Additional exports: <code>Controller</code>, <code>FormProvider</code>,{" "}
          <code>useFormContext</code>, <code>useFormContextSafe</code>,{" "}
          <code>useFieldArray</code>, and the <code>FormContext</code> object
          itself.
        </p>
      </section>

      <section className="pg-section">
        <h3>register vs Controller</h3>
        <p>
          <code>register</code> returns <code>{"{ name, ref, onChange, onBlur }"}</code>{" "}
          and reads values from the DOM element; typing in one registered field
          does <strong>not</strong> re-render siblings.{" "}
          <code>Controller</code> is the escape hatch for controlled components
          that own their state and don't expose a DOM node. Its{" "}
          <code>defaultValue</code> becomes the field's value when the form has
          none, so validation and submit see what the control shows.
        </p>
        <p>
          A file input holds its <code>FileList</code>, a{" "}
          <code>select</code> with <code>multiple</code> an array of the picked
          values, and an input with <code>valueAsDate</code> a <code>Date</code>.{" "}
          <code>required</code> rejects an empty list. <code>min</code> and{" "}
          <code>max</code> take a number or, for a date or time field, a{" "}
          <code>Date</code> or the text its input holds, such as{" "}
          <code>"2026-01-31"</code>. Beside a <code>Date</code> or timestamp that
          text is read in UTC, as <code>valueAsDate</code> reads it.
        </p>
        <p>
          Submit copies the values first. The rules check that copy and{" "}
          <code>onValid</code> receives it, or the <code>values</code> a resolver
          returned for it, so an edit made while a slow rule runs waits for the
          next submit. A class instance is shared, so an edit inside one is not
          held back.
        </p>
        <p>
          A field registered either way stops being validated when its input
          unmounts, such as a removed field array item or a hidden conditional
          field, and its error goes with it. Its value stays until a{" "}
          <code>reset</code> or a field array change removes it.
        </p>
        <p>
          <code>isValid</code> covers the whole form. Validating one field, by
          typing, blurring or <code>trigger(name)</code>, writes that field's
          error and checks the rest silently, so a submit gated on{" "}
          <code>isValid</code> stays disabled while any field fails.
        </p>
      </section>

      <section className="pg-section">
        <h3>Resolver contract</h3>
        <p>
          <code>{"async (values, context, options) => { values, errors }"}</code>.{" "}
          <code>options</code> includes <code>fields</code>, <code>names</code>,{" "}
          <code>criteriaMode</code>, <code>shouldUseNativeValidation</code>.
        </p>
      </section>

      <section className="pg-section">
        <h3>useFieldArray</h3>
        <p>
          <code>{"useFieldArray({ control, name })"}</code> returns{" "}
          <code>fields</code>, <code>append</code>, <code>prepend</code>,{" "}
          <code>remove</code>, <code>insert</code>, <code>swap</code>,{" "}
          <code>move</code>, <code>update</code>, <code>replace</code>. A row that
          moves takes its error and touched mark with it.
        </p>
      </section>
    </>
  )
}

/* ================================================================== */
/*  Page root                                                          */
/* ================================================================== */

export default function UseFormPage() {
  return (
    <>
      <h2>useForm</h2>
      <p>Zero-dependency form engine shaped like react-hook-form: <code>register</code> for DOM inputs, <code>Controller</code> for controlled components, validation, field arrays, and nested paths.</p>
      <p>
        <code>lib/use-form.js</code> matches the <strong>react-hook-form</strong>{" "}
        API the way <code>lib/use-data-table.js</code> matches{" "}
        <code>@tanstack/react-table</code>, so you can swap in either engine
        without changing your form components.
      </p>

      <section className="pg-section">
        <h3>Default</h3>
        <ComponentPreview code={USAGE}>
          <UsageDemo />
        </ComponentPreview>
      </section>

      <section className="pg-section">
        <h3>Usage</h3>
        <ComponentPreview defaultTab="code" code={`import { useForm } from "./lib/use-form"
import { Field, FieldGroup, FieldLabel } from "./ui/field/field"
import { Input } from "./ui/input/input"
import { Button } from "./ui/button/button"
import "./ui/field/field.css"
import "./ui/label/label.css"
import "./ui/input/input.css"
import "./ui/button/button.css"

${USAGE}`}>
          <UsageDemo />
        </ComponentPreview>
      </section>

      <Docs />
      <RenderIsolation />
      <BuiltInValidation />
      <WatchDemo />
      <FormStateDemo />
      <ControllerDemo />
      <ContextDemo />
      <FieldArrayDemo />
      <NestedPaths />
      <ResolverDemo />
      <ValidationModes />
      <GatedSubmit />

      <ApiReference title="useForm" props={[
        { name: "defaultValues", type: "object", description: "Initial field values" },
        { name: "mode", type: '"onSubmit" | "onBlur" | "onChange" | "onTouched"', default: '"onSubmit"', description: "When to validate" },
        { name: "reValidateMode", type: '"onSubmit" | "onBlur" | "onChange"', default: '"onChange"', description: "When to re-validate after first submit" },
        { name: "resolver", type: "async (values, ctx, opts) => { values, errors }", description: "External validation resolver (zod, yup, etc.)" },
      ]} />

      <ApiReference title="useFieldArray" props={[
        { name: "control", type: "Control", description: "From useForm" },
        { name: "name", type: "string", description: "Path to the array field" },
      ]} />
    </>
  )
}
