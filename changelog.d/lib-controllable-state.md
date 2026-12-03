change(use-controllable-state): reports every set

`useControllableState` calls its change callback for a same-value change in controlled mode, so a parent that rejected a change can be driven to that value again, and choosing the same select item twice reports twice. Whether a value is a no-op is the parent's call.
