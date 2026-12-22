fix: typed times and dates land as meant

Typing a time in a `TimePicker` with `min` or `max` no longer jumps to the bound after the first digit. A time outside the bounds stays on screen, unreported, until it is back inside; Enter or leaving the picker clamps it.

`DateInput` and `TimePicker` with no `locale` prop now follow `DirectionProvider`'s, then `en-US`. Under `de-DE`, `04.03.2026` is 4 March and the picker is 24-hour. Pass `locale` to keep another.
