fix(schema): a blank number is an error, not 0

`s.coerce.number()` refuses a string of only whitespace, as it does an empty one. `parseFormData` used to turn a quantity of two spaces into a valid 0.

`s.object()` reads a value's own keys. An absent optional field named `constructor` or `toString` no longer fails, and an inherited value, such as the `size` of a `File`, no longer fills a field: copy it onto a plain object before validating.
