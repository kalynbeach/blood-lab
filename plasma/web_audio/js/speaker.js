import { RATE } from "./ring.js"

const REST_MS = 3000
const WATCH_MS = 1000
const GESTURES = ["pointerdown", "pointerup", "touchend", "keydown", "click"]

export class Speaker {
  #wire
  #failed
  #pinned
  #context = null
  #wanted = false
  #rest = 0
  #watch = 0
  #clock = -1

  constructor(wire, { pinned, failed }) {
    this.#wire = wire
    this.#failed = failed
    this.#pinned = pinned
    for (const type of GESTURES) addEventListener(type, () => this.#open(), { capture: true, passive: true })
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.#wake() })
    navigator.mediaDevices?.addEventListener("devicechange", () => setTimeout(() => this.#check(), WATCH_MS))
  }

  get latency() { return this.#context?.outputLatency || 0 }

  want(sound) {
    this.#wanted = sound
    clearTimeout(this.#rest)
    if (sound) {
      this.#watch ||= setInterval(() => this.#check(), WATCH_MS)
      this.#open()
      return
    }
    clearInterval(this.#watch)
    this.#watch = 0
    this.#rest = setTimeout(() => this.#context?.suspend(), REST_MS)
  }

  #open() {
    if (this.#context) this.#wake()
    else if (navigator.userActivation?.isActive !== false) this.#build()
  }

  #wake() {
    if (this.#wanted && this.#context && this.#context.state !== "running") this.#context.resume().catch(() => {})
  }

  #build() {
    const context = this.#context = new AudioContext({ sampleRate: RATE, latencyHint: "playback" })
    this.#clock = -1
    context.onstatechange = () => { if (context === this.#context) this.#wake() }
    context.resume().catch(() => {})
    if (!this.#wanted) this.want(false)
    this.#wire(context, () => { if (context === this.#context) this.#revive() }).catch(error => {
      if (context !== this.#context) return
      this.#context = null
      context.close().catch(() => {})
      this.want(false)
      this.#failed(error)
    })
  }

  #check() {
    const context = this.#context
    if (!this.#wanted || !context) return
    if (context.state !== "running") return this.#wake()
    if (context.currentTime === this.#clock) return this.#revive()
    this.#clock = context.currentTime
  }

  #revive() {
    if (this.#pinned) return void this.#context.suspend().catch(() => {})
    this.#context.close().catch(() => {})
    this.#build()
  }
}
