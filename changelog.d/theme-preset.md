feat(theme): theme.preset applies a named look

`theme.preset` in `van.config.json` names a whole look: `default`, `compact`, `rounded`, `sharp`, `dense` or `soft`. A preset sets other theme keys only (control scale, density, text scale, radius kinds, ring width and shadow strength), never a color or a `components` entry, and any theme key the config sets beside it wins leaf by leaf. `default` sets nothing, so a config without a preset, or with `default`, generates the same `van.css` as before.
