feat(lib): schemas guard server actions

`parseFormData(schema, formData)` in `lib/schema.js` validates a server action's `FormData` and returns the resolver's `{ values, errors }` for `<Form action>`.

Every schema carries `~standard`, and `schemaResolver` takes any Standard Schema, so a zod or valibot schema needs no adapter package. It throws at creation on anything else.

In development, `schemaResolver` warns about a registered name an `s` schema lacks, and `handleSubmit` about an error no registered field shows.

`s.array` validates a hole in a sparse array as `undefined`; it used to pass unvalidated.

`s.coerce.string`, `s.coerce.number` and `s.coerce.boolean` reject an array or a file; they used to convert both, so a field sent twice, or a file sent for text, could pass as a value.
