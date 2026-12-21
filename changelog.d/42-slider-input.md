feat(slider): SliderInput types an exact value

`SliderInput` is a number input for one thumb of a slider: give both the same `value` and `onValueChange`. A typed number reaches the slider on Enter or blur, rounded to `step` and kept between `min`, `max` and the other thumb; Escape brings the current value back. The slider now needs `ui/input`, which `van add` copies with it; import its `input.css` to style the field.
