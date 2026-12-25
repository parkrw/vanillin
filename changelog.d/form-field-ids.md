fix(form): fields keep their label and errors

An `id` you pass to a bound field or to `<FormControl as>` no longer leaves the label pointing at nothing, and an `aria-describedby` there joins the description's and the error's ids instead of replacing them. A `FormControl` around a child used to ignore both, set on either one, and now applies them the same way, so that control's id changes from the generated one to yours. In a `FormItem` with two controls the label names the first; it used to skip one with its own `id` under `as`. Set `htmlFor` on `FormLabel` to name the other.

In server HTML a bound field's label is right at once. The label of a hand-written `FormControl` follows its `id` only after hydration; give the id to `FormItem` as the new `controlId` to have it right from the start. `FormFieldBinding` takes `id` too.
