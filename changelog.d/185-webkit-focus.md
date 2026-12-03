fix(overlays): focus and Escape hold in Safari

When a click leaves focus on `<body>`, as it does in Safari: Escape on a `Popover` returns focus to its trigger, Escape closes an open `NavigationMenu` in viewport mode, and opening a `SelectField` touches it, so under `mode: "onTouched"` a pick clears its error at once rather than on the next blur.
