fix(cli): an interrupted write keeps the old file

`van` writes each component, lib, stylesheet, config and CSS file beside its target and renames it into place, so a write that is killed or fails partway leaves the previous copy whole. A file's mode and a symlinked file's link survive the write, a read-only file is still refused, and a file whose directory refuses the temp file or the rename is written in place.
