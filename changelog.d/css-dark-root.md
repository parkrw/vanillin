fix(css): dark rules match only a root .dark

Dark mode is root-only: put `.dark` on `<html>`. Dark-only component rules are written `:where(html).dark …`, so a `.dark` wrapper further down no longer half-applies them.
