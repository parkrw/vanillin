remove(cli): --yes, -y and --force are gone

Breaking: each now exits 1 as an unknown flag. Use `van add --all` in place of `van add --yes` or `van add -y`, drop either one where you name components, and use `--overwrite` in place of `--force`.

`van --help` and the CLI page now say what `--overwrite` does for each command. `van update --overwrite` replaces files that both you and the kit changed, conflicts included, and keeps a file only you edited; `van add <slug> --overwrite` resets a component you edited.

`van list` counts only the kit's components as installed, so folders of your own beside them no longer add to the total.
