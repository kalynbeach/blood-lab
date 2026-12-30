import { CUT, MISSES, PLAY, READ, Ring, WRITTEN } from "./audio/ring.js"
import { openSource, Shelf } from "./audio/sources.js"
import { playback } from "./playback.js"

const RAMP = 1440
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const input = document.querySelector("input")
const picture = document.querySelector("video")
const file = name => {
  const found = [...input.files].find(f => f.name === name)
  if (!found) throw new Error(name)
  return found
}

const query = new URLSearchParams(location.search)
const origin = Number(query.get("origin") ?? 0) | 0
let ring = null
const { postMessage } = Worker.prototype
Worker.prototype.postMessage = function (message, ...rest) {
  if (message.type === "start") {
    ring = new Int32Array(message.buffer, 0, 16)
    for (const word of [READ, WRITTEN, CUT]) ring[word] = origin
  }
  return postMessage.call(this, message, ...rest)
}

const takes = []
const { connect } = AudioNode.prototype
AudioNode.prototype.connect = function (target, ...rest) {
  if (!(target instanceof AudioDestinationNode && target.context instanceof AudioContext)) return connect.call(this, target, ...rest)
  const take = { context: target.context, blocks: [] }
  target.context.audioWorklet.addModule("./recorder.js").then(() => {
    const node = new AudioWorkletNode(target.context, "recorder", { channelCount: 2, channelCountMode: "explicit" })
    node.port.onmessage = ({ data }) => take.blocks.push(data)
    connect.call(this, node)
    connect.call(node, target)
    takes.push(take)
  })
  return target
}

const events = []
const warnings = []
const player = playback({
  resolve: async command => file(command.path), video: picture,
  notify: event => events.push({ ...event, at: performance.now() }), warning: text => warnings.push(text),
})
const load = (track, path, more = {}) => player.run({ type: "Load", track, path, at: 0, play: true, duration: 0, video: false, ...more })
const cue = (track, path, more = {}) => player.run({ type: "Cue", track, path, fade: 0, duration: 0, video: false, ...more })
const run = (type, more = {}) => player.run({ type, ...more })
const equalize = (more = {}) => run("Equalize", { on: false, preamp: 0, bands: Array(10).fill(0), limiter: false, ...more })
const last = track => events.findLast(e => e.type === "Position" && (track === undefined || e.track === track))
const order = () => events.filter(e => e.type !== "Position").map(e => `${e.type} ${e.track}${e.missing ? " missing" : ""}`)
const misses = () => Atomics.load(ring, MISSES)
const read = () => Atomics.load(ring, READ)

async function until(type, track, ms = 25000) {
  const end = performance.now() + ms
  for (;;) {
    const found = events.find(e => e.type === type && e.track === track)
    if (found) return found
    if (performance.now() > end) throw new Error(`no ${type} ${track}: ${JSON.stringify(events.slice(-6))}`)
    await wait(5)
  }
}

async function ready(limiter = false) {
  equalize({ limiter })
  run("Volume", { value: 1 })
  run("Play")
  while (!takes[0]?.blocks.length) await wait(5)
}

function sound(take = takes.at(-1)) {
  const out = new Float32Array(take.blocks.length * 4096)
  take.blocks.forEach((block, i) => out.set(block, i * 4096))
  return out
}

async function samples(name) {
  const context = new OfflineAudioContext(2, 1, 48000)
  const buffer = await context.decodeAudioData(await file(name).arrayBuffer())
  return [buffer.getChannelData(0), buffer.getChannelData(buffer.numberOfChannels - 1)]
}

function firstLoud(heard) {
  for (let i = 0; i < heard.length; i += 2) if (heard[i] || heard[i + 1]) return i / 2
  throw new Error("silence")
}

function lastLoud(heard) {
  for (let i = heard.length / 2 - 1; i >= 0; i--) if (heard[i * 2] || heard[i * 2 + 1]) return i
  throw new Error("silence")
}

function compare(heard, whole, from, to) {
  const first = firstLoud(heard), probe = from + RAMP + 200
  let offset = null
  search: for (let i = first; i < first + 8000; i++) {
    for (let k = 0; k < 64; k++) if (heard[(i + k) * 2] !== whole[0][probe + k]) continue search
    offset = i - probe
    break
  }
  if (offset === null) return { aligned: false }
  let wrong = 0, after = 0
  for (let i = from + RAMP; i < to; i++)
    if (heard[(offset + i) * 2] !== whole[0][i] || heard[(offset + i) * 2 + 1] !== whole[1][i]) wrong++
  for (let i = offset + to; i < heard.length / 2; i++) if (heard[i * 2] || heard[i * 2 + 1]) after++
  return { aligned: true, compared: to - from - RAMP, wrong, after }
}

function align(heard, whole, offset, at, frames = 4096, reach = 2400) {
  let best = { match: -1, lag: 0 }, energy = 0
  for (let i = 0; i < frames; i++) energy += whole[at + i] ** 2
  for (let lag = -reach; lag <= reach; lag++) {
    let xy = 0, yy = 0
    for (let i = 0; i < frames; i++) {
      const y = heard[(offset + at + lag + i) * 2] ?? 0
      xy += y * whole[at + i]
      yy += y * y
    }
    const match = xy / Math.sqrt(energy * yy || 1)
    if (match > best.match) best = { match, lag }
  }
  return best
}

function level(heard, hz, from, frames) {
  let s = 0, c = 0
  for (let i = 0; i < frames; i++) {
    const w = 2 * Math.PI * hz * i / 48000, x = heard[(from + i) * 2]
    s += x * Math.sin(w)
    c += x * Math.cos(w)
  }
  return 20 * Math.log10(2 * Math.hypot(s, c) / frames)
}

window.proof = {
  dropouts: () => ring ? misses() : 0,

  async index(name) {
    const shelf = new Shelf(await WebAssembly.compileStreaming(fetch("./audio/web_audio.wasm")))
    const song = new File(Array(96).fill(file(name)), name)
    async function read(short) {
      let reads = 0, largest = 0, shortReads = 0
      const input = {
        name, size: song.size,
        slice(at, end) {
          reads++
          largest = Math.max(largest, end - at)
          if (short && end - at > 65536) {
            shortReads++
            return song.slice(at, end - 1)
          }
          return song.slice(at, end)
        },
      }
      const source = await openSource(input, shelf, () => { throw new Error("expected streaming") })
      try {
        source.seek(Math.floor(source.frames * 0.9))
        const { left, right } = await source.read()
        const pcm = new Uint8Array(await new Blob([left, right]).arrayBuffer())
        return { frames: source.frames, reads, largest, shortReads, pcm }
      } finally {
        shelf.retire(source, true)
      }
    }
    const normal = await read(false), short = await read(true)
    const same = normal.frames === short.frames && normal.pcm.length === short.pcm.length &&
      normal.pcm.some(Boolean) && normal.pcm.every((byte, i) => byte === short.pcm[i])
    return { same, reads: normal.reads, largest: normal.largest, fallbackReads: short.reads, shortReads: short.shortReads }
  },

  async gapless(a, b, whole, frames) {
    await ready()
    load(1, a)
    cue(2, b)
    await until("Ended", 2)
    await wait(200)
    return { ...compare(sound(), await samples(whole), 0, frames), order: order(), misses: misses() }
  },

  async render(names) {
    await ready()
    names.forEach((name, i) => (i ? cue : load)(i + 1, name))
    await until("Ended", names.length)
    await wait(200)
    const heard = sound()
    const from = firstLoud(heard)
    const pcm = heard.subarray(from * 2, (lastLoud(heard) + 1) * 2)
    const digest = await crypto.subtle.digest("SHA-256", pcm.slice())
    return { frames: pcm.length / 2, sha: [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join(""), misses: misses() }
  },

  async compressed(a, b, whole, split, frames) {
    await ready()
    load(1, a)
    cue(2, b)
    await until("Ended", 2)
    await wait(200)
    const [left] = await samples(whole)
    const heard = sound()
    const start = firstLoud(heard)
    const offset = start + align(heard, left, start, 24000).lag
    const at = position => align(heard, left, offset, position)
    return {
      early: at(4096), beforeJoin: at(split - 4200), acrossJoin: at(split - 2048), afterJoin: at(split + 100), end: at(frames - 4200),
      firstFrame: start - offset, framesPastEnd: lastLoud(heard) - offset - frames + 1, misses: misses(),
    }
  },

  async lateCue(a, b, c, whole, ms, frames, lead, heard) {
    await ready()
    load(1, a)
    cue(2, b)
    while (!(last(1)?.ms > ms - lead)) await wait(2)
    const changedAt = last(1).ms
    cue(3, c)
    await until("Ended", heard)
    await wait(200)
    return { changedMsBeforeJoin: ms - changedAt, ...compare(sound(), await samples(whole), 0, frames), order: order(), misses: misses() }
  },

  async withdrawn(a, b, ms, fade) {
    await ready()
    load(1, a)
    cue(2, b, { fade })
    while (read() < (ms - fade - 125) * 48) await wait(1)
    run("Pause")
    await wait(200)
    cue(1, a)
    await wait(100)
    run("Uncue")
    await wait(100)
    run("Play")
    await until("Ended", 1)
    await wait(300)
    return { order: order(), endedAtMs: last(1).ms }
  },

  async lastBlock(a, b, c, split, ahead) {
    await ready()
    load(1, a)
    cue(2, b)
    await until("Position", 1)
    const join = Atomics.load(ring, CUT) + split | 0
    while ((join - read() | 0) > 6000) await wait(1)
    run("Pause")
    await wait(200)
    while (read() !== (join - ahead | 0)) {
      Atomics.store(ring, READ, join - ahead)
      await wait(20)
    }
    cue(3, c)
    await wait(300)
    run("Play")
    await until("Ended", 3, 8000)
    return { order: order(), misses: misses() }
  },

  async cutPeak() {
    const context = new OfflineAudioContext(2, 4096, 48000)
    await context.audioWorklet.addModule("./audio/worklet.js")
    const queue = new Ring()
    queue.volume = 1
    queue.set(PLAY, 1)
    const samples = Float32Array.from({ length: 8192 }, (_, i) => i % 2 ? -0.45 : 0.9)
    queue.push(samples, 4096, false)
    const node = new AudioWorkletNode(context, "plasma-drain", {
      numberOfInputs: 0, outputChannelCount: [2], processorOptions: { buffer: queue.buffer, owner: 0 },
    })
    node.connect(context.destination)
    const halfway = context.suspend(2048 / 48000)
    const rendered = context.startRendering()
    await halfway
    queue.cut()
    queue.push(samples, 4096, false)
    await context.resume()
    const result = await rendered
    const left = result.getChannelData(0).subarray(2048)
    const right = result.getChannelData(1).subarray(2048)
    return { peak: Math.max(...left), stereo: left.every((x, i) => x > 0.89 && right[i] === -x / 2) }
  },

  async limiter(name) {
    await ready(true)
    const before = player.limiting()
    load(1, name)
    await until("Position", 1)
    while (!player.limiting() && read() < 90000) await wait(1)
    const litAt = read()
    await wait(100)
    const held = player.limiting()
    run("Seek", { ms: 0 })
    await wait(60)
    const afterCut = player.limiting()
    return { before, litAt, held, afterCut }
  },

  async flood(good, whole) {
    let running = 0, most = 0, started = 0, release
    const flooded = new Promise(resolve => { release = resolve })
    const { decodeAudioData } = BaseAudioContext.prototype
    BaseAudioContext.prototype.decodeAudioData = function (...args) {
      started++
      most = Math.max(most, ++running)
      return flooded.then(() => decodeAudioData.apply(this, args)).finally(() => { running-- })
    }
    await ready()
    load(1, good)
    await until("Position", 1)
    for (let i = 0; i < 40; i++) {
      cue(2, whole)
      await wait(1)
    }
    release()
    await until("Advanced", 2)
    return { started, most, order: order() }
  },

  async superseded(name) {
    const shelf = new Shelf(await WebAssembly.compileStreaming(fetch("./audio/web_audio.wasm")))
    const song = file(name)
    let reads = 0, closed = false
    const input = {
      name, size: song.size,
      slice(at, end) {
        reads++
        return song.slice(at, end)
      },
    }
    const decode = () => { throw new Error("expected streaming") }
    const first = await openSource(song, shelf, decode)
    shelf.retire(first, true)
    const opening = openSource(input, shelf, decode, () => closed)
    closed = true
    const reason = await opening.then(() => null, error => error.message)
    const source = await openSource(song, shelf, decode)
    const block = await source.read()
    shelf.retire(source, true)
    return { reason, reads, reused: source.reader === first.reader, sound: block.left.some(Boolean) }
  },

  async storm(name, frames) {
    await ready()
    const targets = [0]
    load(1, name)
    await until("Position", 1)
    await wait(300)
    for (let i = 0; i < 60; i++) {
      const ms = (i * 7919 + 311) % Math.floor(frames / 48 - 4000)
      targets.push(ms * 48)
      run("Seek", { ms })
      await wait(i % 7 === 0 ? 90 : (i * 5) % 17)
    }
    await wait(1200)
    const heard = sound()
    const runs = []
    let current = null
    for (let i = 0; i < heard.length / 2; i++) {
      const right = heard[i * 2 + 1]
      const index = right > 1e-4 ? heard[i * 2] / right * 2 ** 22 : -1
      if (index >= 0 && current && Math.abs(index - (current.index + i - current.at)) < 8) current.frames = i - current.at + 1
      else {
        if (current?.frames > 64) runs.push(current)
        current = index >= 0 ? { index: Math.round(index), at: i, frames: 1 } : null
      }
    }
    if (current?.frames > 64) runs.push(current)
    let reached = 0, stale = 0
    for (const { index } of runs) {
      const target = targets.findIndex((t, i) => i >= reached && index >= t - 8 && index - t < 16000)
      if (target < 0) stale++
      else reached = target
    }
    return { seeks: targets.length - 1, runs: runs.length, stale, landed: reached === targets.length - 1, lastRunFrames: runs.at(-1).frames, misses: misses(), written: Atomics.load(ring, WRITTEN) }
  },

  async seekExact(name, whole, ms) {
    await ready()
    load(1, name, { at: ms })
    await until("Ended", 1)
    await wait(200)
    const reference = await samples(whole)
    return { ...compare(sound(), reference, ms * 48, reference[0].length), misses: misses() }
  },

  async whole(name, ms, transferable) {
    await ready()
    const reference = await samples(name)
    const channels = []
    const { getChannelData } = AudioBuffer.prototype
    AudioBuffer.prototype.getChannelData = function (channel) {
      let data = getChannelData.call(this, channel)
      if (!transferable) {
        const memory = new WebAssembly.Memory({ initial: Math.ceil(data.byteLength / 65536) })
        const view = new Float32Array(memory.buffer, 0, data.length)
        view.set(data)
        data = view
      }
      channels.push(data)
      return data
    }
    load(1, name, { play: false })
    await until("Loaded", 1)
    AudioBuffer.prototype.getChannelData = getChannelData
    run("Seek", { ms })
    run("Play")
    await until("Ended", 1)
    await wait(200)
    const detached = channels.filter(data => !data.length).length
    return { ...compare(sound(), reference, ms * 48, reference[0].length), misses: misses(), channels: channels.length, detached }
  },

  async seekCompressed(name, whole, ms) {
    await ready()
    load(1, name, { play: false })
    await until("Loaded", 1)
    run("Seek", { ms })
    run("Play")
    const deadline = performance.now() + 1500
    while (!(last(1)?.ms >= ms + 500) && performance.now() < deadline) await wait(5)
    const [left, right] = await samples(whole)
    let first = ms * 48 + 1
    while (!left[first] && !right[first]) first++
    const heard = sound()
    return { ...align(heard, left, firstLoud(heard) - first, first + 9600), firstFrame: first, minutesLong: left.length / 48000 / 60 }
  },

  async equalizer(name, video) {
    await ready()
    const music = takes.length
    load(1, name, { video })
    await until("Position", 1)
    while (video && takes.length === music) await wait(5)
    await wait(1200)
    const copied = new Float32Array(4096)
    player.copyHeard(copied)
    const before = takes.at(-1).blocks.length * 2048
    const bands = Array(10).fill(0)
    bands[5] = 9
    equalize({ on: true, preamp: -3, bands, limiter: true })
    await wait(1300)
    const boosted = level(sound(), 1000, sound().length / 2 - 12000, 9600)
    equalize({ on: true, preamp: 12, bands: Array(10).fill(12), limiter: true })
    await wait(1300)
    const heard = sound()
    let peak = 0
    for (const x of heard.subarray(heard.length - 24000)) peak = Math.max(peak, Math.abs(x))
    run("Volume", { value: 0 })
    await wait(300)
    const silent = sound().slice(-4096).every(x => x === 0)
    return {
      flatDb: level(heard, 1000, before - 12000, 9600), boostedDb: boosted, copyHeardDb: level(copied, 1000, 0, 1920),
      limitedPeak: peak, silentAtZeroVolume: silent, picture: [picture.videoWidth, picture.videoHeight], order: order(),
    }
  },

  async busy(name) {
    await ready()
    load(1, name)
    await until("Position", 1)
    const end = performance.now() + 6000
    let longest = 0
    while (performance.now() < end) {
      const from = performance.now()
      while (performance.now() - from < 450) Math.sqrt(from)
      longest = Math.max(longest, performance.now() - from)
      await wait(1)
    }
    await wait(200)
    return { longestBlockMs: Math.round(longest), heardMs: last(1).heard, misses: misses(), written: Atomics.load(ring, WRITTEN) }
  },

  async controls(name) {
    await ready()
    load(1, name, { at: 1000, play: false })
    await until("Loaded", 1)
    await wait(300)
    const waited = last()?.ms ?? null
    run("Play")
    await wait(700)
    run("Pause")
    await wait(300)
    const paused = last().ms
    await wait(300)
    const stillPaused = last().ms === paused
    run("Seek", { ms: 3000 })
    await wait(200)
    const sought = last().ms
    run("Play")
    await wait(600)
    const { ms: moved, heard } = last()
    takes.at(-1).context.suspend()
    await wait(1500)
    const recovered = takes.at(-1).context.state
    run("Halt")
    await wait(100)
    const count = events.length
    await wait(300)
    return { waited, paused, stillPaused, sought, moved, heard, recovered, quietAfterHalt: events.length === count }
  },

  async broken(good, bad) {
    await ready()
    load(1, good)
    cue(2, bad)
    await until("Failed", 2)
    const endedFirst = events.some(e => e.type === "Ended")
    await until("Ended", 1)
    load(3, bad)
    await until("Failed", 3)
    const acceptedBad = events.some(e => e.track === 3 && e.type === "Loaded")
    events.length = 0
    load(4, good)
    cue(4, bad)
    await until("RepeatFailed", 4)
    const position = last(4).ms
    await wait(200)
    return { acceptedBad, cueFailedWhilePlaying: !endedFirst, sameTrackHeldToMs: position, sameTrackOrder: order() }
  },

  async silent(bad, good) {
    await ready()
    load(1, bad)
    cue(2, good)
    await until("Failed", 1, 5000)
    load(2, good)
    await until("Ended", 2)
    return { order: order() }
  },

  async crossfade(a, b, fade) {
    await ready()
    load(1, a)
    cue(2, b, { fade })
    await until("Ended", 2)
    await wait(200)
    const heard = sound()
    return { leftAtMs: last(1).ms, frames: lastLoud(heard) - firstLoud(heard) + 1, misses: misses() }
  },

  async retry(name) {
    const prototype = Object.getPrototypeOf(new OfflineAudioContext(2, 1, 48000).audioWorklet)
    const add = prototype.addModule
    prototype.addModule = async function () {
      prototype.addModule = add
      throw new Error("worklet unavailable")
    }
    load(1, name)
    await until("Failed", 1, 3000)
    load(2, name)
    await until("Loaded", 2)
    await wait(700)
    return { failed: order()[0] === "Failed 1", playing: last(2)?.ms > 0, soundAfter: sound().some(x => x !== 0) }
  },

  async rebuild(name) {
    await ready()
    load(1, name)
    await until("Position", 1)
    await wait(500)
    const first = takes.at(-1).context
    Object.defineProperty(first, "currentTime", { value: 1 })
    await wait(2600)
    const at = last(1).ms
    await wait(500)
    return { replaced: takes.at(-1).context !== first, oldState: first.state, playing: last(1).ms > at, soundAfter: sound().some(x => x !== 0) }
  },

  async stream(name, seconds, minutes) {
    await ready()
    load(1, name, { play: false })
    const { duration } = await until("Loaded", 1, 40000)
    const from = performance.now()
    run("Play")
    const drain = setInterval(() => {
      Atomics.store(ring, READ, Atomics.load(ring, WRITTEN))
      for (const take of takes) take.blocks.length = 0
    }, 0)
    const passed = () => (performance.now() - from) / 1000
    while (passed() < seconds || ((last(1)?.ms ?? 0) <= minutes * 60000 && passed() < 60)) await wait(100)
    clearInterval(drain)
    run("Pause")
    return { minutesLong: duration / 60000, minutesStreamed: last(1).ms / 60000, seconds: passed() }
  },

  async codecs() {
    const answer = {}
    for (const codec of ["mp3", "mp4a.40.2", "opus", "flac", "vorbis", "alac"])
      answer[codec] = await AudioDecoder.isConfigSupported({ codec, sampleRate: 44100, numberOfChannels: 2 }).then(a => a.supported, e => e.name)
    return answer
  },

  async lockedStart(name) {
    load(1, name)
    await wait(600)
    return { contexts: takes.length, activation: navigator.userActivation.hasBeenActive, order: order(), position: last(1)?.ms ?? null }
  },

  async lockedEnd() {
    await wait(900)
    return { contexts: takes.length, position: last(1)?.ms }
  },

  async thenVideo(name) {
    while (navigator.userActivation.isActive) await wait(50)
    load(2, name, { video: true })
    await until("Position", 2)
    await wait(1000)
    return { position: last(2).ms, activation: navigator.userActivation.isActive, order: order() }
  },

  async plain(name) {
    run("Volume", { value: 1 })
    load(1, name)
    await until("Position", 1)
    equalize({ on: true })
    await wait(800)
    const out = new Float32Array(4096).fill(1)
    player.copyHeard(out)
    return { isolated: crossOriginIsolated, position: last(1).ms, order: order(), warnings, copyHeardSilent: out.every(x => x === 0) }
  },
}
