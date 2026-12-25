import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"
import { serve } from "./serve.ts"

const shell = Bun.env.CHROMIUM_HEADLESS_SHELL ?? join(homedir(), "Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell")
if (!await Bun.file(shell).exists()) throw Error("Set CHROMIUM_HEADLESS_SHELL to chrome-headless-shell")

const NAMES = {
  listen: /^listen$/i, rest: /^stop listening/i, tone: /^play/i, hush: /^stop the tone/i, fifth: /^String 5/,
  tunings: /^Tuning,/, whole: /^Whole step/, any: /^Any note$/, settings: /^settings/i, light: /^light/i,
  flats: /^Flats$/, input: /^Input 4$/, lastInput: /^Input 8$/,
}
const CENTS = 1
const scratch = await mkdtemp(join(tmpdir(), "unison-check-"))
const open = new Set<() => Promise<void>>()

function wav(hz: number, { seconds = 20, rate = 48000, only }: { seconds?: number, rate?: number, only?: number } = {}) {
  const channels = only === undefined ? 1 : 2, frames = Math.round(Math.round(seconds * hz) / hz * rate)
  const data = Buffer.alloc(44 + frames * channels * 2)
  data.write("RIFF", 0); data.writeUInt32LE(data.length - 8, 4); data.write("WAVEfmt ", 8); data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20); data.writeUInt16LE(channels, 22); data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate * channels * 2, 28)
  data.writeUInt16LE(channels * 2, 32); data.writeUInt16LE(16, 34); data.write("data", 36); data.writeUInt32LE(frames * channels * 2, 40)
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) {
    data.writeInt16LE(only === undefined || only === c ? Math.round(9000 * Math.sin(2 * Math.PI * hz * i / rate)) : 0, 44 + (i * channels + c) * 2)
  }
  return data
}

function instrument() {
  const w = window as any
  w.frames = []
  w.streams = []
  w.asked = []
  w.locks = []
  w.contexts = []
  w.tones = []
  if (location.search.includes("blocked")) Object.defineProperty(w, "localStorage", { get() { throw new DOMException("", "SecurityError") } })
  const frame = requestAnimationFrame
  w.requestAnimationFrame = (run: FrameRequestCallback) => frame(time => {
    const from = performance.now()
    run(time)
    w.frames.push(performance.now() - from)
  })
  const instantiate = WebAssembly.instantiate as any
  ;(WebAssembly as any).instantiate = async (...args: unknown[]) => {
    const result = await instantiate(...args)
    const e = result.instance.exports
    const exports = {
      ...e,
      open_surface: (...a: unknown[]) => w.handle = e.open_surface(...a),
      unison_hear(handle: bigint, seconds: number, channels: number, at: number, length: number) {
        if (w.stall) return
        w.channels = channels
        w.peak = new Float32Array(e.memory.buffer, at, length).reduce((most, x) => Math.max(most, Math.abs(x)), 0)
        w.heard = (w.heard ?? 0) + length / channels
        return e.unison_hear(handle, seconds, channels, at, length)
      },
      unison_event(handle: bigint, seconds: number, at: number, length: number) {
        const event = JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, at, length)))
        if (event.type === "Mic") w.mic = event.status
        w.events = [...w.events ?? [], event]
        return e.unison_event(handle, seconds, at, length)
      },
      unison_tune(handle: bigint, rate: number) {
        w.tuned = [...w.tuned ?? [], rate]
        return e.unison_tune(handle, rate)
      },
      step_surface(...a: unknown[]) {
        if (w.fault) throw new WebAssembly.RuntimeError("unreachable")
        return e.step_surface(...a)
      },
    }
    w.hz = () => e.unison_hz(w.handle)
    return { ...result, instance: { exports } }
  }
  const media = navigator.mediaDevices
  if (media) {
    const get = media.getUserMedia.bind(media)
    media.getUserMedia = async constraints => {
      w.asked.push(constraints)
      if (w.wait) await new Promise(done => setTimeout(done, w.wait))
      if (w.refuse) throw new DOMException("", w.refuse)
      const stream = await get(constraints)
      w.streams.push(stream)
      return stream
    }
  }
  const enumerate = media?.enumerateDevices.bind(media)
  if (media) media.enumerateDevices = async () => w.unplugged ? [] : enumerate!()
  const copy = AudioBuffer.prototype.copyToChannel
  AudioBuffer.prototype.copyToChannel = function (samples, channel, start) {
    let rises = 0
    for (let i = 1; i < samples.length; i++) if (samples[i - 1] < 0 && samples[i] >= 0) rises++
    w.tones.push(Math.round(rises / this.duration))
    return copy.call(this, samples, channel, start)
  }
  const Context = AudioContext
  w.AudioContext = class extends Context { constructor(options?: AudioContextOptions) { super(options); w.contexts.push(this) } }
  const lock = navigator.wakeLock
  if (lock) lock.request = async () => {
    const held = Object.assign(new EventTarget(), { onrelease: null as any, open: true, async release() { held.open = false; held.onrelease?.() } })
    w.locks.push(held)
    return held as any
  }
  w.button = (source: string) => [...document.querySelectorAll<HTMLElement>("#surface button")].find(b => new RegExp(source, "i").test(b.ariaLabel ?? ""))
  w.hide = (on: boolean) => {
    if (on) Object.defineProperty(document, "hidden", { configurable: true, value: true })
    else delete (document as any).hidden
    document.dispatchEvent(new Event("visibilitychange"))
  }
}

type AXNode = { nodeId: string, parentId?: string, role: { value: string }, name?: { value: string }, description?: { value: string }, properties?: { name: string, value: { value: unknown } }[] }

type Launch = { sound?: Buffer, flags?: string[], permission?: "granted" | "denied" | "prompt" }

async function browse({ sound, flags = [], permission }: Launch = {}) {
  const profile = await mkdtemp(join(scratch, "profile-"))
  const file = join(profile, "microphone.wav")
  if (sound) await Bun.write(file, sound)
  const child = Bun.spawn([shell, "--remote-debugging-port=0", "--mute-audio", "--window-size=960,640", "--user-data-dir=" + profile,
    "--use-fake-device-for-media-stream", "--disable-features=AudioServiceSandbox", "--use-fake-ui-for-media-stream" + (permission === "denied" ? "=deny" : ""), ...sound ? ["--use-file-for-fake-audio-capture=" + file] : [], ...flags, "about:blank"], { stderr: "pipe", stdout: "ignore" })
  const close = async () => {
    open.delete(close)
    child.kill("SIGKILL")
    await child.exited
  }
  open.add(close)
  const { host } = await new Promise<URL>(async (done, fail) => {
    let log = ""
    for await (const bytes of child.stderr) {
      log += new TextDecoder().decode(bytes)
      const found = log.match(/ws:\/\/\S+/)
      if (found) done(new URL(found[0]))
    }
    fail(Error("Chromium exited\n" + log))
  })
  const pages = await (await fetch(`http://${host}/json/list`)).json() as { type: string, webSocketDebuggerUrl: string }[]
  const socket = new WebSocket(pages.find(page => page.type === "page")!.webSocketDebuggerUrl)
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail })
  const waiting = new Map<number, { done: (value: any) => void, fail: (error: Error) => void }>(), errors: string[] = []
  let serial = 0
  socket.onclose = () => { for (const { fail } of waiting.values()) fail(Error("Chromium closed")) }
  socket.onmessage = ({ data }) => {
    const { id, error, result, method, params } = JSON.parse(data)
    if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
    if (method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(params.type)) errors.push(params.args.map((x: any) => x.description ?? x.value).join(" "))
    if (method === "Log.entryAdded" && params.entry.level === "error") errors.push(params.entry.text + " " + params.entry.url)
    if (error) waiting.get(id)?.fail(Error(error.message))
    else waiting.get(id)?.done(result)
    waiting.delete(id)
  }
  const call = (method: string, params = {}) => new Promise<any>((done, fail) => {
    waiting.set(++serial, { done, fail })
    socket.send(JSON.stringify({ id: serial, method, params }))
  })
  for (const domain of ["Page", "Runtime", "Log"]) await call(domain + ".enable")
  if (permission) await call("Browser.setPermission", { permission: { name: "microphone" }, setting: permission })
  await call("Page.addScriptToEvaluateOnNewDocument", { source: `(${instrument})()` })
  const run = async (expression: string) => {
    const { result, exceptionDetails } = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  async function until(condition: string, ms = 8000) {
    for (const end = Date.now() + ms; Date.now() < end; await Bun.sleep(30)) if (await run(`Boolean(${condition})`).catch(() => false)) return
    throw Error(`Timed out: ${condition}\n${errors.join("\n")}\n${await run("JSON.stringify([document.body?.innerText, [...document.querySelectorAll('button')].map(b => b.ariaLabel), window.asked?.length, window.hz?.(), window.events, window.heard, window.peak, window.tuned, window.contexts?.map(c => c.state), window.frames?.length])").catch(String)}`)
  }
  async function middle(name: keyof typeof NAMES) {
    const find = `button(${JSON.stringify(NAMES[name].source)})`
    await until(find)
    return await run(`(() => { const r = ${find}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`) as [number, number]
  }
  async function click(name: keyof typeof NAMES) {
    const [x, y] = await middle(name)
    for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 })
  }
  async function tap(name: keyof typeof NAMES) {
    const [x, y] = await middle(name)
    await call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] })
    await call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
  }
  async function key(name: string, code: number, text?: string) {
    await call("Input.dispatchKeyEvent", { type: "keyDown", key: name, code: name, windowsVirtualKeyCode: code, text })
    await call("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code })
  }
  async function pace(seconds: number) {
    await run("void (frames.length = 0)")
    await Bun.sleep(seconds * 1000)
    return summary(await run("frames"))
  }
  async function shoot(name: string) {
    if (!Bun.env.UNISON_SHOTS) return
    const { data } = await call("Page.captureScreenshot", { format: "png" })
    await Bun.write(join(Bun.env.UNISON_SHOTS, name + ".png"), Buffer.from(data, "base64"))
  }
  async function drawn() {
    const { data } = await call("Page.captureScreenshot", { format: "png" })
    return await run(`(async () => {
      const image = await createImageBitmap(await (await fetch("data:image/png;base64,${data}")).blob())
      const { width, height } = image, flat = new OffscreenCanvas(width, height).getContext("2d")
      flat.drawImage(image, 0, 0)
      const { data: p } = flat.getImageData(0, 0, width, height)
      let colored = 0
      for (let i = 0; i < p.length; i += 4) if (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]) > 60) colored++
      return colored / (width * height)
    })()`) as number
  }
  async function visit(url: string) {
    await call("Page.navigate", { url })
    await until("window.handle && document.documentElement.dataset.theme && document.querySelector('#surface button')")
  }
  async function hear(hz: number, seconds = 1) {
    await until("hz() > 0")
    await Bun.sleep(200)
    const all: number[] = []
    for (let i = 0; i < seconds * 25; i++, await Bun.sleep(40)) all.push(await run("hz()"))
    const middle = all.toSorted((a, b) => a - b)[all.length >> 1], cents = 1200 * Math.log2(middle / hz)
    assert(Math.abs(cents) < CENTS, `heard ${middle} Hz for ${hz} Hz, ${cents.toFixed(2)} cents: ${all.map(x => (1200 * Math.log2(x / hz)).toFixed(1)).join(" ")}`)
    return `${hz} Hz heard as ${middle.toFixed(2)}`
  }
  return { call, run, until, middle, click, tap, key, pace, shoot, drawn, visit, hear, errors, close }
}

const site = serve(0)
const live = "streams.at(-1)?.getTracks()[0].readyState === 'live'"
const ended = "streams.every(s => s.getTracks().every(t => t.readyState === 'ended'))"
const summary = (all: number[]) => { const s = all.toSorted((a, b) => a - b); return `median ${s[s.length >> 1].toFixed(2)} ms, 95th ${s[Math.floor(s.length * 0.95)].toFixed(2)} ms, ${s.length} frames` }

const only = Bun.argv[2]
const cases: Record<string, () => Promise<string>> = {
  async "accessibility tree, focus and choices"() {
    const b = await browse({ sound: wav(110), permission: "granted" })
    await b.call("Accessibility.enable")
    const tree = async () => {
      const { nodes }: { nodes: AXNode[] } = await b.call("Accessibility.getFullAXTree")
      const find = (role: string, name: RegExp) => nodes.filter(n => n.role.value === role && name.test(n.name?.value ?? ""))
      const property = (node: AXNode, key: string) => node.properties?.find(p => p.name === key)?.value.value
      function pressed(name: RegExp, on: boolean) {
        const [button] = find("button", name)
        assert(button, String(name))
        assert.equal(property(button, "pressed"), String(on), String(name))
      }
      function says(name: RegExp) {
        const regions = nodes.filter(n => property(n, "live") === "polite")
        assert.equal(regions.length, 1)
        assert(find("StaticText", name).some(n => n.parentId === regions[0].nodeId), String(name))
      }
      return { find, pressed, says }
    }
    await b.visit(site.url.href)
    const idle = await tree()
    idle.says(/microphone off/i)
    assert.equal(idle.find("button", /^Listen$/).length, 1)
    idle.pressed(/^String 5/, false)
    await b.key("Tab", 9)
    assert(await b.run("document.activeElement === button('^Listen$')"))
    await b.key("Enter", 13, "\r")
    await b.until("mic === 'Live'")
    assert(await b.run("document.activeElement === button('^Stop listening')"), "Listen lost focus")
    await b.until("document.querySelector('[aria-live=polite]').textContent.includes('in tune')")
    ;(await tree()).says(/A 2, in tune/i)
    await b.shoot("listening")
    await b.click("fifth")
    const held = await tree()
    held.pressed(/^String 5/, true)
    assert.match(held.find("button", /^String 5/)[0].description?.value ?? "", /held/i)
    await b.click("tunings")
    const tunes = await tree()
    assert.equal(tunes.find("dialog", /^Tunings$/).length, 1)
    tunes.pressed(/^Standard,/, true)
    tunes.pressed(/^Drop D,/, false)
    await b.key("Escape", 27)
    await b.click("settings")
    const settings = await tree()
    assert.equal(settings.find("dialog", /^Settings$/).length, 1)
    settings.pressed(/^System default$/, true)
    settings.pressed(/^System$/, true)
    settings.pressed(/^Light$/, false)
    settings.pressed(/^Sharps$/, true)
    settings.pressed(/^Flats$/, false)
    await b.click("light")
    ;(await tree()).pressed(/^Light$/, true)
    await b.key("Escape", 27)
    for (let i = 0; i < 4; i++) await b.key("]", 221, "]")
    await b.until("document.querySelector('[aria-live=polite]').textContent.includes('cents')")
    ;(await tree()).says(/A 2, \d+ cents flat/i)
    assert.deepEqual(b.errors, [])
    await b.close()
    return "one polite reading, microphone focus, pressed states and named dialogs"
  },
  async "touch scroll and tap on small phones"() {
    const b = await browse({ permission: "granted" })
    await b.call("Emulation.setTouchEmulationEnabled", { enabled: true })
    await b.call("Page.addScriptToEvaluateOnNewDocument", { source: `navigator.mediaDevices.enumerateDevices = async () => Array.from({length: 9}, (_, i) => ({ kind: 'audioinput', label: 'Input ' + i, deviceId: String(i) }))` })
    async function swipe(from: "whole" | "flats" | "input", direction = 1) {
      const [x, y] = await b.middle(from)
      const start = Date.now() / 1000 - 0.06
      await b.call("Input.dispatchTouchEvent", { type: "touchStart", timestamp: start, touchPoints: [{ x, y }] })
      for (let step = 1; step <= 5; step++) {
        await b.call("Input.dispatchTouchEvent", { type: "touchMove", timestamp: start + step * 0.01, touchPoints: [{ x, y: y - direction * step * 22 }] })
      }
      await b.call("Input.dispatchTouchEvent", { type: "touchEnd", timestamp: start + 0.055, touchPoints: [] })
    }
    for (const [width, height] of [[844, 390], [667, 375], [360, 560]]) {
      await b.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true })
      await b.visit(site.url.href + "?size=" + width)
      await b.tap("tunings")
      await b.shoot("tunings-" + width)
      const before = await b.run("localStorage.unison")
      await swipe("whole")
      await b.until("button('^Any note$')?.getBoundingClientRect().height >= 43", 2500)
      assert.equal(await b.run("localStorage.unison"), before, "drag picked a tuning")
      await b.shoot("end-" + width)
      await b.tap("any")
      await b.key("Escape", 27)
      assert(await b.run("!!button('^Tuning, Any note')"))
      await b.tap("settings")
      await swipe("flats")
      await b.until("button('^Input 8$')?.getBoundingClientRect().height >= 43", 2500)
      await b.shoot("inputs-" + width)
      await b.tap("lastInput")
      await b.until("button('^Input 8$')?.ariaPressed === 'true'")
      await swipe("input", -1)
      await b.until("button('^Sharps$')?.ariaPressed === 'true'", 2500)
      await b.key("Escape", 27)
      await b.key("n", 78, "n")
    }
    assert.deepEqual(b.errors, [])
    await b.close()
    return "last tuning and input reached by momentum and tapped at all three sizes"
  },
  async "wrapping and device ellipsis"() {
    const b = await browse({ permission: "granted" })
    const device = "Scarlett audio interface " + "with multiple inputs ".repeat(4) + "USB"
    await b.call("Page.addScriptToEvaluateOnNewDocument", { source: `
      navigator.mediaDevices.enumerateDevices = async () => [{kind:'audioinput',deviceId:'test',label:${JSON.stringify(device)}}]
      const canvas = CanvasRenderingContext2D.prototype, paint = canvas.fillText
      window.lines = new Map()
      canvas.fillText = function(text, x, y, max) {
        if (this.font.includes('px system-ui') && !this.fillStyle.endsWith(', 0)')) lines.set(y, { text, width: this.measureText(text).width, max })
        return paint.apply(this, arguments)
      }` })
    await b.visit(site.url.href + "#demo=denied")
    await b.shoot("blocked")
    const lines: { text: string, width: number, max?: number }[] = await b.run("[...lines.values()]")
    const start = lines.findIndex(l => l.text.startsWith("Allow"))
    assert(start >= 0)
    const copy = lines.slice(start, lines.findIndex(l => l.text.endsWith("work.")) + 1)
    assert.equal(copy.map(l => l.text).join(" "), "Allow it for this page in your browser, then listen again. Reference tones still work.")
    assert(copy.length >= 3 && copy.every(l => l.width <= Math.min(l.max ?? Infinity, 264)), JSON.stringify(copy))
    await b.click("settings")
    await b.until("button('^Scarlett')")
    assert.equal(await b.run("button('^Scarlett').ariaLabel"), device)
    assert(await b.run("[...lines.values()].some(l => l.text.startsWith('Scarlett') && l.text.endsWith('…') && l.width <= 256)"))
    await b.shoot("ellipsis")
    assert.deepEqual(b.errors, [])
    await b.close()
    return "blocked instructions fit at natural width, full input name retained for speech"
  },
  async "Space after a mouse click and after Tab"() {
    const b = await browse({ permission: "granted" })
    await b.visit(site.url.href)
    await b.click("fifth")
    await b.key(" ", 32, " ")
    assert(await b.run("asked.length === 1 && !!button('^Automatic$')"), "Space released the string")
    await b.until("mic === 'Live'")
    await b.shoot("mouse")
    await b.key(" ", 32, " ")
    await b.until(ended)
    assert(await b.run("!!button('^Automatic$')"))
    for (let i = 0; i < 12 && !await b.run("document.activeElement === button('^String 5')"); i++) await b.key("Tab", 9)
    assert(await b.run("document.activeElement === button('^String 5')"))
    await b.shoot("keyboard")
    await b.key(" ", 32, " ")
    assert(await b.run("asked.length === 1 && !button('^Automatic$')"), "keyboard Space skipped the focused string")
    assert.deepEqual(b.errors, [])
    await b.close()
    return "mouse preserves the hold through start and stop, keyboard releases it"
  },
  async "low E, a hidden page, Rest, saved settings, offline"() {
    const own = serve(0)
    const b = await browse({ sound: wav(82.41), permission: "granted" })
    await b.visit(own.url.href)
    assert.equal(await b.run("asked.length"), 0, "listening began by itself")
    await b.click("listen")
    const said = [await b.hear(82.41)]
    assert.deepEqual(await b.run("(({echoCancellation:a,noiseSuppression:b,autoGainControl:c}) => [a,b,c])(streams[0].getAudioTracks()[0].getSettings())"), [false, false, false])
    assert.deepEqual(await b.run("[tuned.length, tuned[0] === contexts[0].sampleRate, locks.length, locks[0].open]"), [1, true, 1, true])
    await b.run("hide(true)")
    await Bun.sleep(300)
    const before = await b.run("heard")
    await Bun.sleep(300)
    assert.equal(await b.run("heard"), before, "a hidden page kept listening")
    await b.run("hide(false)")
    await b.hear(82.41, 0.4)
    assert.equal(await b.run("tuned.length"), 2)
    await b.click("rest")
    await b.until(`${ended} && !locks[0].open && contexts[0].state === 'suspended'`)
    await Bun.sleep(2000)
    const drawn = await b.run("frames.length")
    await Bun.sleep(300)
    assert.equal(await b.run("frames.length"), drawn, "the page kept drawing at rest")
    await b.click("settings")
    await b.click("light")
    await b.key("Escape", 27)
    await b.until("document.documentElement.dataset.theme === 'light'")
    await b.until("navigator.serviceWorker.controller")
    await b.visit(own.url.href + "?again")
    assert.equal(await b.run("document.documentElement.dataset.theme"), "light", "settings after a reload")
    own.stop(true)
    await b.visit(own.url.href + "?offline")
    await b.click("listen")
    said.push("offline " + await b.hear(82.41, 0.4))
    assert.deepEqual(b.errors, [])
    await b.close()
    return said.join(", ")
  },
  ...Object.fromEntries([110, 196, 329.63].map(hz => [`${hz} Hz`, async () => {
    const b = await browse({ sound: wav(hz), permission: "granted" })
    await b.visit(site.url.href)
    await b.click("listen")
    const said = await b.hear(hz)
    assert.deepEqual(b.errors, [])
    await b.close()
    return said
  }])),
  async "44.1 kHz stereo, second channel only"() {
    const b = await browse({ sound: wav(146.83, { rate: 44100, only: 1 }), permission: "granted" })
    await b.visit(site.url.href)
    await b.click("listen")
    const said = await b.hear(146.83)
    assert.equal(await b.run("channels"), await b.run("streams[0].getAudioTracks()[0].getSettings().channelCount"), "channels dropped")
    const channels = await b.run("channels")
    assert.deepEqual(b.errors, [])
    await b.close()
    return `${said}, ${channels} channels`
  },
  async "denied by the browser"() {
    const b = await browse({ sound: wav(440), permission: "denied" })
    await b.visit(site.url.href)
    await b.click("listen")
    await b.until("mic === 'Denied'")
    await b.call("Browser.setPermission", { permission: { name: "microphone" }, setting: "granted" })
    await b.until("mic === 'Off' && contexts[0].state === 'suspended'")
    assert.deepEqual(b.errors, [])
    await b.close()
    return "Denied, then Off once the person allows it"
  },
  async "states a person can meet"() {
    const b = await browse({ sound: wav(440), permission: "granted" })
    await b.visit(site.url.href)
    await b.run("refuse = 'NotFoundError'")
    await b.click("listen")
    await b.until("mic === 'Missing'")
    await b.run("refuse = 'NotReadableError'")
    await b.click("listen")
    await b.until("mic === 'Failed' && /busy/.test(events.at(-1).why)")
    await b.call("Browser.setPermission", { permission: { name: "microphone" }, setting: "prompt" })
    await b.run("refuse = 'NotAllowedError'; wait = 600")
    await b.click("listen")
    await b.until("mic === 'Off'")
    await b.run("wait = 0")
    await b.click("listen")
    await b.until("mic === 'Denied'")
    await b.run("refuse = ''")
    await b.click("listen")
    await b.hear(440, 0.3)
    await b.run("streams.at(-1).getTracks()[0].stop(); unplugged = true; void streams.at(-1).getTracks()[0].dispatchEvent(new Event('ended'))")
    await b.until("mic === 'Missing' && events.some(e => e.type === 'Devices' && !e.all.length)")
    await b.run("wait = 400")
    await b.click("listen")
    await b.click("rest")
    await Bun.sleep(700)
    assert(await b.run(ended), "Rest while asking left the microphone open")
    await b.run("wait = 0")
    await b.click("listen")
    await b.until(live)
    await b.run("fault = true")
    await b.until(`!document.querySelector('#error').hidden && ${ended}`)
    assert(b.errors.length > 0 && b.errors.every(e => /unreachable/.test(e)), b.errors.join("\n"))
    await b.close()
    return "missing, busy, dismissed, refused again, unplugged, rested while asking, microphone closed after a crash"
  },
  async "a lost input, a stalled input and a page left while asking"() {
    const b = await browse({ sound: wav(110), permission: "granted" })
    await b.call("Emulation.setDeviceMetricsOverride", { width: 667, height: 375, deviceScaleFactor: 1, mobile: false })
    await b.visit(site.url.href)
    await b.click("settings")
    await b.until("!document.querySelector('#scroll').hidden")
    await b.click("light")
    await b.until("document.documentElement.dataset.theme === 'light' && localStorage.unison")
    await b.key("Escape", 27)
    await b.call("Emulation.setDeviceMetricsOverride", { width: 960, height: 640, deviceScaleFactor: 1, mobile: false })
    await b.click("listen")
    await b.hear(110, 0.3)
    await b.run("stall = true")
    await b.until("hz() === 0", 1000)
    await b.run("stall = false")
    await b.hear(110, 0.3)
    const settings = "40 45 50 55 59 64\n4400\nsharps\nsystem\ngone"
    await b.run(`void localStorage.setItem("unison", ${JSON.stringify(`Unison/1\n${Bun.hash.crc32(settings).toString(16).padStart(8, "0")}\n${settings}`)})`)
    await b.visit(site.url.href + "?gone")
    await b.click("listen")
    await b.hear(110, 0.3)
    assert.deepEqual(await b.run("asked.map(a => a.audio.deviceId?.exact ?? '')"), ["gone", ""])
    assert.deepEqual(await b.run("events.filter(e => e.type === 'Mic').map(e => e.status)"), ["Missing", "Live"])
    await b.click("rest")
    await b.until(ended)
    await b.run("wait = 500")
    await b.click("listen")
    await b.until("asked.length === 3")
    await b.run("void dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))")
    await Bun.sleep(800)
    assert(await b.run(ended), "a page left while asking opened the microphone")
    assert.equal(await b.run("mic"), "Off")
    assert.deepEqual(b.errors, [])
    await b.close()
    return "the reading fades without sound, the default input takes over, nothing opens after leaving"
  },
  async "an insecure page and blocked storage"() {
    const b = await browse({ flags: ["--host-resolver-rules=MAP unison.test 127.0.0.1"] })
    await b.visit(`http://unison.test:${site.port}/?blocked`)
    await b.click("settings")
    await b.click("light")
    await b.key("Escape", 27)
    await b.until("document.documentElement.dataset.theme === 'light'")
    await b.click("listen")
    await b.until("mic === 'Failed' && /HTTPS/.test(events.at(-1).why)")
    assert.deepEqual(b.errors, [])
    await b.close()
    return "says HTTPS is needed, settings still change"
  },
  async "the reference tone"() {
    const b = await browse({ permission: "granted" })
    await b.visit(site.url.href)
    await b.click("tone")
    await b.until("events.some(e => e.type === 'ToneEnded' && e.id === 1) && contexts[0].state === 'suspended'")
    assert(await b.run("tones.length === 1 && Math.abs(tones[0] - 82.41) < 1"), "the tone is not a low E")
    await b.click("tone")
    await b.until("tones.length === 2 && contexts[0].state === 'running'")
    await b.click("hush")
    await b.until("contexts[0].state === 'suspended'")
    assert.equal(await b.run("events.filter(e => e.type === 'ToneEnded').length"), 1)
    assert.deepEqual(b.errors, [])
    await b.close()
    return "82.41 Hz rendered, ended once, hushed"
  },
  async "a laptop: keyboard, appearance, frame time"() {
    const b = await browse({ sound: wav(246.94), permission: "granted" })
    await b.call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false })
    const look = (scheme: string, motion: string) => b.call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: motion }] })
    await look("dark", "reduce")
    await b.visit(site.url.href)
    await b.until("document.documentElement.dataset.theme === 'dark'")
    const shade = "document.querySelector('meta[name=theme-color]').content"
    const dark = await b.run(shade)
    await look("light", "no-preference")
    await b.until(`document.documentElement.dataset.theme === 'light' && ${shade} !== ${JSON.stringify(dark)}`)
    await b.key("Tab", 9)
    await b.until(`document.activeElement === button(${JSON.stringify(NAMES.listen.source)})`)
    await b.key("Enter", 13, "\r")
    await b.hear(246.94, 0.4)
    const pace = await b.pace(3)
    assert(await b.drawn() > 0.02, "the tuned figure is missing")
    await b.shoot("laptop")
    assert.deepEqual(b.errors, [])
    await b.close()
    return pace
  },
  async "a phone: touch, turning, sharpness, frame time"() {
    const b = await browse({ sound: wav(196), permission: "granted" })
    const size = (width: number, height: number, deviceScaleFactor: number) => b.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile: true })
    await size(390, 844, 3)
    await b.call("Emulation.setTouchEmulationEnabled", { enabled: true })
    await b.visit(site.url.href)
    await b.tap("listen")
    await b.hear(196, 0.4)
    await b.until("document.querySelector('#labels').width === 1170")
    const pace = await b.pace(3)
    assert(await b.drawn() > 0.02, "the tuned figure is missing")
    await b.shoot("phone")
    await b.tap("settings")
    await b.tap("light")
    await b.until("document.documentElement.dataset.theme === 'light'")
    await b.key("Escape", 27)
    assert.deepEqual(await b.run("[visualViewport.scale, scrollX, scrollY, document.documentElement.scrollHeight <= innerHeight]"), [1, 0, 0, true])
    await size(844, 390, 1)
    await b.until("document.querySelector('#labels').width === 844 && document.querySelector('#labels').height === 390")
    await size(844, 390, 2)
    await b.until("document.querySelector('#labels').width === 1688")
    assert.deepEqual(b.errors, [])
    await b.close()
    return pace
  },
  async "Unison.html from a file"() {
    const b = await browse({ sound: wav(110), permission: "granted" })
    await b.visit(new URL("./dist/Unison.html", import.meta.url).href)
    await b.click("listen")
    const said = await b.hear(110)
    assert.deepEqual(b.errors, [])
    await b.close()
    return said
  },
}

const picked = Object.entries(cases).filter(([name]) => !only || name.includes(only))
const started = performance.now()
const watchdog = setTimeout(() => { console.error("Timed out after 55 seconds"); for (const close of open) close(); process.exit(1) }, 55000)
try {
  const results = await Promise.allSettled(picked.map(async ([name, check]) => `ok   ${name}: ${await check()}`))
  for (const [i, r] of results.entries()) console.info(r.status === "fulfilled" ? r.value : `FAIL ${picked[i][0]}: ${r.reason?.stack ?? r.reason}`)
  console.info(`${((performance.now() - started) / 1000).toFixed(1)} s`)
  if (results.some(r => r.status === "rejected")) process.exitCode = 1
} finally {
  clearTimeout(watchdog)
  await Promise.all([...open].map(close => close()))
  site.stop(true)
  await rm(scratch, { recursive: true, force: true })
}
process.exit()
