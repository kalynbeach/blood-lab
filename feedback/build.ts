import { $ } from "bun"
import { mkdir, readdir } from "node:fs/promises"
import { resolve } from "node:path"

process.chdir(import.meta.dir)
const target = Bun.argv[2] ?? "all"
if (!["all", "web", "mac"].includes(target)) throw Error("Use bun build.ts [web|mac]")
if (target !== "mac") {
  await mkdir("build/web", { recursive: true })
  const linker = Bun.env.BLOOD_WASM_LD ?? "/opt/homebrew/opt/lld@22/bin/wasm-ld"
  await $`BLOOD_WASM_LD=${linker} blood build feedback_host --target wasm32 --emit cdylib -o build/web/feedback.wasm`
  for (const name of await readdir("web")) await Bun.write("build/web/" + name, Bun.file("web/" + name))
  const bundle = await Bun.build({ entrypoints: ["web/main.js"], target: "browser", format: "iife", minify: true })
  if (!bundle.success) throw new AggregateError(bundle.logs, "Feedback bundle failed")
  const binary = Buffer.from(await Bun.file("build/web/feedback.wasm").bytes()).toString("base64")
  const icon = Buffer.from(await Bun.file("web/icon.svg").bytes()).toString("base64")
  const script = await bundle.outputs[0].text()
  const css = await Bun.file("web/style.css").text()
  const page = (await Bun.file("web/index.html").text())
    .replace('href="icon.svg"', `href="data:image/svg+xml;base64,${icon}"`)
    .replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`)
    .replace('<script type="module" src="main.js"></script>', () =>
      `<meta name="engine" content="data:application/wasm;base64,${binary}"><script>${script}</script>`)
  await Bun.write("build/Feedback.html", page)
}
if (target !== "web") {
  const contents = resolve("build/Feedback.app/Contents")
  await mkdir(contents + "/MacOS", { recursive: true })
  await $`blood build feedback_host --emit staticlib --emit-header build/feedback.h -o build/libfeedback.a`
  const sources = (await readdir("mac")).filter(file => file.endsWith(".swift")).map(file => "mac/" + file)
  await $`xcrun swiftc -O -target arm64-apple-macosx15.0 -import-objc-header build/feedback.h ${sources} build/libfeedback.a -o ${contents}/MacOS/Feedback`
  await Bun.write(contents + "/Info.plist", Bun.file("mac/Info.plist"))
  const icons = resolve("build/Feedback.iconset")
  await mkdir(icons, { recursive: true })
  await mkdir(contents + "/Resources", { recursive: true })
  await $`sips -s format png web/icon.svg --out build/icon.png`.quiet()
  for (const side of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const filename = `icon_${side}x${side}${scale === 2 ? "@2x" : ""}.png`
      await $`sips -Z ${side * scale} build/icon.png --out ${icons}/${filename}`.quiet()
    }
  }
  await $`iconutil -c icns ${icons} -o ${contents}/Resources/Feedback.icns`
  await $`codesign --force --sign - ${resolve("build/Feedback.app")}`
}
