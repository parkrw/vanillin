fix(cli): update installs new dependencies

When a release makes a component import one you do not have, `van update` installs that component first, with its own dependencies and `lib/` files, and `van diff` lists it as missing and exits 1. If the install fails, the component that needs it is left as it was and the next run tries again. A dependency you deleted stays deleted.

An update cut off before it recorded a file no longer makes the next release conflict on it, and a sidecar is written whole or not at all. A `.van.json` that cannot be read, such as one holding git conflict markers, now stops every command before it writes, and the error names the file.
