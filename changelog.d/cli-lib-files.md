feat(cli): van add takes a lib file by name

`van add schema.js` copies a `lib/` file you import yourself, with the `lib/` files it imports. `van diff` and `van update` with no names then follow it, in a project with or without components. Delete the file to drop it. `van add data-table` now brings `lib/use-data-table.js`, and `ui/data-table` exports `useDataTable` and `flexRender`.
