fix(schema): email check is fast on any input

`s.string().email()` takes linear time, so a long hostile string sent to a server action through `parseFormData` no longer stalls the server. It accepts and rejects the same addresses as before.
