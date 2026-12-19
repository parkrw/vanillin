feat(slider): tick marks with optional labels

`tickStep` marks the multiples of a value and `tickCount` draws that many evenly spaced marks; either way the marks include `min` and `max`. `tickLabels` writes the values beside the marks, shortened for large numbers. A slider with marks reserves room for them with a margin below it, or beside it when vertical. The slider now needs `lib/format.js`, which `van add` copies with it.
