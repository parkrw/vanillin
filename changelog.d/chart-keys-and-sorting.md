fix: synced chart keys and text sorting work

In a chart synced to a longer one, the first arrow key moves at once. Before, ArrowLeft did nothing until it had counted down from the longer chart's position.

`useDataTable` sorts text and group headers in the reader's language, ignoring case and accents, with digits read as whole numbers: alice, Bob, item2, item10. Text such as "1.10" now sorts after "1.9", and "-10" after "-2", so keep decimals and negative numbers in a column of numbers. Numbers and `Date` objects sort as before, and `manualSorting` still leaves rows in the order they arrive.
