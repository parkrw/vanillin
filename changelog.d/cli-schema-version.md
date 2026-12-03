feat(cli): every format records a schemaVersion

`van.config.json`, each `.van.json` sidecar and `registry.json` carry `schemaVersion: 1`, and `init` writes `van.schema.json` beside the config for editor completion. A van that meets a newer format than it knows refuses before writing anything and says to update the kit. A file with no `schemaVersion` reads as 1.
