import { $ } from "bun"
import { mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises"
import { resolve } from "node:path"
import { gzipSync } from "node:zlib"

const root = resolve(import.meta.dir, "..")
const dist = resolve(import.meta.dir, "dist")
const site = resolve(import.meta.dir, "site")
const brand = resolve(root, "brand")
const linker = Bun.env.BLOOD_WASM_LD ?? "/opt/homebrew/opt/lld@22/bin/wasm-ld"

await $`blood pkg fetch`.cwd(root).quiet()
const { cache_path } = await $`blood pkg info ui.web --json`.cwd(import.meta.dir).json()
if (!cache_path) throw Error("Missing ui.web in the package cache")
const ui = resolve(cache_path, "js")

const ADAPTED: Record<string, [string, string][]> = {
  "window.js": [["get dead()", "wasm: e, handle, get dead()"]],
  "render.js": [
    ["typeof navigator !== 'undefined' && navigator.gpu", "false"],
    ["const decoder =", "import { paintVectors, topBand } from './vectors.js'\nimport { paintText } from './text.js'\n\nconst decoder ="],
    ["const strokePart = scanStrokes(frame.strokes, strokeCount, fbClipCount)\n    const data =", "const strokePart = scanStrokes(frame.strokes, 0, fbClipCount)\n    const data ="],
    ["if (!qTotal && !sTotal && !hasRuns) return", "if (!qTotal && !sTotal && !runsInfo) return"],
    ["if (!sTotal && !hasRuns) {", "if (!sTotal && !runsInfo) {"],
    ["const top = Math.max(qMax, sMax, hasRuns ? runsInfo.maxBand : 0)", "const top = Math.max(qMax, sMax, hasRuns ? runsInfo.maxBand : 0, topBand(frame, wantOverlay))"],
    ["if (hasRuns && hasRunBand(runsInfo, b)) paintRunBand(target, runBuckets?.[b], scale)", "paintVectors(target, frame, b, wantOverlay, scale)\n        if (hasRuns && hasRunBand(runsInfo, b)) paintRunBand(target, runBuckets?.[b], scale)"],
    ["if (showShapes && showLabels && baseInterleave) {", "if (showShapes && showLabels && baseInk) {"],
    ["if (showShapes && showLabels && ovInterleave) {", "if (showShapes && showLabels && overlayInk) {"],
    ["align: rawAlign & 3,", "align: rawAlign & 3, flags: rawAlign,"],
    ["ink.fillText(text, tx, cy)", "paintText(ink, r, scale)"],
    ["[FACE.tabularMono]:", "[FACE.user]: '400 {s}px \"Departure Mono\",ui-monospace,monospace',\n  [FACE.tabularMono]:"],
  ],
  "host.js": [
    ["start().catch(fail)", ""],
    ["'aria-label', 'Dialog'", "'aria-label', frame.dialog"],
    ["load('surface.wasm').then(r => r.arrayBuffer())", "opts.wasm"],
    ["frame = ui.step(now, type, mods, a, b)", "opts.hear(now)\n      frame = ui.step(now, type, mods, a, b)"],
    ["paint(frame)\n      sync(frame", "paint(frame)\n      opts.painted(frame, scale)\n      sync(frame"],
    ["observer = new ResizeObserver(resize)", "opts.open(ui, send, resize, dispatchScroll)\n    observer = new ResizeObserver(resize)"],
    ["else clearSchedule()\n    fail(err)", "else clearSchedule()\n    opts.failed(err)"],
  ],
  "abi.js": [], "editor.js": [], "trap.js": [],
}

async function adapted(name: string) {
  let code = await Bun.file(resolve(ui, name)).text()
  for (const [from, to] of ADAPTED[name]) {
    if (code.split(from).length !== 2) throw Error(`Review the ui.web change in ${name} near: ${from}`)
    code = code.replace(from, () => to)
  }
  return code
}

type Parts = { surface: string, single: boolean }

async function bundle(dir: string, { surface, single }: Parts) {
  const { outputs: [page] } = await Bun.build({
    entrypoints: [resolve(dir, "main.js")], target: "browser", format: "esm", minify: true,
    define: { SURFACE: JSON.stringify(surface), SINGLE: String(single), TAP: JSON.stringify(await Bun.file(resolve(site, "tap.js")).text()) },
  })
  return page.text()
}

const digest = (data: string | Uint8Array, encoding: "hex" | "base64") => new Bun.CryptoHasher("sha256").update(data).digest(encoding)
const url = (type: string, data: Uint8Array) => `data:${type};base64,${Buffer.from(data).toString("base64")}`
const fill = (html: string, font: string, page: string) => html.replace("%FONT%", () => font).replace(page.startsWith("<") ? '<script type="module" src="%PAGE%"></script>' : "%PAGE%", () => page)

const work = await mkdtemp(dist + "-work-"), out = await mkdtemp(dist + "-")
try {
  await $`BLOOD_WASM_LD=${linker} blood build web --target wasm32 --emit cdylib -o ${work}/surface.wasm`.cwd(root)
  for (const name of Object.keys(ADAPTED)) await Bun.write(resolve(work, name), await adapted(name))
  for (const name of await readdir(site)) if (name.endsWith(".js") && name !== "tap.js") await Bun.write(resolve(work, name), Bun.file(resolve(site, name)))

  const put = async (name: string, data: string | Uint8Array) => {
    const path = name.replace(".", `.${digest(data, "hex").slice(0, 12)}.`)
    await Bun.write(resolve(out, path), data)
    return path
  }
  const wasm = await Bun.file(resolve(work, "surface.wasm")).bytes()
  const font = await Bun.file(resolve(root, "panel/fonts/DepartureMono-Regular.woff2")).bytes()
  const surface = await put("surface.wasm", wasm)
  const page = await bundle(work, { surface: "./" + surface, single: false })
  const html = await Bun.file(resolve(site, "index.html")).text()
  const manifest = await Bun.file(resolve(site, "unison.webmanifest")).json()
  const icons = ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.svg"]
  const drawn: string[] = []
  for (const name of icons) if (await Bun.file(resolve(brand, name)).exists()) drawn.push(name)
  await mkdir(resolve(out, "icons"))
  for (const name of drawn) await Bun.write(resolve(out, "icons", name), Bun.file(resolve(brand, name)))
  manifest.icons = drawn.filter(name => name.startsWith("icon-")).map(name => ({
    src: "icons/" + name, type: "image/png", sizes: name.includes("192") ? "192x192" : "512x512", purpose: name.includes("maskable") ? "maskable" : "any",
  }))
  const links = (text: string) => text.split("\n").filter(line => {
    const name = line.match(/href="\.\/icons\/([^"]+)"/)?.[1]
    return !name || drawn.includes(name)
  }).join("\n").replace(/<!--\/?install-->\n/g, "")
  await Bun.write(resolve(out, "index.html"), fill(links(html), "./" + await put("departure-mono.woff2", font), "./" + await put("unison.js", page)))
  await Bun.write(resolve(out, "unison.webmanifest"), JSON.stringify(manifest, null, 2))
  await Bun.write(resolve(out, "departure-mono-ofl.txt"), Bun.file(resolve(root, "panel/fonts/OFL.txt")))

  const files = (await readdir(out, { recursive: true, withFileTypes: true })).filter(file => file.isFile())
    .map(file => resolve(file.parentPath, file.name).slice(out.length + 1)).sort()
  const release: Record<string, string> = {}
  for (const name of files) release[name] = "sha256-" + digest(await Bun.file(resolve(out, name)).bytes(), "base64")
  const worker = await Bun.file(resolve(import.meta.dir, "offline.js")).text()
  const version = digest(JSON.stringify(release) + worker, "hex").slice(0, 12)
  await Bun.write(resolve(out, "offline.js"), `const version = "${version}"\nconst assets = ${JSON.stringify(release)}\n${worker}`)

  const inline = (await bundle(work, { surface: url("application/wasm", wasm), single: true })).replaceAll("</script", "<\\/script")
  const alone = html.replace(/<!--install-->[^]*<!--\/install-->\n/, "")
  await Bun.write(resolve(out, "Unison.html"), fill(alone, url("font/woff2", font), `<script type="module">${inline}</script>`))

  const size = async (name: string) => {
    const bytes = await Bun.file(resolve(out, name)).bytes()
    return `${(bytes.length / 1024).toFixed(1).padStart(8)} KiB ${(gzipSync(bytes).length / 1024).toFixed(1).padStart(8)} KiB gzip  ${name}`
  }
  const sizes = await Promise.all([...files, "offline.js", "Unison.html"].map(size))
  await rm(dist, { recursive: true, force: true })
  await rename(out, dist)
  console.info(`Unison ${version} in unison/web/dist\n${sizes.join("\n")}`)
} finally {
  await rm(work, { recursive: true, force: true })
  await rm(out, { recursive: true, force: true })
}
