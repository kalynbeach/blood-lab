import { $ } from "bun"
import { readdir, mkdir, rename, rm, mkdtemp } from "node:fs/promises"
import { resolve } from "node:path"
import { buildAudio } from "../web_audio/build.ts"

const root = resolve(import.meta.dir, "../..")
const dist = resolve(import.meta.dir, "dist")
const linker = Bun.env.BLOOD_WASM_LD ?? "/opt/homebrew/opt/lld@22/bin/wasm-ld"
const assetsOnly = Bun.argv.includes("--assets-only")
const stamp = Bun.file(resolve(root, ".blood/web-wasm"))

async function inputs() {
  const files = ["workspace.blood", "package.lock", "plasma/web/build.ts", "plasma/web_audio/build.ts"]
  for await (const name of new Bun.Glob("plasma/**/*.blood").scan({ cwd: root })) files.push(name)
  const hash = new Bun.CryptoHasher("sha256")
  hash.update(await $`blood --version`.cwd(root).text()).update(linker)
  for (const name of files.sort()) {
    hash.update(JSON.stringify(name)).update(Bun.SHA256.hash(await Bun.file(resolve(root, name)).bytes()))
  }
  return hash.digest("hex")
}

await $`blood pkg fetch`.cwd(root)
const source = await inputs()
if (assetsOnly && !await stamp.exists()) throw Error("Run bun plasma/web/build.ts first")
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
  if (assetsOnly) await Bun.write(resolve(out, "surface.wasm"), Bun.file(resolve(dist, "surface.wasm")))
  else await $`BLOOD_WASM_LD=${linker} blood build web --target wasm32 --emit cdylib -o ${out}/surface.wasm`.cwd(root)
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
    ["sync(frame, type === ev.down)", "sync(frame, type === ev.down)\n      opts.synced()"],
    ["const isInputElement =", "const PANES = { [ROLE.list]: 'listbox', [ROLE.group]: 'group' }\nconst isInputElement ="],
    ["function create(id, input) {", "function create(id, input, pane) {"],
    ["document.createElement(input ? 'input' : 'button')", "document.createElement(input ? 'input' : pane ? 'div' : 'button')"],
    ["} else b.type = 'button'", "} else if (!pane) b.type = 'button'"],
    ["b ??= create(c.id, input)", "const pane = PANES[c.role], name = c.name || c.value\n        b ??= create(c.id, input, pane)"],
    ["if (b.ariaLabel !== c.name) b.ariaLabel = c.name", "if (b.ariaLabel !== name) b.ariaLabel = name"],
    ["} else if (b.role) {", "} else if (pane) {\n          b.role = name ? pane : 'none'\n          b.tabIndex = name ? 0 : -1\n        } else if (b.role) {"],
    ["c.value !== c.name && !isMixedSwitch", "c.value !== name && !isMixedSwitch"],
    ["!ch.dataset?.offscreen && typeof", "!ch.dataset?.offscreen && ch.tabIndex >= 0 && typeof"],
    ["observer = new ResizeObserver(resize)", "await opts.open(ui, send, resize)\n    listen(document, 'visibilitychange', () => document.hidden ? clearSchedule() : send())\n    observer = new ResizeObserver(resize)"],
    ["if (tornDown || ui.dead) return null\n    const mySeq", "if (document.hidden || tornDown || ui.dead) return null\n    const mySeq"],
    ["const isEditableTarget =", "const mods = e => ((/Mac/.test(navigator.platform) ? e.metaKey : e.ctrlKey) ? 1 : 0) | (e.shiftKey ? 2 : 0)\nconst isEditableTarget ="],
    ["send(type, 0, pt[0], pt[1])", "send(type, mods(e), pt[0], pt[1])"],
    ["send(ev.down, 0, pt[0], pt[1])", "send(ev.down, mods(e), pt[0], pt[1])"],
    ["function fail(err) {", "function fail(err) {\n  console.error(err)"],
    ["else clearSchedule()\n    fail(err)", "else clearSchedule()\n    fail(err)\n    opts.failed()"],
  ])
  for (const file of ["abi.js", "editor.js", "trap.js"]) await Bun.write(resolve(out, file), Bun.file(resolve(ui, file)))
  const site = resolve(import.meta.dir, "site")
  for (const file of await readdir(site)) await Bun.write(resolve(out, file), Bun.file(resolve(site, file)))
  await buildAudio(resolve(out, "audio"), assetsOnly ? resolve(dist, "audio/web_audio.wasm") : undefined)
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
  const release: Record<string, string> = {}
  for (const name of assets) release[name] = "sha256-" + new Bun.CryptoHasher("sha256").update(await Bun.file(resolve(out, name)).bytes()).digest("base64")
  const signature = JSON.stringify([source, release["surface.wasm"], release["audio/web_audio.wasm"]])
  if (source !== await inputs() || (assetsOnly && signature !== await stamp.text())) {
    throw Error("Wasm inputs or outputs changed. Run bun plasma/web/build.ts")
  }
  const worker = await Bun.file(resolve(import.meta.dir, "offline.js")).text()
  const version = new Bun.CryptoHasher("sha256").update(JSON.stringify(release)).update(worker).digest("hex").slice(0, 20)
  await Bun.write(resolve(out, "offline.js"), `const version = "${version}"\nconst assets = ${JSON.stringify(release)}\n${worker}`)
  await rm(dist, { recursive: true, force: true })
  await rename(out, dist)
  if (!assetsOnly) await Bun.write(stamp, signature)
  console.info(`Plasma ${version} · ${assets.length} assets in plasma/web/dist`)
} finally {
  await rm(out, { recursive: true, force: true })
}
