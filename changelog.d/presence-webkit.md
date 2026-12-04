fix(disclosure): default-open panels paint open

An accordion item or collapsible that is open on its first render is open at first paint instead of growing from zero height; the height animation plays only when it is toggled.
