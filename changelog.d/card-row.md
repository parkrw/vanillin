feat(card-row): cards wrap into balanced rows

`ui/card-row` lays out up to five cards side by side, steps down on its own width into balanced, centered rows (five, then three over two, then two, two and one), and takes a `span` per card through `CardRowItem` and a `max` per row.
