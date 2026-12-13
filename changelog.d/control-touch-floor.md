fix(theme): controls keep a 24px touch target

Below `theme.control.scale` 1, the buttons inside an input group, the combobox input and trigger, copy-field and attachment actions, the sidebar trigger, small menu buttons and sub-buttons, and tab triggers no longer drop under 24px, the WCAG 2.5.8 minimum target size. Each reads `--control-height-2xs` or `--control-height-xs` through `max(24px, …)`, and the tab list grows to keep its triggers 24px tall. Nothing changes at scale 1 and above. A chip's body still shrinks with its step.
