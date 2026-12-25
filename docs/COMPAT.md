# Compatibility

What a vanillin version number promises, from 1.0.0 on. The kit is copied, not installed, so there is no semver range for a package manager to resolve: a project pins a tag and moves with `van update`. The promise is about that move. Between two releases of the same major, `van update` brings a project forward without the project changing its own code, styles or files.

## Versions

There is one version for the whole kit, `package.json`'s. It is tagged `vX.Y.Z` on the commit that carries it, and CI's release job fails `main` until that tag exists. Every sidecar records it as `kitVersion`, and `van update` merges each component file you edited against the copy you were given; Upgrading says where it finds that copy. Per-component versions are refused (`docs/DECISIONS.md`): copy-paste has no answer to two components wanting different versions of one primitive.

| Release | May contain |
|---|---|
| major | anything covered below renamed, removed, or changed in meaning, each with its upgrade step in the changelog |
| minor | additions: a component, export, prop, prop value, class, `data-*` key or value, token, `lib/` export, CLI flag, optional format field; and deprecations |
| patch | fixes that change nothing covered, including any change to a CSS declaration's value |

A fix to behaviour that was wrong is a patch even when someone relied on the wrong behaviour; the changelog says what moved. A change to intended, documented behaviour, a default included, is major.

Before 1.0.0, any release may break, and its changelog says so. `formatDuration` changing its default engine after v0.1.0 is the example on record.

There are no ranges to resolve: a project picks a tag (`git -C ~/vanillin checkout v1.4.0`), runs `van update`, and reads `CHANGELOG.md` for each version it crossed. A conflicted `van update` points at that file.

## What is covered

| Surface | Covered | Checked by |
|---|---|---|
| Components | every export of `ui/**` and its name, every prop's name, accepted values and default, and the arguments each callback receives | the inventory below for export names; review for the rest |
| Styling hooks | every class in `ui/**/*.css` or in a literal `className` in `ui/**` source, and every `data-*` key, with each literal value, that `ui/**` or `lib/**` source writes | `tests/fixtures/inventory.json`, through `tests/conformance.unit.mjs` and `npm run contracts` |
| Tokens | the name of every custom property in `styles/globals.css` and `styles/defaults.css`, and the `van.config.json` keys that set them | review |
| `lib/` | every export's name, parameters, options and return shape | the inventory below for export names; review for the rest |
| Formats | `van.config.json`, the `.van.json` sidecars (component, `lib/` and `styles/`), `registry.json` | `schemaVersion`, and `tests/compat.unit.mjs` against the frozen v1 project |
| CLI | commands, flags, and exit codes, such as `van diff` exiting 1 when files differ | `tests/cli.unit.mjs` (current behaviour only) |

**Components.** Exports and props are what a consumer's own code calls, so a rename there breaks code `van update` never touches.

**Styling hooks.** Every class and `data-*` value is covered, not only each component's root class. README promises "every part has a stable class" and `data-*` attributes as the way to style state, so a freeze of root classes alone would make that promise false. Adding one is minor; renaming or removing one is major. A value computed at runtime (`data-orientation={orientation}`) is covered by key, since no reading of the source can list its values; the values it takes follow from the prop that sets it, which is covered as a prop. A class built at runtime (`` `${base}--${variant}` ``) is covered by the stylesheet rule that names it. A `lib/` primitive's writes, such as the `data-side` the anchor positioner sets, are recorded under `lib/<file>`, because every component that imports it carries them.

**Tokens.** Names only. A consumer's `van.config.json` and their own CSS refer to tokens by name; the values are visual tuning.

**`lib/`.** Every copied component imports from `lib/`, and `van update` keeps `lib/` current beside components a consumer may have edited. An edited component still calling the old signature of an updated primitive is a break the consumer cannot see coming, so signatures are covered from 1.0.0.

**Formats.** Each format carries `schemaVersion`. A change to its shape bumps that number, and the CLI keeps a reader for the previous version, so a project written by the last major still reads. A file whose `schemaVersion` is newer than the CLI knows is refused before anything is written, with a message saying to update the kit. A sidecar that does not parse is refused the same way, by name. A file with no `schemaVersion` reads as 1. `lib/.van.json` has an optional `added`, the sorted names of the `lib/` files `van add` installed by name. `van diff` and `van update` with no names cover each one still on disk and in the kit, with its imports; every other file in `lib/` is covered only while an installed component imports it, so one a removed component left behind is ignored.

## What is not covered

- The declarations inside a CSS rule: colours, spacing, sizes, durations. Changing them is visual tuning, released as a patch, and an edited copy keeps its own.
- `site/`, `tests/`, `docs/`, and `scripts/` beyond what the CLI imports.
- The wording of CLI output. It is for people; scripts should read exit codes.
- `use-form`'s `_`-prefixed members (`control._fields`, `control._values` and the rest) and `createFormControl`. `Controller` reads these members, but it lives in `lib/use-form.js` beside them, so the two always change together, and a conformance rule fails when any other file in `ui/`, `lib/` or `site/` reads one, through `control` or any alias of it. Promoting them to API was rejected: it would freeze the in-place mutation model that the use-form cost and policy work (C22) may need to change. `createFormControl` is exported for tests.
- Internal exports, which serve the kit's own files and tests: every export of `ui/chart/seam.js` and `ui/composer/composer-dom.js`; `ActiveIndexContext`, `LayoutContext`, `PointerContext`, `collect`, `surfaceA11y`, `useActiveIndex`, `useChart` and `useElementSize`, which `ui/chart/chart.jsx` passes on from the first; `useDialog` and `isBackdropPress` in `ui/dialog`; `useDropdownMenu` in `ui/dropdown-menu`; `PanelSlot` in `ui/panel`; and in `lib/`, `curvePath`, `niceDomain`, `quantile`, `fitText`, `textWidth`, `hasDurationFormat`, `lockScroll`, `unlockScroll`, `systemPrefersDark`, `setByPath` and `unsetByPath`. Any release may rename or remove one. A conformance rule fails when a file in `ui/`, `lib/` or `site/` outside the export's own family imports it, unless the rule lists that file. The family is the component's directory, or the `lib/` file itself.
- The docs site's `pg-` classes and `data-pg` hooks.
- TypeScript types: none ship. A generated `.d.ts` joins the covered surface when it lands, and its first release cannot break any covered JavaScript export.

## Deprecation and removal

- A component on its way out gets a `deprecated` note in the registry (`DEPRECATED` in `scripts/build-registry.mjs`), which `van diff` and `van update` print for every project that has it. A prop, export, class, `data-*` value or token gets a `deprecate(…)` changelog fragment saying what to use instead.
- The notice ships in a minor release at least one minor before the major that removes the name. Until then a renamed name keeps working as an alias: a second class on the element, a second value written, a re-export.
- After removal, `van diff` and `van update` report a component the kit no longer ships as "no longer in the kit" and leave the project's copy as it is. Nothing is deleted from a project.
- A codemod is owed when a major's change is mechanical and lands in the consumer's own code: a renamed export, prop or class that call sites and stylesheets use. A change confined to the copied files needs none, because `van update` carries it. Either way the major's changelog lists each old name beside its new one.

## Upgrading

`git -C ~/vanillin fetch --tags`, `git -C ~/vanillin checkout vX.Y.Z`, then `van update`. It merges the kit's changes into files you edited, saves your side of a conflict as `<file>.orig`, and leaves `lib/` and `styles/` files you edited alone, reporting them. A component that an installed one newly requires is installed with it; one you deleted stays deleted. The merge base is the copy of the file whose hash the sidecar records: `van update` looks through every commit in the clone that changed the file, then fetches the release's copy from `raw.githubusercontent.com`, in the repo the sidecar's `source` names. When no copy matches, as for a file copied from an untagged commit that a shallow clone lacks, or GitHub cannot be reached or is not the source, a file both you and the kit changed is listed as `diverged — no base …, use --overwrite` and left as it is.

From v0.1.0: a project set up by v0.1.0 has no `lib/.van.json` or `styles/.van.json`, so `van update` cannot tell your edits to those files from the kit's and lists each that differs as `differs, and no recorded hash says why — use --overwrite`. Delete each listed file you never edited and run `van update` again; it writes the current copy and records it. For a file you did edit, copy your changes aside, do the same, then reapply them. Avoid `--overwrite` for this, because it also replaces component files you edited.

## How it is enforced

- **Inventory.** `npm run contracts` writes every class, `data-*` value and export name into `tests/fixtures/inventory.json`, and the conformance suite fails on any drift from it, so a rename is always a reviewed diff. `npm run contracts` records additions but refuses to drop a name; in a major release, `node scripts/inventory.mjs --write --breaking` records the removal. Internal exports are recorded with the rest, so removing one takes the same command, in any release.
- **The frozen v1 project.** `tests/fixtures/compat/v1/` is a consumer's tree as v1 writes it, byte-frozen and never regenerated. `tests/compat.unit.mjs` runs the current CLI against a copy of it: `van build` succeeds, `van diff` tells its edits from the kit's, `van update` brings it forward without clobbering an edit, a later kit's change merges into an edited file, and a format newer than the CLI knows is refused before anything is written. A format bumped without a reader for v1 fails it.
- **Changelog.** Every pull request adds a `changelog.d/` fragment, and a version bump without its `CHANGELOG.md` section fails CI; `changelog.d/README.md` has the rules.
- **Gaps.** Component props, `lib/` signatures, which of a component's files an export is imported from, token names and CLI flags have no machine check yet. Review holds them, and a generated `.d.ts` would cover the first three.

## Releasing

1. Bump `package.json`'s version, by the table above.
2. `npm run contracts`, which moves every sidecar's `kitVersion` and `source`.
3. `npm run changelog`, which folds `changelog.d/` into a new `CHANGELOG.md` section.
4. Open the PR; once CI is green and it is merged, tag the merge commit `vX.Y.Z` and push the tag.
