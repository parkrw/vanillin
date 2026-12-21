fix: refs, handlers, forms and charts behave

Every component that keeps a ref or an event handler of its own now runs yours beside it. Before, `ref` on `PopoverContent`, `DialogContent` or `ScrollArea`, or `onBlur` on `InputOTP`, `DateInput` or a form field, replaced the component's and switched it off. In those, call `event.preventDefault()` in your handler to skip the component's, except in `DateInput`'s `onBlur`, which runs once the typed date is committed. `lib/compose-refs.js` adds `useComposedRefs`, and `lib/compose-handlers.js` and `lib/use-form-reset.js` are new.

A press outside a dialog nested in a `Dialog`, `Sheet` or `Drawer` closes only the nested one, and a file picker canceled inside a dialog leaves it open. A `Drawer` whose owner refuses a swipe comes back into view. The buttons in `AttachmentViewer` and `TourCallout` no longer submit a form around them.

Without a resolver, a `useFieldArray` edit updates `formState.isValid` at once, and a `Controller` change updates `formState.isDirty`. A form reset returns a named or required `Select` or `Combobox` to its default. A closed `Combobox` shows the label of its value, keeps `defaultInputValue`, and follows a value its owner changes. Enter that confirms an IME composition picks nothing in `Combobox` or `Command`.

`useDataTable` with `manualPagination` keeps its page while the row count is 0. `DataTableFacetedFilter` counts booleans and blanks and sorts numbers by size, and a canceled column drag ends.

Bars stay inside the plot when zero is off the axis, and an all-negative series runs up to zero. Bar, line, area, pie, radar and radial charts keep their labels beside the plot on RTL pages, and their arrow keys step the way they point. Escape on a chart with nothing active reaches the dialog around it. A legend toggle with no configured label is named by its series.

`Cost` accepts either digit bound alone. `RelativeTime` shows nothing for a date it cannot read, and a fresh live one ticks at once beside old ones. `DateInput` reports no change when left unedited.

A toast stays while the keyboard is on one of its buttons, and plays its exit. A `NavigationMenu` panel closes when focus leaves the menu, and ArrowDown enters one already open. Enter follows a `DropdownMenuItem` rendered as a link. A carousel's `select` listener reads the slide just reached. `MessageScroller` stays at the end when its viewport shrinks. A controlled `Tabs` reports a click once, `Calendar`'s year dropdown opens the nearest allowed month, `Progress` fills past `max`, `Stepper` skips missing steps, and `CopyField` keeps focus on a plain HTTP page.
