feat(step-progress): step N of M with a spinner

`ui/step-progress` renders a fixed-width `Progress` bar that reads "Step 3 of 9" to a screen reader, with a `Spinner` beside it while `live` is set, small enough for a table cell. `pct` sets the fill directly when a job knows its own percentage, and the fill grows from the right in right-to-left text.
