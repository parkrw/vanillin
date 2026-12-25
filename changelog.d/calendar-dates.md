change(date-input): breaking, use onValueChange

Breaking: `DateInput`'s `onChange` is now `onValueChange`, with the same `Date | null`. Rename it at each call. `onChange` still works, but as the input's own: it gets the event, and the raw text with it. So inside a `Controller`, pass `onValueChange={field.onChange}` and leave `field.onChange` out of what you spread, or the form stores the text.

Enter in a `DateInput` commits the date, keeps focus in the field and submits the form around it; before, it submitted nothing and dropped focus. Text that is not a date stays, marked invalid, and Enter does not submit it. An uncontrolled `DateInput` returns to its `defaultValue` on a form reset.

`Calendar` is controlled whenever you pass `selected`, and `undefined` or `null` then means no day. Before, a calendar cleared to `undefined` showed the first day picked. To let it hold its own selection, leave the prop out. Its `locale` now follows `DirectionProvider`'s when unset, and each day is a `gridcell`, so a screen reader hears which one is selected. Under a locale with months of its own, such as Persian, the caption and day names give the Gregorian months the grid shows.

An Invalid Date counts as no date in both, where it used to unmount the page.
