fix(cli): add and update refuse an older kit

Breaking: `van add` and `van update` exit 1 and write nothing when the files they would write came from a newer kit. Update the kit, or pass `--overwrite` to go back to the older copies, which can also replace files you edited.
