fix(cli): update installs new dependencies

When a release makes a component import one you do not have, `van update` installs that component first, with its own dependencies and `lib/` files, and `van diff` lists it as missing and exits 1. If the install fails, the component that needs it is left as it was and the next run tries again. A dependency you deleted stays deleted. Naming a component in `van update` or `van diff` now also covers the `lib/` files its installed dependencies need.

When an update was cut off after writing a file and before recording it, the next `van update` records it, so a later release does not conflict on a file you never edited. Sidecars are now written beside the old copy and renamed into place, as component files are. A `.van.json` that cannot be read, such as one holding git conflict markers, now stops every command before it writes, and the error names the file.
