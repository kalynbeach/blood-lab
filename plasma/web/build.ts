import { $ } from "bun"
import { readdir, mkdir, rename, rm, mkdtemp } from "node:fs/promises"
import { resolve } from "node:path"

const root = resolve(import.meta.dir, "../..")
const dist = resolve(import.meta.dir, "dist")
const linker = Bun.env.BLOOD_WASM_LD ?? "/opt/homebrew/opt/lld@22/bin/wasm-ld"
await $`blood pkg fetch`.cwd(root)
const lock = await Bun.file(resolve(root, "package.lock")).text()
const entry = lock.split("LockedDep {").find(dep => dep.includes('name: "ui.web"'))
const hash = entry?.match(/blake3:(\w+)/)?.[1]
if (!hash) throw Error("Missing ui.web in package.lock")
const ui = resolve(root, ".blood/pkgs", hash, "js")
const out = await mkdtemp(dist + "-")

async function adapt(name: string, edits: [string, string][]) {
  let code = await Bun.file(resolve(ui, name)).text()
  for (const [from, to] of edits) {
    if (code.split(from).length !== 2) throw Error(`Review ui.web change in ${name} near ${from}`)
    code = code.replace(from, to)
  }
  await Bun.write(resolve(out, name), code)
}

try {
  await $`BLOOD_WASM_LD=${linker} blood build web --target wasm32 --emit cdylib -o ${out}/surface.wasm`.cwd(root)
  await adapt("window.js", [["get dead()", "wasm: e, handle, get dead()"]])
  await adapt("render.js", [
    ["renderer(back, fail, overlay = null)", "renderer(back, fail, overlay = null, useGPU = true)"],
    ["&& navigator.gpu) {", "&& useGPU && navigator.gpu) {"],
    ["[FACE.tabularMono]:", "[FACE.user]: '400 {s}px \"Departure Mono\",ui-monospace,monospace',\n  [FACE.tabularMono]:"],
  ])
  await adapt("host.js", [
    ["start().catch(fail)", ""],
    ["renderer(back, onDeviceLost, overlayBack)", "renderer(back, onDeviceLost, overlayBack, false)"],
    ["paint(frame)\n      sync(frame", "paint(frame)\n      opts.paint(frame, scale)\n      sync(frame"],
    ["observer = new ResizeObserver(resize)", "await opts.open(ui, send, resize)\n    listen(document, 'visibilitychange', () => document.hidden ? clearSchedule() : send())\n    observer = new ResizeObserver(resize)"],
    ["if (tornDown || ui.dead) return null\n    const mySeq", "if (document.hidden || tornDown || ui.dead) return null\n    const mySeq"],
    ["const isInputElement =", "const mods = e => ((/Mac/.test(navigator.platform) ? e.metaKey : e.ctrlKey) ? 1 : 0) | (e.shiftKey ? 2 : 0)\nconst isInputElement ="],
    ["send(type, 0, pt[0], pt[1])", "send(type, mods(e), pt[0], pt[1])"],
    ["send(ev.down, 0, pt[0], pt[1])", "send(ev.down, mods(e), pt[0], pt[1])"],
    ["function fail(err) {", "function fail(err) {\n  console.error(err)"],
  ])
  for (const file of ["abi.js", "editor.js", "trap.js"]) await Bun.write(resolve(out, file), Bun.file(resolve(ui, file)))
  const site = resolve(import.meta.dir, "site")
  for (const file of await readdir(site)) await Bun.write(resolve(out, file), Bun.file(resolve(site, file)))
  await $`bun ${resolve(import.meta.dir, "../web_audio/build.ts")} ${resolve(out, "audio")}`.cwd(root)
  const fonts = resolve(import.meta.dir, "../panel/fonts")
  await Bun.write(resolve(out, "departure-mono.woff2"), Bun.file(resolve(fonts, "DepartureMono-Regular.woff2")))
  await Bun.write(resolve(out, "departure-mono-ofl.txt"), Bun.file(resolve(fonts, "OFL.txt")))
  const icons = resolve(import.meta.dir, "../brand")
  if (await Bun.file(resolve(icons, "icon-192.png")).exists()) {
    await mkdir(resolve(out, "icons"))
    for (const name of ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.svg"]) {
      await Bun.write(resolve(out, "icons", name), Bun.file(resolve(icons, name)))
    }
  }
  const assets = (await readdir(out, { recursive: true, withFileTypes: true }))
    .filter(file => file.isFile()).map(file => resolve(file.parentPath, file.name).slice(out.length + 1)).sort()
  const digest = new Bun.CryptoHasher("sha256")
  for (const name of assets) digest.update(name).update(await Bun.file(resolve(out, name)).bytes())
  const worker = await Bun.file(resolve(import.meta.dir, "offline.js")).text()
  const version = digest.update(worker).digest("hex").slice(0, 20)
  await Bun.write(resolve(out, "offline.js"), `const version = "${version}"\nconst assets = ${JSON.stringify(assets)}\n${worker}`)
  await rm(dist, { recursive: true, force: true })
  await rename(out, dist)
  console.info(`Plasma ${version} · ${assets.length} assets in plasma/web/dist`)
} finally {
  await rm(out, { recursive: true, force: true })
}
