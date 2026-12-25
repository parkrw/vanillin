fix(toast): a live id updates its toast in place

`toast.loading("Saving", { id: "save" })` followed by `toast.success("Saved", { id: "save" })` shows one toast, not two. The second call replaces the type, message and options and restarts the timer; an `id` whose toast is dismissed or gone creates a new one. `toast()` returns the `id` it was given.

The message can be a React node, a number or an `Error`, whose `message` shows. These rendered an empty toast, as they did when a `toast.promise()` state gave one.

The close button shows while focus is on it or on another control in its toast.
