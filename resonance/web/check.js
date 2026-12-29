import assert from "node:assert/strict"
import { pathToFileURL } from "node:url"
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { serve } from "./serve.ts"

const linux = process.platform === "linux"
const shell = Bun.env.CHROMIUM_HEADLESS_SHELL ?? join(homedir(), linux
  ? ".cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell"
  : "Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell")
if (!await Bun.file(shell).exists()) throw Error("Set CHROMIUM_HEADLESS_SHELL to chrome-headless-shell")
const portable = Bun.argv.includes("--portable")
const out = join(import.meta.dir, "../build/proof", portable ? "portable" : "web")
await mkdir(out, { recursive: true })
const profile = await mkdtemp(join(tmpdir(), "resonance-web-"))
const downloads = join(profile, "files")
await mkdir(downloads)
const server = portable ? null : serve(0)
const gpu = linux ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=metal"]
if (linux && Bun.env.GITHUB_ACTIONS) gpu.push("--no-sandbox")
const browser = Bun.spawn([shell, "--remote-debugging-port=0", "--mute-audio", "--enable-gpu", ...gpu,
  "--ignore-gpu-blocklist", "--window-size=1300,860", "--user-data-dir=" + profile, "about:blank"], { stderr: "pipe" })
const timeout = setTimeout(() => browser.kill(), 60000)
const errors = []
let chooser
let completed

async function connect() {
  let line = ""
  for await (const bytes of browser.stderr) {
    line += new TextDecoder().decode(bytes)
    if (/ws:\/\/\S+/.test(line)) break
  }
  const endpoint = line.match(/ws:\/\/\S+/)?.[0]
  if (!endpoint) throw Error("Chromium did not start: " + line)
  const port = new URL(endpoint).port
  const pages = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json()
  const socket = new WebSocket(pages.find(p => p.type === "page").webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let serial = 0
  const requests = new Map()
  socket.onmessage = ({ data }) => {
    const { id, error, result, method, params } = JSON.parse(data)
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
    if (method === "Runtime.consoleAPICalled" && params.type === "error") errors.push(params.args.map(x => x.description ?? x.value).join(" "))
    if (method === "Page.fileChooserOpened") chooser = params.backendNodeId
    if (method === "Browser.downloadProgress" && params.state === "completed") completed = params.receivedBytes
    if (error) requests.get(id)?.reject(Error(error.message))
    else requests.get(id)?.resolve(result)
    requests.delete(id)
  }
  socket.onclose = () => { for (const { reject } of requests.values()) reject(Error("Chromium exited")) }
  return (method, params = {}) => new Promise((resolve, reject) => {
    requests.set(++serial, { resolve, reject })
    socket.send(JSON.stringify({ id: serial, method, params }))
  })
}

async function check(call) {
  await call("Page.enable")
  await call("Runtime.enable")
  await call("Page.setInterceptFileChooserDialog", { enabled: true })
  await call("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads, eventsEnabled: true })
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] })
  const run = async expression => {
    const { result, exceptionDetails } = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  async function until(test, label) {
    for (let attempt = 0; attempt < 150; attempt++) {
      assert.deepEqual(errors, [])
      const value = await test()
      if (value) return value
      await Bun.sleep(40)
    }
    throw Error("Timed out waiting for " + label)
  }
  async function frames() {
    await run("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))")
    assert.deepEqual(errors, [])
  }
  async function key(key, modifiers = 0) {
    for (const type of ["keyDown", "keyUp"]) await call("Input.dispatchKeyEvent", { type, key, modifiers })
  }
  async function drag(x, y, dx, dy) {
    for (const [type, t] of [["mousePressed", 0], ["mouseMoved", 0.5], ["mouseMoved", 1], ["mouseReleased", 1]]) {
      await call("Input.dispatchMouseEvent", { type, x: x + t * dx, y: y + t * dy, button: "left", clickCount: 1 })
    }
    await frames()
  }
  async function capture(name, driver) {
    await frames()
    const { data } = await call("Page.captureScreenshot", { format: "png" })
    await Bun.write(join(out, name + ".png"), Buffer.from(data, "base64"))
    console.info(name, await run("document.querySelector('main').ariaLabel"))
    if (!driver) return
    await inspect(join(out, name + ".png"))
    const { gold, grains } = await run(`(async () => {
      const bitmap = await createImageBitmap(document.querySelector("#inspect").files[0])
      const ctx = new OffscreenCanvas(innerWidth, innerHeight).getContext("2d")
      ctx.drawImage(bitmap, 0, 0, innerWidth, innerHeight)
      bitmap.close()
      const { data } = ctx.getImageData(0, 0, innerWidth, innerHeight)
      const [x, y] = ${JSON.stringify(driver)}
      let gold = 0, grains = 0
      for (let row = 120; row < innerHeight - 180; row++) {
        for (let col = 150; col < innerWidth - 450; col++) {
          const i = 4 * (row * innerWidth + col)
          if (Math.abs(col - x) <= 10 && Math.abs(row - y) <= 10 && data[i] > 200 && data[i+2] < 150) gold++
          if (data[i] > 140 && data[i+2] > 165) grains++
        }
      }
      return { gold, grains }
    })()`)
    assert.ok(gold > 30, name + ": driver A missing at " + driver)
    assert.ok(grains > 1000, name + ": no visible plate")
  }
  let lastDownload = 0
  async function download(name, suffix) {
    const spacing = 150 - (performance.now() - lastDownload)
    if (spacing > 0) await Bun.sleep(spacing)
    lastDownload = performance.now()
    const previous = new Set(await readdir(downloads))
    completed = 0
    await key(suffix === ".png" ? "e" : "s", 4)
    await until(() => completed > 0, name + " download completion")
    const file = await until(async () => (await readdir(downloads)).find(f => !previous.has(f) && f.endsWith(suffix)), name + suffix)
    const path = join(out, name + suffix)
    const bytes = await Bun.file(join(downloads, file)).bytes()
    assert.equal(bytes.byteLength, completed)
    await Bun.write(path, bytes)
    return path
  }
  async function save(name) {
    return Bun.file(await download(name, ".resonance.json")).json()
  }
  async function reopen(path) {
    chooser = undefined
    await key("o", 4)
    const backendNodeId = await until(() => chooser, "file picker")
    await call("DOM.setFileInputFiles", { backendNodeId, files: [path] })
    await frames()
  }
  async function inspect(...files) {
    const { root } = await call("DOM.getDocument")
    const { nodeId } = await call("DOM.querySelector", { nodeId: root.nodeId, selector: "#inspect" })
    await call("DOM.setFileInputFiles", { nodeId, files })
  }
  async function png(name) {
    const path = await download(name, ".png")
    await inspect(path)
    const image = await run(`(async () => {
      const bitmap = await createImageBitmap(document.querySelector("#inspect").files[0])
      const ctx = new OffscreenCanvas(512, 512).getContext("2d")
      ctx.drawImage(bitmap, 0, 0, 512, 512)
      const { data } = ctx.getImageData(0, 0, 512, 512)
      const colors = new Set(new Uint32Array(data.buffer))
      const result = [bitmap.width, bitmap.height, colors.size, data.every((c, i) => i % 4 !== 3 || c === 255)]
      bitmap.close()
      return result
    })()`)
    assert.equal(image[0], 3200)
    assert.equal(image[1], 3200)
    assert.ok(image[2] > 32, "empty export")
    assert.equal(image[3], true, "transparent pixels")
    return Bun.file(path).bytes()
  }
  async function compareExports(native, web) {
    await inspect(native, web)
    const summary = await run(`(async () => {
      const canvas = new OffscreenCanvas(3200, 3200)
      const ctx = canvas.getContext("2d", { willReadFrequently: true })
      async function decode(file) {
        const bitmap = await createImageBitmap(file)
        if (bitmap.width !== canvas.width || bitmap.height !== canvas.height) throw Error("Unexpected PNG size")
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(bitmap, 0, 0)
        bitmap.close()
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data
      }
      const [native, web] = document.querySelector("#inspect").files
      const a = await decode(native)
      const b = await decode(web)
      let sum = 0, max = 0
      for (let i = 0; i < a.length; i++) {
        const delta = Math.abs(a[i] - b[i])
        sum += delta
        max = Math.max(max, delta)
      }
      return { channelCount: a.length, mean: sum / a.length, max }
    })()`)
    console.info("Metal and WebGL absolute channel differences", summary)
    await Bun.write(join(out, "comparison.json"), JSON.stringify(summary))
    assert.ok(summary.mean < 1, "Mean channel difference reached a full 8-bit level")
  }

  const offline = pathToFileURL(join(import.meta.dir, "../build/Resonance.html")).href
  async function open(url) {
    await call("Page.navigate", { url })
    await until(() => run("document.querySelector('#notice')?.hidden && document.querySelector('main').ariaLabel !== 'Resonance'"), "first frame")
    assert.ok(await run("document.querySelector('#notice a').href === location.href"), "Reload must return to the instrument")
    await run(`document.body.insertAdjacentHTML("beforeend", '<input id="inspect" type="file" multiple hidden>')`)
  }
  await open(server?.url.href ?? offline)
  await capture("initial", [489, 392])
  if (Bun.argv.includes("--smoke")) {
    const start = await save("start")
    await key("ArrowRight")
    await drag(489, 392, 60, 111)
    await capture("moved", [549, 503])
    const moved = await save("moved")
    assert.ok(Math.abs(moved.plate.hz - start.plate.hz - 1) < 0.001)
    await call("Emulation.setDeviceMetricsOverride", { width: 960, height: 680, deviceScaleFactor: 1, mobile: false })
    await capture("small", [361, 379])
    await open(offline)
    await capture("offline", [319, 302])
    await reopen(join(out, "moved.resonance.json"))
    await capture("import", [361, 379])
    assert.deepEqual(await save("import"), moved)
    return
  }
  await key("?")
  const initial = await save("initial")
  await key("?")
  const first = await png("initial-plate")
  await key("Tab")
  await capture("focus")
  for (let i = 0; i < 40; i++) await key("ArrowRight")
  await capture("swept")
  const swept = await save("swept")
  assert.ok(Math.abs(swept.plate.hz - initial.plate.hz - 40) < 0.001)
  assert.equal(swept.ticks, initial.ticks, "reduced motion advanced")
  const second = await png("swept-plate")
  await reopen(join(out, "initial.resonance.json"))
  assert.deepEqual(await save("restored"), initial)
  assert.ok(Buffer.compare(first, await png("restored-plate")) === 0, "restored PNG differs")
  await capture("restored")
  assert.ok(Buffer.compare(first, second) !== 0, "the frequency sweep left the image unchanged")
  const broken = join(profile, "invalid.json")
  await Bun.write(broken, JSON.stringify({ ...initial, plate: { ...initial.plate, damping: -1 } }))
  await reopen(broken)
  await capture("invalid")
  assert.deepEqual(await save("after-invalid"), initial)
  await run(`(() => {
    const pending = Promise.withResolvers()
    const earlier = new TextEncoder().encode(JSON.stringify(${JSON.stringify(swept)}))
    const slow = { size: earlier.byteLength, arrayBuffer: () => pending.promise }
    dispatchEvent(Object.assign(new Event("drop"), { dataTransfer: { files: [slow] } }))
    window.finishSlowDrop = () => pending.resolve(earlier.buffer)
    const study = ${JSON.stringify(initial)}
    const p = study.plate
    Object.assign(p, { bx: p.ax, by: p.ay, phase: 180, gain: 1 })
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([JSON.stringify(study)], "cancellation.resonance.json"))
    dispatchEvent(new DragEvent("drop", { dataTransfer, cancelable: true }))
  })()`)
  await capture("cancellation")
  const cancelled = await save("cancellation")
  assert.equal(cancelled.plate.gain, 1)
  assert.equal(cancelled.plate.phase, 180)
  await run("finishSlowDrop()")
  assert.deepEqual(await save("latest"), cancelled, "A delayed file replaced the newer experiment")
  await reopen(join(out, "initial.resonance.json"))
  await key("?")
  await capture("help")
  await reopen(join(out, "initial.resonance.json"))
  await key("?")
  await key("Escape")
  await key("v")
  await capture("spatial")
  assert.equal((await save("spatial")).spatial, true)
  await png("spatial-plate")
  await key("g")
  await capture("field")
  assert.equal((await save("field")).grains, false)
  await drag(914, 702, -90, 0)
  const scrub = await save("scrub")
  assert.equal(scrub.offset, 150)
  assert.equal(scrub.ticks, initial.ticks)
  await drag(489, 393, 180, 0)
  const orbit = await save("orbit")
  assert.notEqual(orbit.angle, initial.angle)
  await capture("orbit")
  await reopen(join(out, "orbit.resonance.json"))
  assert.deepEqual(await save("restored-orbit"), orbit)
  await key("r")
  assert.equal((await save("reset")).ticks, 0)
  await key(".")
  const stepped = await save("stepped")
  assert.ok(stepped.ticks > 0)
  await key(" ")
  await frames()
  await frames()
  await key(" ")
  const paused = await save("paused")
  assert.ok(paused.ticks > stepped.ticks, "clock failed to advance")
  await key("n")
  assert.notEqual((await save("new-seed")).seed, initial.seed)
  await reopen(join(out, "initial.resonance.json"))
  await drag(489, 393, 70, 35)
  const moved = await save("drag")
  assert.notEqual(moved.plate.ax, initial.plate.ax)
  assert.notEqual(moved.plate.ay, initial.plate.ay)
  await capture("drag", [559, 428])
  await drag(96, 745, 100, 0)
  const tuned = await save("dial")
  assert.ok(Math.abs(tuned.plate.hz - moved.plate.hz - 10) < 0.001)
  await capture("dial")
  await drag(330, 745, 0, 0)
  await frames()
  await capture("sweeping")
  await drag(330, 745, 0, 0)
  const stopped = await save("stopped")
  assert.ok(stopped.plate.hz > tuned.plate.hz && stopped.ticks > tuned.ticks)
  await frames()
  assert.deepEqual(await save("still"), stopped)
  await drag(860, 800, 100, 0)
  await key("ArrowLeft", 1)
  await drag(880, 745, 0, 0)
  await drag(330, 745, 0, 0)
  await until(() => run("document.querySelector('main').ariaLabel.includes('Paused. 1800')"), "automatic sweep stop")
  const terminal = await save("terminal")
  assert.equal(terminal.plate.hz, 1800)
  assert.equal(terminal.ticks, stopped.ticks + 1)
  await reopen(join(out, "initial.resonance.json"))
  await key("3")
  const split = await save("split")
  assert.equal(split.plate.phase, 180)
  assert.equal(split.plate.gain, 1)
  await capture("split")
  await drag(1139, 311, -69, 0)
  const quarter = await save("quarter")
  assert.ok(Math.abs(quarter.plate.phase - 90) <= 1)
  await capture("quarter")
  await drag(1001, 371, 137, 0)
  await drag(1065, 430, 120, 0)
  const rectangle = await save("rectangle")
  assert.ok(rectangle.plate.aspect > 1.2 && rectangle.plate.damping > initial.plate.damping)
  await capture("rectangle")
  await reopen(join(out, "initial.resonance.json"))
  for (const scale of [1, 2]) {
    await call("Emulation.setDeviceMetricsOverride", { width: 960, height: 680, deviceScaleFactor: scale, mobile: false })
    await until(() => run(`document.querySelector('#plate').width === ${960 * scale} && document.querySelector('#panel').height === ${680 * scale}`), "compact layout")
    await capture(scale === 1 ? "compact" : "retina")
  }
  await call("Emulation.clearDeviceMetricsOverride")
  if (Bun.argv[2] && !portable) {
    const path = resolve(Bun.argv[2])
    const native = await Bun.file(path).json()
    assert.deepEqual(native, swept, "The two hosts saved different experiments after the same sweep")
    await reopen(path)
    assert.deepEqual(await save("from-mac"), native)
    await capture("from-mac")
    const imported = await png("from-mac-plate")
    assert.equal(Buffer.compare(imported, second), 0, "native save changed the image")
    await compareExports(resolve(Bun.argv[3]), join(out, "swept-plate.png"))
  }
  assert.deepEqual(errors, [])
}

try {
  await check(await connect())
} finally {
  clearTimeout(timeout)
  browser.kill()
  await browser.exited
  server?.stop(true)
  await rm(profile, { recursive: true, force: true })
}
