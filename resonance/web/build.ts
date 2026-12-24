import { join } from "node:path"

const dist = join(import.meta.dir, "../build/web")
const icon = Bun.file(join(import.meta.dir, "../brand/icon-192.png"))
const entry = join(import.meta.dir, "main.js")
const html = await Bun.file(join(import.meta.dir, "index.html")).text()
const wasm = await Bun.file(join(dist, "resonance.wasm")).bytes()
const bundle = await Bun.build({ entrypoints: [entry], target: "browser", minify: true })
if (!bundle.success) throw new AggregateError(bundle.logs, "Cannot bundle the instrument")
const js = await bundle.outputs[0].text()
await Bun.write(join(dist, "index.html"), html)
await Bun.write(join(dist, "main.js"), js)
await Bun.write(join(dist, "icon-192.png"), icon)

const portable = html
  .replace("./icon-192.png", "data:image/png;base64," + Buffer.from(await icon.bytes()).toString("base64"))
  .replace('src="./main.js">', () => `data-wasm="data:application/wasm;base64,${Buffer.from(wasm).toString("base64")}">${js}`)
await Bun.write(join(dist, "../Resonance.html"), portable)
