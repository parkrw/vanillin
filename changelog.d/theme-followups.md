fix(theme): typography scales; menus stay on top

The typography component's headings, `.lead`, `.large`, `.small` and `.muted` now follow `theme.text.scale` like its paragraphs, so a lead paragraph stays larger than body text at every scale; at the default scale nothing changes. `theme.layers.navigation` now clamps to at least 1: at 0 the open navigation panel tied with a second menu's triggers further down the page, and they drew through it.
