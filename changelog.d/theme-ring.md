feat(theme): theme.ring sizes every focus ring

`theme.ring` in `van.config.json` sets `--ring-width` and `--ring-offset`, which every component's box-shadow focus ring is now drawn with, the destructive and invalid rings included; the slider thumb and the components that draw focus with an outline keep their own widths. `width` and `offset` take `px` or `rem`; a width under 2px is refused (WCAG 2.4.13) and an offset over 4px is clamped. An offset opens a gap in `--background` between the control and its ring. The defaults, 3px at offset 0px, render exactly as before.
