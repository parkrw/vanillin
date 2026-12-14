fix(slider): form fields name and describe thumbs

A `Slider` under `FormControl` puts `aria-describedby` and `aria-invalid` on each thumb, so a screen reader hears the field's description and error on the thumb it focuses. Pass `grouped` to its `FormFieldBinding` or `FormItem` so the label names the thumbs through `aria-labelledby`: a `<label for>` cannot reach them.
