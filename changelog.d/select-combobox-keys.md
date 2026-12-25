fix: select and combobox take any value

A value such as `__proto__` or `constructor` shows its label and submits with the form, where it unmounted the tree or was dropped.

Under `autoHighlight`, the arrow keys and the pointer move the highlight off the first match and Enter picks the highlighted option. The highlight returns to the first match when the query or the options change, or when the pointer leaves the highlighted option.

`ComboboxEmpty` goes away when a matching option loads, and stays away while a disabled option matches. With `showClear`, Backspace in an empty input clears a single value. A closed `SelectContent` or `ComboboxContent` is `display: none` even when its `className` or `style` sets `display`.
