fix(form): fields keep their label and errors

An `id` you pass to a bound field, or to a `FormControl` or its child, is the control's id, and the field's label stays wired to it; the label used to point at nothing. An `aria-describedby` you pass joins the description's and the error's ids instead of replacing them. In server HTML a bound field's label is right at once; a hand-written `FormControl`'s label follows its `id` only after hydration, so give the id to `FormItem` as the new `controlId` instead. `FormFieldBinding` takes `id` too.
