import { cp, mkdir } from "node:fs/promises"
import { join, resolve } from "node:path"

const target = process.argv[2]
if (!target) throw new Error("usage: bun plasma/web_audio/build.ts OUT_DIR")
const out = resolve(target)
await mkdir(out, { recursive: true })
const env = { BLOOD_WASM_LD: "/opt/homebrew/opt/lld@22/bin/wasm-ld", ...process.env }
const wasm = join(out, "web_audio.wasm")
const build = Bun.spawn(
  ["blood", "build", "web_audio", "--release", "--target", "wasm32-unknown-unknown", "--emit", "cdylib", "-o", wasm],
  { cwd: resolve(import.meta.dir, "../.."), env, stdout: "inherit", stderr: "inherit" },
)
if (await build.exited !== 0) process.exit(1)
if (WebAssembly.Module.imports(new WebAssembly.Module(await Bun.file(wasm).arrayBuffer())).length) throw new Error("the module has imports")
await cp(join(import.meta.dir, "js"), out, { recursive: true })
