fix(calendar): keyboard skips disabled days

The tab stop falls to the first enabled day in view when the focused, selected and current days are disabled, arrow keys, Home, End and Page Up or Down step over disabled days, and keys pressed in the month and year dropdowns or the nav buttons reach those controls.
