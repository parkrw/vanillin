change(time-picker): breaking, use onValueChange

Breaking: `TimePicker`'s `onChange` is now `onValueChange`, with the same `{ hour, minute, second }`. Rename it at each call. An `onChange` left in place gets the segments' input events instead of a time.

`TimePicker` and `InputOTP` read left to right on a right-to-left page, so 10:12 no longer shows as 12:10 and a code no longer runs backwards. An outline `ToggleGroup` is closed and rounded at both ends there. A phone opens its letter keyboard for the AM/PM segment.

An uncontrolled `InputOTP` returns to its `defaultValue` on a form reset. Before, the old code stayed and was submitted. The active slot follows a value set from outside while the field has focus.

`CopyField` takes any `value` and shows and copies it as text, with `null` and `undefined` as an empty string. Before, a number unmounted the page. `onCopy` gets that text.

A `PasswordInput` showing its password is masked on its form's `submit` event, and shows it again if the page stays. A script's `form.submit()` fires no such event, so call `form.requestSubmit()` instead.
