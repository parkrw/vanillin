fix(slider): thumbs carry the slider's name

Each thumb takes the name from the slider's `aria-label` or `aria-labelledby`. A range's thumbs append "minimum" and "maximum"; three or more append "1 of 3" and so on.
