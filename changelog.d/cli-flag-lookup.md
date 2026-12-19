fix(cli): van refuses every undefined flag

`--constructor`, `--toString` and the other names every JavaScript object inherits were accepted and ignored. Each now exits 1 as an unknown flag.
