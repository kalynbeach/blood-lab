import { $ } from "bun"
import { resolve } from "node:path"

process.chdir(resolve(import.meta.dir, ".."))
await $`blood check`
await $`blood test`
await $`blood lint`
await $`bun build.ts`
await $`codesign --verify --deep --strict --verbose=2 build/Feedback.app`
await $`plutil -lint build/Feedback.app/Contents/Info.plist`
await $`bun proof/fixtures.ts`
await $`bun proof/history.js`
await $`bun proof/web.js`
const flags = Bun.argv.includes("--pace") ? ["--pace"] : []
await $`build/Feedback.app/Contents/MacOS/Feedback --proof ${flags}`
await $`bun proof/offline.js`
if (flags.length) await $`bun proof/pacing.js`
