fix(use-form): watch takes many callbacks

`watch(callback)` keeps every subscriber and returns `{ unsubscribe }`, and the last validation run to start, submit and `trigger()` included, decides `errors` and `isValid`.
