fix(cli): an interrupted write keeps the old file

`van` writes each file beside its target and renames it into place, so a write that is killed or fails partway leaves the previous copy whole. A file's mode and a symlinked file's link survive the write, and a read-only file is still refused.
