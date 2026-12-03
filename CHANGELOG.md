# Changelog

Notable changes to vanillin, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); what a version number promises is in [docs/COMPAT.md](docs/COMPAT.md).

This file is generated. Each change adds a fragment to [changelog.d/](changelog.d/README.md), and `npm run changelog` folds them in at release. Do not edit it by hand.

## [0.1.0] - 2026-08-27

### Added

- 71 components as JSX and CSS you own

  Each `ui/<slug>/` is a JSX file and a stylesheet that you copy into your project and edit as your own, over the shared primitives in `lib/` and the design tokens in `styles/globals.css`. React 19 is the only runtime dependency.
- cli: van copies components into a project

  `van init`, `add`, `diff`, `update`, `build` and `list`. `add` brings the components and `lib/` files a component imports, and writes a `.van.json` sidecar beside each copy recording what it was given, so `diff` and `update` can tell your edits from the kit's. Node 18.17 or newer, nothing else.
- theme: theme from van.config.json

  `van build` turns `van.config.json` into `styles/van.css`, your overrides of the kit's tokens, imported after `globals.css`.
