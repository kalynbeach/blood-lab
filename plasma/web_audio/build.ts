import { $ } from "bun"
import { cp, mkdir } from "node:fs/promises"
import { join, resolve } from "node:path"

export async function buildAudio(out: string, reuse?: string) {
  await mkdir(out, { recursive: true })
  const wasm = join(out, "web_audio.wasm")
  if (reuse) await Bun.write(wasm, Bun.file(reuse))
  else {
    const linker = Bun.env.BLOOD_WASM_LD ?? "/opt/homebrew/opt/lld@22/bin/wasm-ld"
    await $`BLOOD_WASM_LD=${linker} blood build web_audio --release --target wasm32-unknown-unknown --emit cdylib -o ${wasm}`.cwd(resolve(import.meta.dir, "../.."))
  }
  if (WebAssembly.Module.imports(new WebAssembly.Module(await Bun.file(wasm).arrayBuffer())).length) throw new Error("the module has imports")
  await cp(join(import.meta.dir, "js"), out, { recursive: true })
}

if (import.meta.main) {
  const target = process.argv[2]
  if (!target) throw new Error("usage: bun plasma/web_audio/build.ts OUT_DIR")
  await buildAudio(resolve(target))
}
