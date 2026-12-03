fix(overlays): no dangling aria-labelledby

`DialogContent` and `PopoverContent` point `aria-labelledby` and `aria-describedby` only at a title or description that exists and has content, so an untitled dialog falls back to its other names, and development builds warn once.
