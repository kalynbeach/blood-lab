import { $ } from "bun"
import { mkdir, cp } from "node:fs/promises"

process.chdir(import.meta.dir)
const target = Bun.argv[2] ?? "all"
if (!["all", "web", "mac", "lib"].includes(target)) throw Error("Expected web, mac, lib or all")
await mkdir("build", { recursive: true })
if (target !== "web") {
  await $`blood build eigen --emit staticlib --emit-header build/eigen.h -o build/libeigen.a`
  if (target !== "lib") await $`bash mac/build.sh`
}
if (target === "web" || target === "all") {
  const linker = Bun.env.BLOOD_WASM_LD ?? "/opt/homebrew/opt/lld@22/bin/wasm-ld"
  await cp("web/site", "web/dist", { recursive: true })
  await $`BLOOD_WASM_LD=${linker} blood build eigen --target wasm32 --emit cdylib -o web/dist/eigen.wasm`
  for (const file of ["DepartureMono-Regular.woff2", "OFL.txt"]) {
    await cp("../plasma/panel/fonts/" + file, "web/dist/" + file)
  }
}
