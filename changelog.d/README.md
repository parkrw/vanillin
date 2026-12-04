# changelog fragments

Every pull request adds one file here instead of editing `CHANGELOG.md`, whatever it touches. Two PRs that each add their own file never touch the same lines.

A fragment is `changelog.d/<slug>.md`, the slug short kebab-case for the change, prefixed by the issue number when there is one: `26-v1-compat-policy.md`.

Its first line has the shape of the PR title it travels with, `type(scope): summary`, and says what a consumer can now do or rely on, or, for internal work, what changed for the people working on the kit. Keep it under 50 characters. The scope is the component slug, the `lib/` file's name (`use-form` for `lib/use-form.js`), `lib` for several of them, `cli`, `theme`, `css`, or a family's name when one change lands across it alike (`overlays`); leave it off for a change with no single home. Detail that does not fit, such as what an upgrader has to do, goes in one or more paragraphs after a blank line. Write each paragraph as one line, with no list markers.

The type picks the heading the release files the entry under:

| Type | Heading |
|---|---|
| `feat` | Added |
| `fix` | Fixed |
| `deprecate` | Deprecated |
| `remove` | Removed |
| `security` | Security |
| `test`, `ci`, `docs`, `chore`, `build` | Internal |
| any other (`change`, `perf`, `refactor`, …) | Changed |

Internal comes last in a release's section, after Security, so a consumer can stop reading there.

A change that breaks something [docs/COMPAT.md](../docs/COMPAT.md) covers says so in its first words, and says what to do instead.

At release, bump `package.json`'s version, run `npm run contracts`, then `npm run changelog`: it folds every fragment into a `## [<version>] - <date>` section at the top of `CHANGELOG.md` and deletes them. `npm run changelog -- --check` prints that section and changes nothing.

CI runs `npm run changelog:guard` on every pull request. It fails when:

- a fragment's first line is not `type(scope): summary`, or detail follows it without a blank line;
- the PR changes any file and adds no fragment, unless it is a release;
- `package.json`'s version has no `## [<version>]` section in `CHANGELOG.md`, or a release leaves fragments behind;
- `CHANGELOG.md` differs from what `npm run changelog` writes from the fragments the PR deletes.
