feat(skip-link): jump past navigation to main

`SkipLink` stays hidden until it takes keyboard focus, then moves focus to its target (`#main` by default), giving the target `tabindex="-1"` when it cannot otherwise take focus. A missing or unfocusable target makes it do nothing.
