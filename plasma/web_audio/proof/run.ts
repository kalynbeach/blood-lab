import { $ } from "bun"
import { mkdtemp, rm, readdir } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"

const mac = process.platform === "darwin"
const shell = Bun.env.CHROMIUM_HEADLESS_SHELL ?? join(homedir(), mac
  ? "Library/Caches/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-mac-arm64/chrome-headless-shell"
  : ".cache/ms-playwright/chromium_headless_shell-1208/chrome-headless-shell-linux64/chrome-headless-shell")
if (!await Bun.file(shell).exists()) throw new Error("Set CHROMIUM_HEADLESS_SHELL to chrome-headless-shell")
const built = process.argv.find(part => part.startsWith("--built="))?.slice(8)
const tries = Number(process.argv.find(part => part.startsWith("--tries="))?.slice(8) ?? 1)
if (!Number.isInteger(tries) || tries < 1) throw new Error("--tries needs a whole number from 1")
const wanted = process.argv.slice(2).filter(part => !part.startsWith("--"))

function wav(rate: number, bits: 16 | 32, frames: number, sample: (i: number, channel: number) => number) {
  const size = frames * bits / 4
  const bytes = new Uint8Array(44 + size)
  const view = new DataView(bytes.buffer)
  bytes.set(new TextEncoder().encode("RIFF    WAVEfmt                     data"))
  view.setUint32(4, 36 + size, true)
  view.setUint32(16, 16, true)
  view.setUint16(20, bits === 32 ? 3 : 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * bits / 4, true)
  view.setUint16(32, bits / 4, true)
  view.setUint16(34, bits, true)
  view.setUint32(40, size, true)
  const samples = bits === 32 ? new Float32Array(bytes.buffer, 44) : new Int16Array(bytes.buffer, 44)
  for (let i = 0; i < frames * 2; i++) {
    const x = sample(i >> 1, i & 1)
    samples[i] = bits === 32 ? x : Math.round(x * 32767)
  }
  return bytes
}

const music = (rate: number, shift = 0) => (i: number, channel: number) => {
  const t = i / rate + shift
  return 0.2 * Math.sin(2 * Math.PI * (180 + 60 * channel + 45 * t) * t) + 0.12 * Math.sin(2 * Math.PI * (900 + 310 * Math.sin(t * 1.7)) * t) + 0.05 * Math.sin(2 * Math.PI * 3170 * t * (1 + t / 90))
}
const tone = (i: number) => 0.1 * Math.sin(2 * Math.PI * 1000 * i / 48000)

const SPLIT = 96123, FRAMES = 200321
const later = music(48000, 40)

function fixtures() {
  const files = new Set<string>()
  for (const [, { call, gesture }] of chosen) {
    for (const [, ...args] of gesture ? [call, gesture.call] : [call]) {
      for (const arg of args.flat()) if (typeof arg === "string") files.add(arg)
    }
  }
  if (files.has("tone.webm")) files.add("tone.wav")
  if (files.has("center.flac")) files.add("whole.wav")
  if (mac && files.has("stereo8.flac")) files.add("whole.wav")
  if (files.has("hollow.flac")) files.add("a44.flac")
  for (const name of ["a", "b"]) {
    if (files.has(name + ".mp3")) files.add(name + ".wav")
    if (files.has(name + "44.mp3") || mac && files.has(name + "44.m4a")) files.add(name + "44.wav")
  }
  for (const name of ["whole44", "a44", "b44"]) if (files.has(name + ".flac")) files.add(name + ".wav")
  return files
}

async function prepare() {
  await $`mkdir -p ${media} ${site}`.quiet()
  const save = (name: string, bytes: Uint8Array) => Bun.write(join(media, name), bytes)
  const files = fixtures()
  const whole = music(48000), cd = music(44100)
  const sources = {
    "whole.wav": () => wav(48000, 32, FRAMES, whole),
    "a.wav": () => wav(48000, 32, SPLIT, whole),
    "b.wav": () => wav(48000, 32, FRAMES - SPLIT, (i, c) => whole(i + SPLIT, c)),
    "c.wav": () => wav(48000, 32, FRAMES - SPLIT, later),
    "late.wav": () => wav(48000, 32, FRAMES, (i, c) => i < SPLIT ? whole(i, c) : later(i - SPLIT, c)),
    "whole44.wav": () => wav(44100, 16, FRAMES, cd),
    "a44.wav": () => wav(44100, 16, SPLIT, cd),
    "b44.wav": () => wav(44100, 16, FRAMES - SPLIT, (i, c) => cd(i + SPLIT, c)),
    "index.wav": () => wav(48000, 32, 48000 * 60, (i, c) => c ? 0.25 : i * 2 ** -22 * 0.25),
    "tone.wav": () => wav(48000, 32, 48000 * 12, tone),
    "broken.wav": () => new TextEncoder().encode("not a sound file ".repeat(400)),
    "loud.wav": () => wav(48000, 32, 48000 * 4, i => i < 48000 ? tone(i) : 14 * tone(i)),
  }
  for (const [name, generate] of Object.entries(sources)) if (files.has(name)) await save(name, generate())
  const flac = (name: string, level = 5) => mac
    ? $`flac -s -f -${level} ${name}.wav`.cwd(media).quiet()
    : $`ffmpeg -v error -i ${name}.wav -c:a flac -sample_fmt s16 -compression_level ${level} ${name}.flac`.cwd(media).quiet()
  for (const name of ["whole44", "a44", "b44"]) if (files.has(name + ".flac")) await flac(name)
  if (files.has("hollow.flac")) {
    const hollow = await Bun.file(join(media, "a44.flac")).bytes()
    let sound = 4
    for (let last = false; !last; sound += 4 + (hollow[sound + 1]! << 16 | hollow[sound + 2]! << 8 | hollow[sound + 3]!)) last = hollow[sound]! > 127
    await save("hollow.flac", hollow.fill(0, sound))
  }
  for (const name of ["a", "b"]) {
    if (files.has(name + ".mp3")) {
      await $`ffmpeg -v error -y -i ${name}.wav -c:a pcm_s16le ${name}16.wav`.cwd(media).quiet()
      if (mac) await $`lame --quiet -b 256 ${name}16.wav ${name}.mp3`.cwd(media).quiet()
      else await $`ffmpeg -v error -i ${name}16.wav -c:a libmp3lame -b:a 256k ${name}.mp3`.cwd(media).quiet()
    }
    if (files.has(name + "44.mp3")) {
      if (mac) await $`lame --quiet -V 2 ${name}44.wav ${name}44.mp3`.cwd(media).quiet()
      else await $`ffmpeg -v error -i ${name}44.wav -c:a libmp3lame -q:a 2 ${name}44.mp3`.cwd(media).quiet()
    }
    if (files.has(name + "44.m4a")) {
      if (mac) await $`afconvert -f m4af -d aac -b 256000 ${name}44.wav ${name}44.m4a`.cwd(media).quiet()
      else await Bun.write(join(media, name + "44.m4a"), Bun.file(join(import.meta.dir, name + "44.m4a")))
    }
  }
  if (files.has("center.flac")) await $`ffmpeg -v error -y -i whole.wav -af ${"pan=5.1|c2=c0"} -c:a flac center.flac`.cwd(media).quiet()
  if (!mac && files.has("stereo8.flac")) await Bun.write(join(media, "stereo8.flac"), Bun.file(join(import.meta.dir, "stereo8.flac")))
  if (mac && files.has("stereo8.flac")) {
    await $`ffmpeg -v error -y -i whole.wav -c:a pcm_u8 stereo8.wav`.cwd(media).quiet()
    await $`flac -s -f stereo8.wav`.cwd(media).quiet()
  }
  if (files.has("tone.webm")) await $`ffmpeg -v error -y -f lavfi -i testsrc=size=320x180:rate=30:duration=12 -i tone.wav -c:v libvpx -b:v 400k -c:a libopus -b:a 192k tone.webm`.cwd(media).quiet()
  const long = ["wav", "flac", "mp3"].filter(kind => files.has(`long.${kind}`))
  if (long.length) {
    await $`ffmpeg -v error -y -f lavfi -i ${"aevalsrc=0.2*sin(2*PI*t*(200+t/9))|0.2*sin(2*PI*330*t):s=44100:d=90"} -af aloop=loop=29:size=${90 * 44100} -c:a pcm_s16le long.wav`.cwd(media).quiet()
    if (long.includes("flac")) await flac("long", 1)
    if (long.includes("mp3")) {
      if (mac) await $`lame --quiet -b 192 -q 9 long.wav long.mp3`.cwd(media).quiet()
      else await $`ffmpeg -v error -i long.wav -c:a libmp3lame -b:a 192k -compression_level 9 long.mp3`.cwd(media).quiet()
    }
  }
  if (built) await $`cp -R ${resolve(built)} ${join(site, "audio")}`.quiet()
  else await $`bun ${resolve(import.meta.dir, "../build.ts")} ${join(site, "audio")}`.quiet()
  for (const name of ["page.js", "recorder.js", "index.html"]) await Bun.write(join(site, name), Bun.file(join(import.meta.dir, name)))
  await Bun.write(join(site, "playback.js"), Bun.file(resolve(import.meta.dir, "../../web/site/playback.js")))
}

const serve = (isolated: boolean) => Bun.serve({
  hostname: "127.0.0.1", port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname
    const file = Bun.file(join(site, path === "/" ? "index.html" : path))
    if (!await file.exists()) return new Response(null, { status: 404 })
    return new Response(file, { headers: isolated ? { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" } : {} })
  },
})

type Pass = (result: any) => boolean
type Fixture = `${string}.${"wav" | "flac" | "mp3" | "m4a" | "webm"}`
type Call = [method: string, ...args: (Fixture | Fixture[] | number | boolean)[]]
type Step = { call: Call, pass: Pass }
type Scenario = Step & { origin?: number, isolated?: false, gesture?: Step }

function expression([method, ...args]: Call) {
  return `proof.${method}(...${JSON.stringify(args)})`
}

const exact: Pass = r => r.aligned && r.compared > 0 && r.wrong === 0 && r.after === 0 && r.misses === 0
const trimmed: Pass = r => [r.early, r.beforeJoin, r.acrossJoin, r.afterJoin, r.end].every(x => x.lag === 0 && x.match > 0.9999) && r.firstFrame <= 1 && Math.abs(r.framesPastEnd) <= 1 && r.misses === 0
const fresh: Pass = r => r.stale === 0 && r.landed && r.misses === 0
const inPlace: Pass = r => r.lag === 0 && r.match > 0.9999
const withdrawn: Pass = r => r.order.join() === "Loaded 1,Ended 1" && r.endedAtMs === Math.floor(SPLIT / 48)
const replaced: Pass = r => r.order.join() === "Loaded 1,Advanced 3,Ended 3" && r.misses === 0
const refused: Pass = r => r.cueFailedWhilePlaying && !r.acceptedBad && r.sameTrackHeldToMs >= Math.floor(SPLIT / 48) && r.sameTrackOrder.join() === "Loaded 4,RepeatFailed 4"
const near = (x: number, db: number) => Math.abs(x - db) < 0.05
const shaped: Pass = r => near(r.flatDb, -20) && near(r.copyHeardDb, -20) && near(r.boostedDb, -14) && r.limitedPeak > 0.9 && r.limitedPeak <= 0.966051 && r.silentAtZeroVolume
const steady: Pass = r => r.misses === 0 && r.heardMs > 6000
const streamed: Pass = r => r.minutesLong > 44.9 && r.minutesStreamed > 2
let reference = ""
const baseline: Pass = r => {
  if (r.misses !== 0 || !(Math.abs(r.frames - FRAMES48) <= 1) || !r.sha) return false
  reference = r.sha
  return true
}
const sameRender: Pass = r => r.misses === 0 && !!reference && r.sha === reference

const WRAP = 2 ** 31 - 60000
const SPLIT48 = Math.round(SPLIT * 160 / 147), FRAMES48 = Math.round(FRAMES * 160 / 147)
const groups: Record<string, Scenario>[] = [{
  codecs: { call: ["codecs"], pass: r => r.mp3 === true && r["mp4a.40.2"] === true },
  gapless: { call: ["gapless", "a.wav", "b.wav", "whole.wav", FRAMES], pass: exact },
  "gapless past 2^31": { call: ["gapless", "a.wav", "b.wav", "whole.wav", FRAMES], pass: exact, origin: WRAP },
  "gapless past 2^32": { call: ["gapless", "a.wav", "b.wav", "whole.wav", FRAMES], pass: exact, origin: -60000 },
  "render 44.1 wav whole": { call: ["render", ["whole44.wav"]], pass: baseline },
  "render 44.1 wav split": { call: ["render", ["a44.wav", "b44.wav"]], pass: sameRender },
  "render 44.1 flac whole": { call: ["render", ["whole44.flac"]], pass: sameRender },
  "render 44.1 flac split": { call: ["render", ["a44.flac", "b44.flac"]], pass: sameRender },
  "mp3 index": {
    call: ["index", "a.mp3"],
    pass: r => r.same && r.largest <= 4 * 1024 * 1024 && r.reads < r.fallbackReads && r.shortReads === 1,
  },
  "mp3 48": { call: ["compressed", "a.mp3", "b.mp3", "whole.wav", SPLIT, FRAMES], pass: trimmed },
  "mp3 44.1": { call: ["compressed", "a44.mp3", "b44.mp3", "whole44.wav", SPLIT48, FRAMES48], pass: trimmed },
  "aac 44.1": { call: ["compressed", "a44.m4a", "b44.m4a", "whole44.wav", SPLIT48, FRAMES48], pass: trimmed },
}, {
  "late cue": { call: ["lateCue", "a.wav", "b.wav", "c.wav", "late.wav", Math.round(SPLIT / 48), FRAMES, 420, 3], pass: exact },
  "cue after the join is rendered": { call: ["lateCue", "a.wav", "b.wav", "c.wav", "late.wav", Math.round(SPLIT / 48), FRAMES, 150, 3], pass: r => exact(r) && !r.order.includes("Advanced 2") },
  "withdrawn join": { call: ["withdrawn", "a.wav", "b.wav", Math.floor(SPLIT / 48), 0], pass: withdrawn },
  "withdrawn fade": { call: ["withdrawn", "a.wav", "b.wav", Math.floor(SPLIT / 48), 1000], pass: withdrawn },
  "withdrawn in the last block": { call: ["lastBlock", "a.wav", "b.wav", "c.wav", SPLIT, 128], pass: replaced },
  "withdrawn on the last frame": { call: ["lastBlock", "a.wav", "b.wav", "c.wav", SPLIT, 1], pass: replaced },
  storm: { call: ["storm", "index.wav", 48000 * 60], pass: fresh },
  "storm past 2^31": { call: ["storm", "index.wav", 48000 * 60], pass: fresh, origin: WRAP },
  "seek wav": { call: ["seekExact", "whole.wav", "whole.wav", 1234], pass: exact },
  "seek mp3": { call: ["seekCompressed", "a.mp3", "whole.wav", 700], pass: inPlace },
  "surround flac": { call: ["seekCompressed", "center.flac", "whole.wav", 1500], pass: inPlace },
  "whole stereo": { call: ["whole", "stereo8.flac", 1234, true], pass: r => exact(r) && r.detached === 2 },
  "whole nontransferable": { call: ["whole", "stereo8.flac", 1234, false], pass: r => exact(r) && r.channels === 2 && r.detached === 0 },
  "equalizer audio": { call: ["equalizer", "tone.wav", false], pass: shaped },
  "equalizer video": { call: ["equalizer", "tone.webm", true], pass: r => shaped(r) && r.picture[0] === 320 },
}, {
  busy: { call: ["busy", "tone.wav"], pass: steady },
  "busy past 2^31": { call: ["busy", "tone.wav"], pass: steady, origin: WRAP },
  controls: { call: ["controls", "tone.wav"], pass: r => r.waited === 1000 && r.stillPaused && r.sought === 3000 && r.moved > 3300 && r.recovered === "running" && r.quietAfterHalt },
  "stream wav": { call: ["stream", "long.wav", 25, 2], pass: streamed },
}, {
  "cut peak": { call: ["cutPeak"], pass: r => r.stereo && r.peak > 0.966 && r.peak <= 0.966051 },
  limiter: { call: ["limiter", "loud.wav"], pass: r => !r.before && r.litAt >= 48000 - 2048 && r.litAt < 48000 + 9600 && r.held && !r.afterCut },
  flood: { call: ["flood", "a.wav", "stereo8.flac"], pass: r => r.most <= 2 && r.started <= 3 && r.order.join() === "Loaded 1,Advanced 2" },
  superseded: { call: ["superseded", "a.mp3"], pass: r => r.reason === "superseded" && r.reads === 1 && r.reused && r.sound },
  crossfade: { call: ["crossfade", "a.wav", "b.wav", 1000], pass: r => Math.abs(r.frames - (FRAMES - 48000)) <= 1 && r.misses === 0 },
  rebuild: { call: ["rebuild", "tone.wav"], pass: r => r.replaced && r.oldState === "closed" && r.playing && r.soundAfter },
  "worklet retry": { call: ["retry", "tone.wav"], pass: r => r.failed && r.playing && r.soundAfter },
  locked: { call: ["lockedStart", "tone.wav"], pass: r => r.contexts === 0 && r.position === 0, gesture: { call: ["lockedEnd"], pass: r => r.contexts === 2 && r.position > 0 } },
  "video after a song": { call: ["lockedStart", "tone.wav"], pass: r => r.contexts === 0, gesture: { call: ["thenVideo", "tone.webm"], pass: r => !r.activation && r.position > 500 } },
  "no isolation": { call: ["plain", "tone.wav"], pass: r => !r.isolated && r.position > 0 && r.warnings.length === 1 && r.copyHeardSilent, isolated: false },
  "stream flac": { call: ["stream", "long.flac", 25, 2], pass: streamed },
}, {
  broken: { call: ["broken", "a.wav", "broken.wav"], pass: refused },
  "broken sound": { call: ["broken", "a.wav", "hollow.flac"], pass: refused },
  "broken sound before a cue": { call: ["silent", "hollow.flac", "a.wav"], pass: r => r.order.join() === "Failed 1,Loaded 2,Ended 2" },
  "stream mp3": { call: ["stream", "long.mp3", 25, 2], pass: streamed },
}]

async function within<T>(seconds: number, what: string, work: Promise<T>) {
  let timer: Timer | undefined
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what}: no answer in ${seconds} seconds`)), seconds * 1000) })
  try { return await Promise.race([work, late]) } finally { clearTimeout(timer) }
}

const shard = process.argv.find(part => part.startsWith("--shard="))?.slice(8)
const selected = groups.filter((_, i) => shard === undefined || shard === `${i + 1}/${groups.length}`)
if (!selected.length) throw new Error(`--shard needs 1/${groups.length} through ${groups.length}/${groups.length}`)
const scenarios = selected.flatMap(group => Object.entries(group))
const matches = (name: string) => !wanted.length || wanted.some(part => name.startsWith(part))
const compareRenders = scenarios.some(([name, { call }]) => call[0] === "render" && matches(name))
const chosen = scenarios.filter(([name, { call }]) => matches(name) || compareRenders && call[0] === "render")
if (!chosen.length) throw new Error(`No audio scenarios match ${wanted.join(", ")}`)

const work = await mkdtemp(join(tmpdir(), "plasma-audio-"))
const media = join(work, "media")
const site = join(work, "site")

const servers = [serve(true), serve(false)]
let browser: Bun.Subprocess<"ignore", "ignore", "pipe"> | undefined
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => browser?.kill())
try {
  await prepare()
  const platform = mac ? ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] : []
  if (process.platform === "linux" && Bun.env.GITHUB_ACTIONS) platform.push("--no-sandbox")
  browser = Bun.spawn([shell, "--remote-debugging-port=0", "--mute-audio", ...platform,
    "--autoplay-policy=user-gesture-required", `--user-data-dir=${join(work, "profile")}`, "about:blank"], { stdin: "ignore", stdout: "ignore", stderr: "pipe" })
  let banner = ""
  const { stderr } = browser
  await within(30, "starting the browser", (async () => {
    for await (const bytes of stderr) {
      banner += new TextDecoder().decode(bytes)
      if (/ws:\/\/\S+/.test(banner)) return
    }
    throw new Error(`the browser closed: ${banner}`)
  })())
  const port = new URL(banner.match(/ws:\/\/\S+/)![0]).port
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json() as { type: string, webSocketDebuggerUrl: string }[]
  const socket = new WebSocket(pages.find(page => page.type === "page")!.webSocketDebuggerUrl)
  await within(30, "connecting to the browser", new Promise(done => { socket.onopen = done }))
  socket.onclose = () => { for (const { reject } of pending.values()) reject(new Error("the browser closed")) }
  let serial = 0
  const pending = new Map<number, { resolve: (value: any) => void, reject: (error: Error) => void }>()
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data)
    if (method === "Target.attachedToTarget" && params.targetInfo.type === "worker") worker = params.sessionId
    if (method === "Runtime.exceptionThrown") faults++
    if (method === "Runtime.exceptionThrown") console.error("page error:", params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
    if (method === "Runtime.consoleAPICalled") console.error("console:", ...params.args.map((x: any) => x.value ?? x.description))
    if (error) pending.get(id)?.reject(new Error(error.message))
    else pending.get(id)?.resolve(result)
    pending.delete(id)
  }
  let worker = "", faults = 0
  const call = (method: string, params = {}, sessionId?: string) => new Promise<any>((resolve, reject) => {
    if (socket.readyState !== WebSocket.OPEN) return reject(new Error("the browser closed"))
    pending.set(++serial, { resolve, reject })
    socket.send(JSON.stringify({ id: serial, method, params, sessionId }))
  })
  const evaluate = async (expression: string, userGesture = true) => {
    const { result, exceptionDetails } = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  const memory = async () => {
    for (const session of [undefined, worker]) await call("HeapProfiler.collectGarbage", {}, session)
    const list = await $`ps -axo pid=,ppid=,rss=,command=`.text()
    const processes = list.split("\n").map(line => line.trim().split(/\s+/))
    const parents = new Set([browser!.pid])
    for (const [pid, parent, , ...args] of processes)
      if (Number(parent) === browser!.pid && args.includes("--type=zygote")) parents.add(Number(pid))
    const renderers = processes.filter(([, parent, , ...args]) => parents.has(Number(parent)) && args.includes("--type=renderer"))
    return Math.round(renderers.reduce((sum, row) => sum + Number(row[2]), 0) / 1024)
  }
  await call("Page.enable")
  await call("Runtime.enable")
  await call("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true })
  const files = (await readdir(media)).map(name => join(media, name))
  async function attempt(name: string, scenario: Scenario, turn: number) {
    const base = servers[scenario.isolated === false ? 1 : 0]!.url.href
    const url = `${base}?origin=${scenario.origin ?? 0}&run=${encodeURIComponent(name)}&try=${turn}`
    faults = 0
    await call("Page.navigate", { url })
    const late = performance.now() + 15000
    while (!await evaluate(`location.href === ${JSON.stringify(url)} && !!window.proof`, false).catch(() => false)) {
      if (faults || socket.readyState !== WebSocket.OPEN || performance.now() > late) throw new Error(`${name}: the page did not start`)
      await Bun.sleep(20)
    }
    const { root } = await call("DOM.getDocument")
    const { nodeId } = await call("DOM.querySelector", { nodeId: root.nodeId, selector: "input" })
    await call("DOM.setFileInputFiles", { nodeId, files })
    const sizes: number[] = []
    let sample = Promise.resolve()
    const sampling = name.startsWith("stream") && setInterval(() => { sample = sample.then(async () => { sizes.push(await memory()) }) }, 5000)
    let good = true
    const judge = (label: string, result: unknown, passed: boolean) => {
      console.log(passed ? "ok  " : "FAIL", tries > 1 && (!passed || turn > 1) ? `${label} (try ${turn} of ${tries})` : label, JSON.stringify(result))
      good &&= passed
    }
    try {
      const result = await evaluate(expression(scenario.call), !scenario.gesture)
      if (sampling) clearInterval(sampling)
      await sample
      const grown = sizes.length ? sizes.at(-1)! - sizes[1]! : 0
      judge(name, sampling ? { ...result, residentMiB: sizes } : result, scenario.pass(result) && grown < 4 && (!sampling || sizes.length > 3 && sizes.every(size => size > 0)))
      if (scenario.gesture) {
        for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, x: 200, y: 200, button: "left", clickCount: 1 })
        const after = await evaluate(expression(scenario.gesture.call), false)
        judge(name + " after a gesture", after, scenario.gesture.pass(after))
      }
    } catch (error) {
      if (sampling) clearInterval(sampling)
      judge(name, (error as Error).message, false)
    }
    if (faults && good) judge(name, "the page threw an error", false)
    const droppedOut = !good && !sampling && !faults && await evaluate("proof.dropouts()", false) > 0
    return { good, droppedOut }
  }
  for (const [name, scenario] of chosen) {
    let turn = 1
    let last = await within(150, name, attempt(name, scenario, turn))
    while (last.droppedOut && turn < tries) last = await within(150, name, attempt(name, scenario, ++turn))
    if (!last.good) process.exitCode = 1
    else if (turn > 1 && Bun.env.GITHUB_ACTIONS) console.log(`::warning title=Sound dropped out::${name} passed on try ${turn} of ${tries}`)
  }
  socket.close()
} finally {
  browser?.kill()
  await browser?.exited
  for (const server of servers) server.stop(true)
  await rm(work, { recursive: true, force: true })
}
