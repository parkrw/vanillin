fix(form): fields keep their label and errors

An `id` you pass to a bound field no longer leaves its label pointing at nothing, and an `aria-describedby` on a bound field or a `FormControl` joins the description's and the error's ids instead of replacing them or being dropped. For a hand-written field, give the id to `FormItem` as the new `controlId`: the control takes it and the label points at it. `FormFieldBinding` takes `id` too.
