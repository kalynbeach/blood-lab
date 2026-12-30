import { settings } from "./blood.js"
import { ASKED, OWNER, PLAY, RATE, Ring } from "./ring.js"
import { Speaker } from "./speaker.js"

const FADE_MS = 40
const WASM = new URL("./web_audio.wasm", import.meta.url).href
const WORKLET = new URL("./worklet.js", import.meta.url)

export function unavailable() {
  if (typeof WebAssembly === "undefined") return "wasm"
  if (!globalThis.crossOriginIsolated || typeof SharedArrayBuffer === "undefined") return "isolation"
  if (typeof AudioWorkletNode === "undefined") return "worklet"
  return null
}

export function openAudio({ emit, video }) {
  const reason = unavailable()
  if (reason) throw new Error("audio engine unavailable: " + reason)
  return new Audio(emit, video)
}

function fold(sound) {
  const context = new OfflineAudioContext(2, sound.length, RATE)
  const source = new AudioBufferSourceNode(context, { buffer: sound })
  source.connect(context.destination)
  source.start()
  return context.startRendering()
}

function sendDecoded(worker, id, stereo) {
  const left = stereo.getChannelData(0), right = stereo.getChannelData(1)
  const message = { type: "decoded", id, left, right }
  try {
    worker.postMessage(message, [left.buffer, right.buffer])
  } catch (error) {
    if (error.name !== "DataCloneError" && !(error instanceof TypeError)) throw error
    if (!left.length || !right.length) throw error
    worker.postMessage(message)
  }
}

class Audio {
  #emit
  #video
  #ring = new Ring()
  #picture = new Ring()
  #worker = null
  #music
  #screen
  #wired = Promise.withResolvers()
  #strip = null
  #owner = 0
  #epoch = 0
  #loaded = 0
  #track = null
  #watching = false
  #pausing = 0
  #equalizer = settings({ on: false, preamp: 0, bands: Array(10).fill(0), limiter: true })

  constructor(emit, video) {
    this.#emit = emit
    this.#video = video
    this.volume(1)
    this.#music = new Speaker((context, lost) => this.#drain(context, lost), {
      pinned: false,
      failed: () => {
        const track = this.#track
        if (track === null) return
        this.halt()
        this.#emit({ type: "Failed", track, missing: false })
      },
    })
    this.#screen = new Speaker(context => this.#wire(context), {
      pinned: true,
      failed: error => {
        this.#wired.promise.catch(() => {})
        this.#wired.reject(error)
        this.#wired = Promise.withResolvers()
      },
    })
    this.#hire()
  }

  load({ track, file, at, play }) {
    if (!this.#worker) this.#hire()
    this.#watching = false
    this.#track = track
    this.#loaded = this.#ask()
    this.#tell("load", { epoch: this.#epoch, track, file, at })
    this.#want(play)
  }

  cue(cue) { this.#tell("cue", { cue: cue && { track: cue.track, file: cue.file, fade: cue.fade } }) }
  play() { this.#want(true) }
  pause() { this.#want(false) }

  halt() {
    this.#track = null
    this.#loaded = this.#ask()
    this.#want(false)
    this.#rest()
    this.#tell("halt", { epoch: this.#epoch })
  }

  seek(ms) {
    this.#ask()
    this.#tell("seek", { epoch: this.#epoch, ms })
  }

  volume(value) { this.#ring.volume = this.#picture.volume = Math.min(1, Math.max(0, value)) }

  equalize(equalizer) {
    this.#ring.bypass = !equalizer.limiter
    this.#equalizer = settings(equalizer)
    this.#tell("equalize", { values: this.#equalizer })
    this.#strip?.port.postMessage(this.#equalizer)
  }

  async playVideo() {
    clearTimeout(this.#pausing)
    this.#watching = true
    this.#picture.set(PLAY, 1)
    this.#screen.want(true)
    await this.#wired.promise
    if (this.#picture.get(PLAY)) await this.#video.play()
  }

  pauseVideo() {
    this.#rest()
    this.#pausing = setTimeout(() => this.#video.pause(), FADE_MS)
  }

  get limiting() {
    const { ring, delay } = this.#source
    return ring.limiting(delay)
  }

  copyHeard(out) {
    const { ring, delay } = this.#source
    return ring.copyHeard(out, delay)
  }

  get #source() {
    const [ring, speaker] = this.#watching ? [this.#picture, this.#screen] : [this.#ring, this.#music]
    return { ring, delay: Math.round(speaker.latency * RATE) }
  }

  #tell(type, message) { this.#worker?.postMessage({ type, ...message }) }

  #hire() {
    const worker = this.#worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" })
    worker.onmessage = ({ data }) => this.#hear(data)
    worker.onerror = event => {
      event.preventDefault()
      console.warn("The audio worker stopped", event.message)
      worker.terminate()
      this.#worker = null
      if (this.#track !== null) this.#emit({ type: "Failed", track: this.#track, missing: false })
    }
    this.#tell("start", { wasm: WASM, buffer: this.#ring.buffer, values: this.#equalizer })
  }

  #ask() {
    this.#epoch = (this.#epoch + 1) | 0
    this.#ring.set(ASKED, this.#epoch)
    return this.#epoch
  }

  #hear({ load, epoch, ...event }) {
    if (event.type === "decode") return void this.#decode(event)
    if (load !== this.#loaded) return
    if (event.type === "Position" && epoch !== this.#epoch) return
    if (event.type === "Advanced") this.#track = event.track
    this.#emit(event)
  }

  async #decode({ id, file }) {
    const worker = this.#worker
    try {
      const context = new OfflineAudioContext(2, 1, RATE)
      const sound = await context.decodeAudioData(await file.arrayBuffer())
      const stereo = sound.numberOfChannels === 2 ? sound : await fold(sound)
      sendDecoded(worker, id, stereo)
    } catch {
      worker.postMessage({ type: "decoded", id })
    }
  }

  #want(play) {
    this.#ring.set(PLAY, play ? 1 : 0)
    this.#tell("playing", { value: play })
    this.#music.want(play)
  }

  #rest() {
    clearTimeout(this.#pausing)
    this.#picture.set(PLAY, 0)
    this.#screen.want(false)
  }

  async #drain(context, lost) {
    const owner = ++this.#owner
    this.#ring.set(OWNER, owner)
    await context.audioWorklet.addModule(WORKLET)
    if (context.state === "closed") return
    const node = new AudioWorkletNode(context, "plasma-drain", {
      numberOfInputs: 0, outputChannelCount: [2], processorOptions: { buffer: this.#ring.buffer, owner },
    })
    node.onprocessorerror = lost
    node.connect(context.destination)
  }

  async #wire(context) {
    if (!this.#video.src) this.#video.load()
    const [response] = await Promise.all([fetch(WASM), context.audioWorklet.addModule(WORKLET)])
    const bytes = await response.arrayBuffer()
    const strip = new AudioWorkletNode(context, "plasma-strip", {
      outputChannelCount: [2], channelCount: 2, channelCountMode: "explicit",
      processorOptions: { bytes, buffer: this.#picture.buffer, equalizer: this.#equalizer },
    })
    strip.connect(context.destination)
    context.createMediaElementSource(this.#video).connect(strip)
    this.#strip = strip
    this.#wired.resolve()
  }
}
