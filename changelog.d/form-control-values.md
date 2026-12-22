fix: form controls submit their values

`Checkbox`, `Switch`, `RadioGroup` and `Slider` take `name` and submit with a native form, each thumb of a range under the same name. A checked `Checkbox` or `Switch` sends its `value`, `"on"` by default. Resetting the form returns a named, uncontrolled one of the four to its default. A `Select` whose value has no matching item submits it instead of an empty string.

`Slider` lands on its grid when `min` has decimals, and a touch the browser cancels ends the drag.
