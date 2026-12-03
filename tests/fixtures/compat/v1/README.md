# Frozen v1 consumer: never regenerate

This directory is byte-frozen. `tests/compat.unit.mjs` checks every file here against a digest, then runs the current `van` against a temporary copy, which is how a release that would break a project set up with v1 fails before it is tagged. Regenerating it, or running `npm run contracts`, `van` or any other generator over it, would turn that check into one that tests the current kit against itself.

`project/` is a consumer's tree as v1 writes it, captured on 2026-12-03 from the kit at `6cc2b94bcd0c` with `package.json` stamped 1.0.0: `van init`, `van add separator`, then three edits of the consumer's own:

- `components/ui/separator/separator.css` gains a `.separator--dashed` rule;
- `components/lib/cn.js` gains `export const cx = cn`;
- `van.config.json` sets `theme.radius` to `0.75rem`, followed by `van build`.

`release/` holds the v1.0.0 copies of the two kit files the consumer edited. The test serves them in place of `raw.githubusercontent.com`, so `van update` finds its merge base offline.

If the digest check fails, restore this directory from git. If a later major changes what a project looks like, that is a new generation: add `tests/fixtures/compat/v2/` beside this one and keep this one.
