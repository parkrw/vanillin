fix(lib): forms and overlays keep your input

`useForm`: a watched number field keeps its decimal point while typing, and a `valueAsDate` field keeps its date across renders. A registered file input holds its `FileList` where it held a fake path and then crashed, and a `<select multiple>` holds an array of every picked value where it held the first. Submit passes `onValid` the values its rules checked, not an edit made while they ran. `setValue` on a group reaches the inputs inside it, and `watch` on a group follows them. `min` and `max` apply to dates and times, `required` rejects an empty list, and a field array row keeps its own error when rows move.

`parseDate` returns `null` for an offset past the last possible date and for a number it cannot read beside a month name, such as `4 mar 2o25`, where it returned an invalid or a guessed date. A regex with the `g` flag gives one answer in `s.string().regex()` and `pattern`. A chart whose values differ only by float noise no longer freezes the page.

`useDataTable`: a global filter returns to the first page, and a column filter accepts the numbers its facets report. `formatBytes` and `formatRelativeTime` move up a unit when rounding reaches it: `1 hour ago`, not `60 minutes ago`.

A floating element too tall for either side opens where less of it is hidden. A second finger no longer leaves a drawer half dragged, a `useDismissableLayer` layer inside another in the DOM closes first even when both mount open, a scroll lock keeps a sideways scroll offset, and a view transition cut short by the next one raises no error. `useRovingFocus` and `useDragResize` leave arrows held with Alt, Ctrl or Meta to the browser.
