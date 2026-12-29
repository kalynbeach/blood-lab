import { $ } from "bun"
import { mkdir } from "node:fs/promises"

process.chdir(import.meta.dir)
await mkdir("build/proof", { recursive: true })
await $`blood check`
await $`blood test`
await $`blood lint`
await $`bun build.ts`
const app = "build/Resonance.app/Contents/MacOS/Resonance"
await $`${app} --proof`
await $`bun web/check.js build/proof/mac/after.resonance.json build/proof/mac/after-export.png`
await $`${app} --render build/proof/web/swept.resonance.json build/proof/mac/web-import.png`
await $`cmp build/proof/mac/after-export.png build/proof/mac/web-import.png`
await $`bun web/check.js --portable`
await $`cmp build/proof/web/initial-plate.png build/proof/portable/initial-plate.png`
