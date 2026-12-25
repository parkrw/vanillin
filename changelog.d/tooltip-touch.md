fix(overlays): a tap opens no tooltip or card

The focus a tap leaves on a `TooltipTrigger` or `HoverCardTrigger` no longer opens its content. Focus from the keyboard, a mouse or a pen still does.

`HoverCardTrigger` keeps its `hover-card-trigger` class when you pass a `className`, and closed tooltip or hover card content stays hidden when a class or inline style sets its `display`.

`ModeToggle` takes one of its two `labels` and keeps the default for the other, so the button always has a name.
