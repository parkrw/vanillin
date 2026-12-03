#!/usr/bin/env node
import { writeFileSync } from "node:fs"
import { resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { configJsonSchema } from "./config-schema.mjs"

const out = resolve(dirname(fileURLToPath(import.meta.url)), "..", "van.schema.json")
writeFileSync(out, JSON.stringify(configJsonSchema(), null, 2) + "\n")
console.log("wrote", out)
