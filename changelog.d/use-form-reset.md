fix(use-form): reset recomputes isValid

`reset()` derives `isValid` from the rules instead of setting it to `true`.
