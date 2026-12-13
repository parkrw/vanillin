fix(typography): headings follow theme.text.scale

The typography component's headings, `.lead`, `.large`, `.small` and `.muted` follow `theme.text.scale` like its paragraphs, so a lead paragraph stays larger than body text at every scale. At the default scale nothing changes.
