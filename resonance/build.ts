import { $ } from "bun"
import { mkdir } from "node:fs/promises"

process.chdir(import.meta.dir)
const target = Bun.argv[2] ?? "all"
if (!["all", "mac", "web", "core"].includes(target)) throw Error("Expected mac, web, core or all")
await mkdir("build/web", { recursive: true })
if (target !== "web") {
  await $`blood build resonance --emit staticlib --emit-header build/resonance.h -o build/libresonance.a`
  if (target !== "core") await $`bun mac/bundle.ts`
}
if (target !== "mac") {
  const linker = Bun.env.BLOOD_WASM_LD ?? "/opt/homebrew/opt/lld@22/bin/wasm-ld"
  await $`BLOOD_WASM_LD=${linker} blood build resonance --target wasm32 --emit cdylib -o build/web/resonance.wasm`
  if (target !== "core") await $`bun web/build.ts`
}
