fix(schema): email check is fast on any input

`s.string().email()` takes linear time, so a long hostile string sent to a server action through `parseFormData` no longer stalls the server. It accepts and rejects the same addresses as before. `s.string().url()` no longer carries a fallback for engines without `URL.canParse`: browsers below the supported floor, Node before 18.17, and Node 19.0 to 19.8.
