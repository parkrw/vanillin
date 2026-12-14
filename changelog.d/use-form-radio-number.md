fix(use-form): valueAsNumber holds for radios

A radio group registered with `valueAsNumber` stores the picked radio's value as a number. A number input registered with `valueAsNumber`, or a date input with `valueAsDate`, now submits a number or a `Date`, where submit read back the input's string, and `required` rejects the `NaN` an empty number input holds.
